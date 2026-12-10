import type { DetectedScript, ExternalProviderName, Json } from "@/lib/supabase/database.types";
import { AsyncQueue } from "./async-queue";
import { fetchLastFmTags, isLastFmConfigured } from "./providers/lastfm";
import { resolveFastPreviewAndGenres } from "./providers/preview-resolver";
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

export interface ArtistCachedKnowledge {
  macroGenres: string[];
  microGenres: string[];
  originCountry: string | null;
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
 * Turbo multi-source enrichment pipeline (35 tracks in ~2–4s):
 * 1) ReccoBeats: 1 single batch HTTP call for all tracks missing audio features
 * 2) Artist Cache: reuses known macro/micro genres + country for repeated artists
 * 3) Deezer + iTunes in parallel (concurrency 6): permanent deezer_track_id + primaryGenreName + preview
 * 4) Last.fm runs silently ONLY if LASTFM_API_KEY is configured
 * 5) Optional micro-fallback to Wikidata for at most 2 non-Latin genre-less tracks per batch
 */
export async function enrichTrackBatch(
  tracks: CatalogTrackForEnrichment[],
  options: {
    artistCache?: Map<string, ArtistCachedKnowledge>;
    cooldownProviders?: Set<ExternalProviderName>;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<BatchEnrichmentResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const cooldowns = options.cooldownProviders ?? new Set<ExternalProviderName>();
  const artistCache = options.artistCache ?? new Map<string, ArtistCachedKnowledge>();
  const albumGenreCache = new Map<number, string[]>();
  const wikiCache = new Map<string, WikidataFallbackResult>();
  const rateLimitedMap = new Map<ExternalProviderName, number>();

  // 1. ReccoBeats single batch request for the whole chunk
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

  // 2. Parallel Deezer + iTunes (+ optional Last.fm if key exists) with concurrency 8
  const queue = new AsyncQueue(8);
  const useLastFm = isLastFmConfigured() && !cooldowns.has("lastfm");
  let nonLatinFallbackBudget = 2;
  const nowIso = new Date().toISOString();

  const updates = await Promise.all(
    tracks.map((track) =>
      queue.run(async (): Promise<EnrichedTrackUpdate> => {
        const artist = primaryArtistName(track.artists_json);
        const sources = new Set<string>(stringList(track.enrichment_sources_json));
        const tags: WeightedTag[] = [];

        const cachedArtist = track.artist_norm ? artistCache.get(track.artist_norm) : undefined;
        let originCountry = track.origin_country ?? cachedArtist?.originCountry ?? null;

        let audioFeatures = (track.audio_features_json as Partial<AcousticFeatures> | null) ?? null;
        const fromRecco = reccoMap.get(track.spotify_track_id);
        if (fromRecco && Object.keys(fromRecco).length > 0) {
          audioFeatures = { ...(audioFeatures ?? {}), ...fromRecco };
          sources.add("reccobeats" satisfies EnrichmentSourceId);
        }

        const existingMacros = stringList(track.macro_genres_json);
        const existingMicros = stringList(track.micro_genres_json);
        const alreadyHasGenre =
          existingMacros.length > 0 ||
          existingMicros.length > 0 ||
          Boolean(cachedArtist && cachedArtist.macroGenres.length > 0);
        const hasPreviewAlready = Boolean(track.deezer_track_id || track.itunes_preview_url);

        let deezerTrackId = track.deezer_track_id;
        let itunesPreviewUrl = track.itunes_preview_url;

        if ((!alreadyHasGenre || !hasPreviewAlready) && !cooldowns.has("deezer")) {
          const fast = await resolveFastPreviewAndGenres(
            {
              isrc: track.isrc,
              title: track.title,
              artist,
              durationMs: track.duration_ms,
              skipGenreLookup: alreadyHasGenre,
              hasPreviewAlready,
            },
            albumGenreCache,
            fetchImpl,
          );
          if (fast.rateLimited) rateLimitedMap.set("deezer", 8);
          if (fast.deezerTrackId) {
            deezerTrackId = fast.deezerTrackId;
            sources.add("deezer" satisfies EnrichmentSourceId);
          }
          if (fast.itunesPreviewUrl && !itunesPreviewUrl) {
            itunesPreviewUrl = fast.itunesPreviewUrl;
            sources.add("itunes" satisfies EnrichmentSourceId);
          }
          if (fast.genreTags.length > 0) {
            tags.push(...fast.genreTags);
            for (const gt of fast.genreTags) sources.add(gt.source);
          }
        }

        // Silent optional Last.fm only if key exists and genres are still empty
        if (useLastFm && !alreadyHasGenre && tags.length === 0 && artist) {
          const lfm = await fetchLastFmTags(artist, track.title, fetchImpl);
          if (lfm.rateLimited) rateLimitedMap.set("lastfm", 30);
          if (lfm.tags.length > 0) {
            tags.push(...lfm.tags);
            sources.add("lastfm" satisfies EnrichmentSourceId);
          }
        }

        // Strict budget (max 2 per batch) Wikidata fallback ONLY for non-Latin genre-less tracks
        if (
          !alreadyHasGenre &&
          tags.length === 0 &&
          track.script_detected !== "latin" &&
          artist &&
          nonLatinFallbackBudget > 0 &&
          !cooldowns.has("wikidata")
        ) {
          nonLatinFallbackBudget -= 1;
          const wiki = await fetchWikidataArtistFallback(artist, wikiCache, fetchImpl);
          if (wiki.originCountry && !originCountry) originCountry = wiki.originCountry;
          if (wiki.tags.length > 0) {
            tags.push(...wiki.tags);
            sources.add("wikidata" satisfies EnrichmentSourceId);
          }
        }

        const rawTagNames = [
          ...tags.sort((a, b) => b.weight - a.weight).map((t) => t.tag),
          ...existingMicros,
          ...existingMacros,
          ...(cachedArtist?.microGenres ?? []),
          ...(cachedArtist?.macroGenres ?? []),
        ];

        const taxonomy = resolveTaxonomy(
          rawTagNames,
          track.script_detected,
          originCountry,
          artist,
        );

        // Populate in-memory artist cache for sibling tracks in the same batch
        if (track.artist_norm && taxonomy.macroGenres.length > 0 && !artistCache.has(track.artist_norm)) {
          artistCache.set(track.artist_norm, {
            macroGenres: taxonomy.macroGenres,
            microGenres: taxonomy.microGenres,
            originCountry,
          });
        }

        const hasRichMetadata =
          taxonomy.macroGenres.length > 0 ||
          Boolean(audioFeatures && Object.keys(audioFeatures).length >= 4) ||
          Boolean(deezerTrackId || itunesPreviewUrl);

        return {
          spotify_track_id: track.spotify_track_id,
          origin_country: originCountry,
          primary_language: track.primary_language,
          macro_genres_json: taxonomy.macroGenres as unknown as Json,
          micro_genres_json: taxonomy.microGenres as unknown as Json,
          community_tags_json: tags.slice(0, 10) as unknown as Json,
          audio_features_json: audioFeatures as unknown as Json | null,
          deezer_track_id: deezerTrackId,
          itunes_preview_url: itunesPreviewUrl,
          enrichment_sources_json: [...sources] as unknown as Json,
          enrichment_status: hasRichMetadata ? "complete" : "partial",
          enriched_at: nowIso,
        };
      }),
    ),
  );

  return {
    updates,
    rateLimitedProviders: [...rateLimitedMap.entries()].map(([provider, retryAfterSeconds]) => ({
      provider,
      retryAfterSeconds,
    })),
  };
}
