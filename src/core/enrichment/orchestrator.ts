import type { DetectedScript, ExternalProviderName, Json } from "@/lib/supabase/database.types";
import { AsyncQueue } from "./async-queue";
import { fetchLastFmTags } from "./providers/lastfm";
import { fetchMusicBrainzMetadata } from "./providers/musicbrainz";
import { resolvePreviewMetadata } from "./providers/preview-resolver";
import { fetchReccoBeatsBatch } from "./providers/reccobeats";
import { fetchWikidataArtistFallback, type WikidataFallbackResult } from "./providers/wikidata";
import { resolveTaxonomy } from "./taxonomy";
import type { AcousticFeatures, EnrichmentSourceId, WeightedTag } from "./types";

export interface CatalogTrackForEnrichment {
  spotify_track_id: string;
  isrc: string | null;
  title: string;
  title_norm: string;
  artists_json: Json;
  artist_norm: string;
  duration_ms: number | null;
  script_detected: DetectedScript;
  origin_country: string | null;
  primary_language: string | null;
  macro_genres_json: Json;
  micro_genres_json: Json;
  community_tags_json: Json;
  audio_features_json: Json | null;
  deezer_track_id: number | null;
  itunes_preview_url: string | null;
  enrichment_sources_json: Json;
}

export interface EnrichedTrackUpdate {
  spotify_track_id: string;
  origin_country: string | null;
  primary_language: string | null;
  macro_genres_json: Json;
  micro_genres_json: Json;
  community_tags_json: Json;
  audio_features_json: Json | null;
  deezer_track_id: number | null;
  itunes_preview_url: string | null;
  enrichment_sources_json: Json;
  enrichment_status: "complete" | "partial" | "failed";
  enriched_at: string;
}

export interface BatchEnrichmentResult {
  updates: EnrichedTrackUpdate[];
  rateLimitedProviders: { provider: ExternalProviderName; retryAfterSeconds: number }[];
}

function primaryArtistName(artistsJson: Json): string {
  if (!Array.isArray(artistsJson)) return "";
  const first = artistsJson[0] as { name?: string } | undefined;
  return first?.name?.trim() ?? "";
}

function hasAudioFeatures(val: Json | null): boolean {
  return Boolean(val && typeof val === "object" && !Array.isArray(val) && Object.keys(val).length >= 4);
}

function stringList(val: Json): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/**
 * Orchestrates multi-source enrichment for a batch of tracks (up to 15 per step):
 * 1) ReccoBeats in 1 single batch call (skips tracks already hydrated via Exportify)
 * 2) Last.fm + Deezer/iTunes in bounded concurrency (AsyncQueue)
 * 3) MusicBrainz (1 req/s) only when country or genre tags are still missing
 * 4) Wikidata REST fallback on-demand when artist still lacks country + genres
 */
export async function enrichTrackBatch(
  tracks: CatalogTrackForEnrichment[],
  options: {
    cooldownProviders?: Set<ExternalProviderName>;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<BatchEnrichmentResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const cooldowns = options.cooldownProviders ?? new Set<ExternalProviderName>();
  const rateLimitedMap = new Map<ExternalProviderName, number>();

  // 1. ReccoBeats batch for tracks without valid audio features
  const needAcoustics = tracks
    .filter((t) => !hasAudioFeatures(t.audio_features_json))
    .map((t) => t.spotify_track_id);

  let reccoMap = new Map<string, Partial<AcousticFeatures>>();
  if (needAcoustics.length > 0 && !cooldowns.has("reccobeats")) {
    const recco = await fetchReccoBeatsBatch(needAcoustics, fetchImpl);
    reccoMap = recco.featuresBySpotifyId;
    if (recco.rateLimitedSeconds) {
      rateLimitedMap.set("reccobeats", recco.rateLimitedSeconds);
    }
  }

  // 2. Last.fm + Deezer/iTunes in bounded concurrency
  const queue = new AsyncQueue(3);
  const wikiCache = new Map<string, WikidataFallbackResult>();

  const perTrackPartial = await Promise.all(
    tracks.map((track) =>
      queue.run(async () => {
        const artist = primaryArtistName(track.artists_json);
        const sources = new Set<string>(stringList(track.enrichment_sources_json));
        const tags: WeightedTag[] = [];

        let audioFeatures = (track.audio_features_json as Partial<AcousticFeatures> | null) ?? null;
        const fromRecco = reccoMap.get(track.spotify_track_id);
        if (fromRecco && Object.keys(fromRecco).length > 0) {
          audioFeatures = { ...(audioFeatures ?? {}), ...fromRecco };
          sources.add("reccobeats" satisfies EnrichmentSourceId);
        }

        if (!cooldowns.has("lastfm") && artist) {
          const lfm = await fetchLastFmTags(artist, track.title, fetchImpl);
          if (lfm.rateLimited) rateLimitedMap.set("lastfm", 30);
          if (lfm.tags.length > 0) {
            tags.push(...lfm.tags);
            sources.add("lastfm" satisfies EnrichmentSourceId);
          }
        }

        let deezerTrackId = track.deezer_track_id;
        let itunesPreviewUrl = track.itunes_preview_url;
        if (!deezerTrackId && !itunesPreviewUrl && !cooldowns.has("deezer")) {
          const prev = await resolvePreviewMetadata(
            {
              isrc: track.isrc,
              title: track.title,
              artist,
              durationMs: track.duration_ms,
            },
            fetchImpl,
          );
          if (prev.rateLimited) rateLimitedMap.set("deezer", 10);
          if (prev.deezerTrackId) {
            deezerTrackId = prev.deezerTrackId;
            sources.add("deezer" satisfies EnrichmentSourceId);
          } else if (prev.itunesPreviewUrl) {
            itunesPreviewUrl = prev.itunesPreviewUrl;
            sources.add("itunes" satisfies EnrichmentSourceId);
          }
        }

        return {
          track,
          artist,
          sources,
          tags,
          audioFeatures,
          deezerTrackId,
          itunesPreviewUrl,
        };
      }),
    ),
  );

  // 3. MusicBrainz sequentially (1 req/s) ONLY when country or genre tags are still sparse
  const updates: EnrichedTrackUpdate[] = [];
  const nowIso = new Date().toISOString();

  for (const item of perTrackPartial) {
    const { track, artist, sources, tags, audioFeatures, deezerTrackId, itunesPreviewUrl } = item;
    let originCountry = track.origin_country;
    let primaryLanguage = track.primary_language;

    const existingMicros = stringList(track.micro_genres_json);
    const needsMusicBrainz =
      (!originCountry || (tags.length === 0 && existingMicros.length === 0)) &&
      !cooldowns.has("musicbrainz") &&
      !rateLimitedMap.has("musicbrainz");

    if (needsMusicBrainz) {
      const mb = await fetchMusicBrainzMetadata(
        {
          isrc: track.isrc,
          titleNorm: track.title_norm,
          artistNorm: track.artist_norm,
        },
        fetchImpl,
      );
      if (mb.rateLimited) {
        rateLimitedMap.set("musicbrainz", 30);
      } else {
        if (mb.originCountry) originCountry = mb.originCountry;
        if (mb.primaryLanguage) primaryLanguage = mb.primaryLanguage;
        if (mb.tags.length > 0) tags.push(...mb.tags);
        if (mb.originCountry || mb.primaryLanguage || mb.tags.length > 0) {
          sources.add("musicbrainz" satisfies EnrichmentSourceId);
        }
      }
    }

    // 4. Wikidata/Wikipedia REST fallback only if artist still lacks country AND genres
    if (
      !originCountry &&
      tags.length === 0 &&
      existingMicros.length === 0 &&
      artist &&
      !cooldowns.has("wikidata")
    ) {
      const wiki = await fetchWikidataArtistFallback(artist, wikiCache, fetchImpl);
      if (wiki.originCountry) originCountry = wiki.originCountry;
      if (wiki.tags.length > 0) tags.push(...wiki.tags);
      if (wiki.originCountry || wiki.tags.length > 0) {
        sources.add("wikidata" satisfies EnrichmentSourceId);
      }
    }

    const rawTagNames = [
      ...tags.sort((a, b) => b.weight - a.weight).map((t) => t.tag),
      ...existingMicros,
      ...stringList(track.macro_genres_json),
    ];

    const taxonomy = resolveTaxonomy(rawTagNames, track.script_detected, originCountry);
    const hasRichMetadata =
      taxonomy.macroGenres.length > 0 ||
      Boolean(audioFeatures && Object.keys(audioFeatures).length >= 4) ||
      Boolean(deezerTrackId || itunesPreviewUrl);

    updates.push({
      spotify_track_id: track.spotify_track_id,
      origin_country: originCountry,
      primary_language: primaryLanguage,
      macro_genres_json: taxonomy.macroGenres as unknown as Json,
      micro_genres_json: taxonomy.microGenres as unknown as Json,
      community_tags_json: tags.slice(0, 12) as unknown as Json,
      audio_features_json: audioFeatures as unknown as Json | null,
      deezer_track_id: deezerTrackId,
      itunes_preview_url: itunesPreviewUrl,
      enrichment_sources_json: [...sources] as unknown as Json,
      enrichment_status: hasRichMetadata ? "complete" : "partial",
      enriched_at: nowIso,
    });
  }

  return {
    updates,
    rateLimitedProviders: [...rateLimitedMap.entries()].map(([provider, retryAfterSeconds]) => ({
      provider,
      retryAfterSeconds,
    })),
  };
}
