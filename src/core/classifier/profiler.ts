import type { AcousticFeatures, MacroGenre } from "@/core/enrichment/types";
import type { DetectedScript } from "@/lib/supabase/database.types";
import { parsePlaylistPriors } from "./playlist-priors";
import type {
  AcousticVectorNormalized,
  ClassifierTrack,
  PlaylistProfile,
} from "./types";

export const ACOUSTIC_DIMENSIONS: (keyof AcousticVectorNormalized)[] = [
  "danceability",
  "energy",
  "valence",
  "acousticness",
  "instrumentalness",
  "speechiness",
  "tempo",
];

export function normalizeTempo(bpm: number): number {
  return Math.max(0, Math.min(1, (bpm - 50) / 160));
}

export function extractAcousticVector(
  af: Partial<AcousticFeatures> | null,
): AcousticVectorNormalized | null {
  if (!af) return null;
  const out: AcousticVectorNormalized = {};
  let count = 0;

  const direct: (keyof Omit<AcousticVectorNormalized, "tempo">)[] = [
    "danceability",
    "energy",
    "valence",
    "acousticness",
    "instrumentalness",
    "speechiness",
  ];
  for (const k of direct) {
    const v = af[k];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = Math.max(0, Math.min(1, v));
      count += 1;
    }
  }
  if (typeof af.tempo === "number" && Number.isFinite(af.tempo) && af.tempo > 0) {
    out.tempo = normalizeTempo(af.tempo);
    count += 1;
  }

  return count > 0 ? out : null;
}

export function extractDecade(releaseDate: string | null): string | null {
  if (!releaseDate) return null;
  const year = Number(releaseDate.slice(0, 4));
  if (!Number.isFinite(year) || year < 1900 || year > 2100) return null;
  return String(Math.floor(year / 10) * 10);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0.15;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Computes a robust statistical + cultural + semantic profile for a playlist.
 * Uses medians (outlier-resistant) for centroids and standard deviations for adaptive weighting.
 */
export function buildPlaylistProfile(
  playlist: { id: string; name: string; description?: string | null },
  tracks: ClassifierTrack[],
): PlaylistProfile {
  const semanticPriors = parsePlaylistPriors(playlist.name, playlist.description);
  const total = tracks.length;

  const centroid: AcousticVectorNormalized = {};
  const variance: AcousticVectorNormalized = {};

  const dimBuckets: Record<keyof AcousticVectorNormalized, number[]> = {
    danceability: [],
    energy: [],
    valence: [],
    acousticness: [],
    instrumentalness: [],
    speechiness: [],
    tempo: [],
  };

  const scriptCounts: Partial<Record<DetectedScript, number>> = {};
  const countryCounts: Record<string, number> = {};
  const macroCounts: Partial<Record<MacroGenre, number>> = {};
  const microCounts: Record<string, number> = {};
  const tagWeights: Record<string, number> = {};
  const artistCounts: Record<string, number> = {};
  const labelCounts: Record<string, number> = {};
  const decadeCounts: Record<string, number> = {};

  for (const track of tracks) {
    scriptCounts[track.scriptDetected] = (scriptCounts[track.scriptDetected] ?? 0) + 1;

    if (track.originCountry) {
      const c = track.originCountry.toUpperCase();
      countryCounts[c] = (countryCounts[c] ?? 0) + 1;
    }

    for (const macro of track.macroGenres) {
      macroCounts[macro] = (macroCounts[macro] ?? 0) + 1;
    }
    for (const micro of track.microGenres) {
      microCounts[micro] = (microCounts[micro] ?? 0) + 1;
    }
    for (const tag of track.communityTags) {
      tagWeights[tag.tag] = (tagWeights[tag.tag] ?? 0) + tag.weight;
    }

    if (track.artistNorm) {
      artistCounts[track.artistNorm] = (artistCounts[track.artistNorm] ?? 0) + 1;
    }
    if (track.recordLabel) {
      const lbl = track.recordLabel.trim().toLowerCase();
      if (lbl) labelCounts[lbl] = (labelCounts[lbl] ?? 0) + 1;
    }
    const dec = extractDecade(track.releaseDate);
    if (dec) decadeCounts[dec] = (decadeCounts[dec] ?? 0) + 1;

    const vec = extractAcousticVector(track.audioFeatures);
    if (vec) {
      for (const dim of ACOUSTIC_DIMENSIONS) {
        const val = vec[dim];
        if (typeof val === "number") dimBuckets[dim].push(val);
      }
    }
  }

  for (const dim of ACOUSTIC_DIMENSIONS) {
    const vals = dimBuckets[dim];
    if (vals.length > 0) {
      centroid[dim] = Number(median(vals).toFixed(4));
      variance[dim] = Number(stdDev(vals).toFixed(4));
    }
  }

  const normalizeDist = <K extends string>(counts: Partial<Record<K, number>>, denom: number) => {
    const out: Partial<Record<K, number>> = {};
    if (denom <= 0) return out;
    for (const [k, v] of Object.entries(counts) as [K, number | undefined][]) {
      if (typeof v === "number" && v > 0) {
        out[k] = Number((v / denom).toFixed(4));
      }
    }
    return out;
  };

  const countryDenom = Object.values(countryCounts).reduce((a, b) => a + b, 0);
  const macroDenom = Object.values(macroCounts).reduce((a, b) => a + (b ?? 0), 0);
  const microDenom = Object.values(microCounts).reduce((a, b) => a + b, 0);

  return {
    playlistId: playlist.id,
    name: playlist.name,
    description: playlist.description ?? null,
    trackCount: total,
    centroid,
    variance,
    scriptDistribution: normalizeDist(scriptCounts, total),
    countryDistribution: normalizeDist(countryCounts, countryDenom) as Record<string, number>,
    macroGenreDistribution: normalizeDist(macroCounts, macroDenom),
    microGenreDistribution: normalizeDist(microCounts, microDenom) as Record<string, number>,
    tagWeights,
    artistCounts,
    labelCounts,
    decadeCounts,
    semanticPriors,
  };
}
