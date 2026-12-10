import "server-only";
import {
  buildPlaylistProfile,
  clusterUnmatchedOrphans,
  computeLibraryIdf,
  detectPlaylistOutliers,
  scoreTrackForPlaylists,
  type ClassifierTrack,
  type OrphanClusterProposal,
  type PlaylistOutlier,
  type PlaylistProfile,
  type TrackRecommendation,
} from "@/core/classifier";
import type { AcousticFeatures, MacroGenre } from "@/core/enrichment/types";
import type { DetectedScript, Json } from "@/lib/supabase/database.types";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

interface RawJoinedItem {
  source_type: "liked" | "playlist";
  playlist_id: string | null;
  spotify_track_id: string;
  tracks_catalog: {
    spotify_track_id: string;
    title: string;
    title_norm: string;
    artists_json: Json;
    artist_norm: string;
    release_date: string | null;
    record_label: string | null;
    script_detected: DetectedScript;
    origin_country: string | null;
    primary_language: string | null;
    macro_genres_json: Json;
    micro_genres_json: Json;
    community_tags_json: Json;
    audio_features_json: Json | null;
  } | null;
}

export interface OrphanRecommendationItem {
  spotifyTrackId: string;
  title: string;
  artists: string;
  scriptDetected: DetectedScript;
  originCountry: string | null;
  bpm: number | null;
  macroGenres: MacroGenre[];
  microGenres: string[];
  topRecommendations: TrackRecommendation[];
  bestConfidence: "high" | "doubt" | "low";
  bestScore: number;
  needsEnrichment: boolean;
}

export interface FullClassificationSnapshot {
  profiles: PlaylistProfile[];
  orphanRecommendations: OrphanRecommendationItem[];
  outliers: PlaylistOutlier[];
  clusters: OrphanClusterProposal[];
  counts: {
    totalOrphans: number;
    highConfidence: number;
    doubt: number;
    unmatched: number;
    pendingAnalysis: number;
    totalOutliers: number;
    totalClusters: number;
  };
}

function toClassifierTrack(
  raw: NonNullable<RawJoinedItem["tracks_catalog"]>,
): ClassifierTrack {
  const artists = Array.isArray(raw.artists_json)
    ? (raw.artists_json as { name?: string }[])
        .map((a) => a.name)
        .filter(Boolean)
        .join(", ")
    : "";

  const macroGenres = Array.isArray(raw.macro_genres_json)
    ? raw.macro_genres_json.filter((v): v is MacroGenre => typeof v === "string")
    : [];
  const microGenres = Array.isArray(raw.micro_genres_json)
    ? raw.micro_genres_json.filter((v): v is string => typeof v === "string")
    : [];
  const communityTags = Array.isArray(raw.community_tags_json)
    ? (raw.community_tags_json as { tag?: string; weight?: number }[])
        .filter((t) => typeof t?.tag === "string")
        .map((t) => ({
          tag: t.tag as string,
          weight: typeof t.weight === "number" ? t.weight : 0.5,
        }))
    : [];

  const audioFeatures =
    raw.audio_features_json &&
    typeof raw.audio_features_json === "object" &&
    !Array.isArray(raw.audio_features_json)
      ? (raw.audio_features_json as Partial<AcousticFeatures>)
      : null;

  return {
    spotifyTrackId: raw.spotify_track_id,
    title: raw.title,
    artists,
    titleNorm: raw.title_norm,
    artistNorm: raw.artist_norm,
    releaseDate: raw.release_date,
    recordLabel: raw.record_label,
    scriptDetected: raw.script_detected,
    originCountry: raw.origin_country,
    primaryLanguage: raw.primary_language,
    macroGenres,
    microGenres,
    communityTags,
    audioFeatures,
  };
}

const PAGE_SIZE = 1000;

export async function computeUserClassification(
  userId: string,
  options: { persistProfiles?: boolean; mode?: "fast" | "full" } = {},
): Promise<FullClassificationSnapshot> {
  const persistProfiles = options.persistProfiles ?? false;
  const mode = options.mode ?? "full";
  const db = createSupabaseServiceRoleClient();

  const [{ data: playlists }, { count: totalLibraryRows }] = await Promise.all([
    db
      .from("playlists")
      .select("id, spotify_playlist_id, name, description, excluded_from_auto")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    db
      .from("user_library_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);

  const monitoredPlaylists = (playlists ?? []).filter((p) => !p.excluded_from_auto);
  const monitoredIds = new Set(monitoredPlaylists.map((p) => p.id));

  const tracksByPlaylist = new Map<string, ClassifierTrack[]>();
  const likedTracks = new Map<string, ClassifierTrack>();
  const tracksInMonitored = new Set<string>();

  // Parallel chunked loading (up to 4 concurrent queries) — cuts load time from minutes to < 1.5s
  const totalPages = Math.max(1, Math.ceil((totalLibraryRows ?? 0) / PAGE_SIZE));
  const offsets = Array.from({ length: totalPages }, (_, i) => i * PAGE_SIZE);

  for (let i = 0; i < offsets.length; i += 4) {
    const group = offsets.slice(i, i + 4);
    const results = await Promise.all(
      group.map((from) =>
        db
          .from("user_library_items")
          .select(
            "source_type, playlist_id, spotify_track_id, tracks_catalog(spotify_track_id, title, title_norm, artists_json, artist_norm, release_date, record_label, script_detected, origin_country, primary_language, macro_genres_json, micro_genres_json, community_tags_json, audio_features_json)",
          )
          .eq("user_id", userId)
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ),
    );

    for (const res of results) {
      if (res.error) throw new Error("classification_load_failed");
      const batch = (res.data ?? []) as unknown as RawJoinedItem[];
      for (const item of batch) {
        if (!item.tracks_catalog) continue;
        const track = toClassifierTrack(item.tracks_catalog);
        if (item.source_type === "liked") {
          likedTracks.set(track.spotifyTrackId, track);
        } else if (item.playlist_id && monitoredIds.has(item.playlist_id)) {
          tracksInMonitored.add(track.spotifyTrackId);
          const list = tracksByPlaylist.get(item.playlist_id) ?? [];
          list.push(track);
          tracksByPlaylist.set(item.playlist_id, list);
        }
      }
    }
  }

  // 1. Build playlist profiles + precompute library-wide IDF once
  const profiles: PlaylistProfile[] = monitoredPlaylists.map((pl) =>
    buildPlaylistProfile(
      { id: pl.id, name: pl.name, description: pl.description },
      tracksByPlaylist.get(pl.id) ?? [],
    ),
  );
  const idf = computeLibraryIdf(profiles);

  // Persist profiles with 1 SINGLE bulk upsert instead of 60+ sequential UPDATE roundtrips!
  if (persistProfiles && profiles.length > 0) {
    const plMetaById = new Map(monitoredPlaylists.map((p) => [p.id, p]));
    const bulkProfileRows = profiles.map((prof) => {
      const meta = plMetaById.get(prof.playlistId)!;
      return {
        id: prof.playlistId,
        user_id: userId,
        spotify_playlist_id: meta.spotify_playlist_id,
        name: meta.name,
        centroid_json: prof.centroid as unknown as Json,
        variance_json: prof.variance as unknown as Json,
        semantic_priors_json: prof.semanticPriors as unknown as Json,
        dominant_scripts_json: prof.scriptDistribution as unknown as Json,
        dominant_countries_json: prof.countryDistribution as unknown as Json,
      };
    });
    await db
      .from("playlists")
      .upsert(bulkProfileRows, { onConflict: "user_id,spotify_playlist_id" });
  }

  // 2. Score orphan tracks
  const orphans = [...likedTracks.values()].filter(
    (t) => !tracksInMonitored.has(t.spotifyTrackId),
  );

  const orphanRecommendations: OrphanRecommendationItem[] = [];
  const unmatchedTracks: ClassifierTrack[] = [];
  let highConfidence = 0;
  let doubt = 0;
  let unmatched = 0;
  let pendingAnalysis = 0;

  for (const track of orphans) {
    const recs = scoreTrackForPlaylists(track, profiles, idf);
    const top3 = recs.slice(0, 3);
    const best = top3[0];
    const bestScore = best?.score ?? 0;
    const bestConfidence = best?.confidence ?? "low";
    const needsEnrichment = Boolean(best?.needsEnrichment);

    if (needsEnrichment) {
      pendingAnalysis += 1;
    } else if (bestConfidence === "high") {
      highConfidence += 1;
    } else if (bestConfidence === "doubt") {
      doubt += 1;
    } else {
      unmatched += 1;
      unmatchedTracks.push(track);
    }

    orphanRecommendations.push({
      spotifyTrackId: track.spotifyTrackId,
      title: track.title,
      artists: track.artists,
      scriptDetected: track.scriptDetected,
      originCountry: track.originCountry,
      bpm:
        typeof track.audioFeatures?.tempo === "number"
          ? Math.round(track.audioFeatures.tempo)
          : null,
      macroGenres: track.macroGenres,
      microGenres: track.microGenres.slice(0, 3),
      topRecommendations: needsEnrichment ? [] : top3,
      bestConfidence,
      bestScore,
      needsEnrichment,
    });
  }

  orphanRecommendations.sort((a, b) => {
    if (a.needsEnrichment !== b.needsEnrichment) return a.needsEnrichment ? 1 : -1;
    return b.bestScore - a.bestScore;
  });

  // 3. Outliers + Clusters only in `full` mode (keeps `fast` mode under ~30ms CPU!)
  let outliers: PlaylistOutlier[] = [];
  let clusters: OrphanClusterProposal[] = [];

  if (mode === "full") {
    outliers = [];
    for (const prof of profiles) {
      const list = tracksByPlaylist.get(prof.playlistId) ?? [];
      outliers.push(...detectPlaylistOutliers(prof, list, profiles, idf));
    }
    clusters = clusterUnmatchedOrphans(unmatchedTracks, 4);
  }

  return {
    profiles,
    orphanRecommendations,
    outliers,
    clusters,
    counts: {
      totalOrphans: orphans.length,
      highConfidence,
      doubt,
      unmatched,
      pendingAnalysis,
      totalOutliers: outliers.length,
      totalClusters: clusters.length,
    },
  };
}
