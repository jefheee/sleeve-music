import type { MacroGenre } from "@/core/enrichment/types";
import type { DetectedScript } from "@/lib/supabase/database.types";
import { ACOUSTIC_DIMENSIONS, extractAcousticVector } from "./profiler";
import type {
  ClassifierTrack,
  LocalizedText,
  OrphanClusterProposal,
} from "./types";

const MACRO_LABELS: Record<MacroGenre, LocalizedText> = {
  electronic: { "pt-BR": "Eletrônica", "en-US": "Electronic" },
  rock: { "pt-BR": "Rock", "en-US": "Rock" },
  "post-punk": { "pt-BR": "Post-Punk", "en-US": "Post-Punk" },
  pop: { "pt-BR": "Pop", "en-US": "Pop" },
  "hip-hop": { "pt-BR": "Hip-Hop", "en-US": "Hip-Hop" },
  "r-and-b": { "pt-BR": "R&B & Soul", "en-US": "R&B & Soul" },
  mpb: { "pt-BR": "MPB", "en-US": "MPB" },
  sertanejo: { "pt-BR": "Sertanejo", "en-US": "Sertanejo" },
  "funk-br": { "pt-BR": "Funk BR", "en-US": "Brazilian Funk" },
  "pagode-samba": { "pt-BR": "Samba & Pagode", "en-US": "Samba & Pagode" },
  jazz: { "pt-BR": "Jazz", "en-US": "Jazz" },
  classical: { "pt-BR": "Clássica", "en-US": "Classical" },
  metal: { "pt-BR": "Metal", "en-US": "Metal" },
  indie: { "pt-BR": "Indie", "en-US": "Indie" },
  "folk-country": { "pt-BR": "Folk & Acústico", "en-US": "Folk & Acoustic" },
  latin: { "pt-BR": "Latina", "en-US": "Latin" },
  "j-pop": { "pt-BR": "J-Pop & City Pop", "en-US": "J-Pop & City Pop" },
  "k-pop": { "pt-BR": "K-Pop", "en-US": "K-Pop" },
  ambient: { "pt-BR": "Ambient & Foco", "en-US": "Ambient & Focus" },
  "slavic-eastern": { "pt-BR": "Leste Europeu", "en-US": "Eastern European" },
  other: { "pt-BR": "Mix Descobertas", "en-US": "Discovery Mix" },
};

function trackDistance(a: ClassifierTrack, b: ClassifierTrack): number {
  const scriptDist = a.scriptDetected === b.scriptDetected ? 0 : 0.65;

  const bothHaveMacros = a.macroGenres.length > 0 && b.macroGenres.length > 0;
  const macroOverlap = a.macroGenres.some((m) => b.macroGenres.includes(m));
  const microOverlap = a.microGenres.some((m) => b.microGenres.includes(m));
  const genreDist = microOverlap
    ? 0
    : macroOverlap
      ? 0.2
      : bothHaveMacros
        ? 0.95
        : 0.45;

  const va = extractAcousticVector(a.audioFeatures);
  const vb = extractAcousticVector(b.audioFeatures);
  let acousticDist = 0.2;
  if (va && vb) {
    let sumSq = 0;
    let count = 0;
    for (const dim of ACOUSTIC_DIMENSIONS) {
      const da = va[dim];
      const db = vb[dim];
      if (typeof da === "number" && typeof db === "number") {
        sumSq += (da - db) ** 2;
        count += 1;
      }
    }
    if (count > 0) acousticDist = Math.sqrt(sumSq / count);
  }

  return scriptDist * 0.3 + genreDist * 0.45 + acousticDist * 0.25;
}

/**
 * Lightweight agglomerative clustering over unmatched orphan tracks (best score < 50).
 * Proposes new playlists for cohesive groups of at least `minClusterSize` (default 4) tracks.
 */
export function clusterUnmatchedOrphans(
  tracks: ClassifierTrack[],
  minClusterSize = 4,
  maxMergeDistance = 0.32,
): OrphanClusterProposal[] {
  if (tracks.length < minClusterSize) return [];

  // Cap input to keep O(n^2) clustering instant (< 5ms) even on huge libraries
  const pool = tracks.slice(0, 180);
  const clusters: ClassifierTrack[][] = pool.map((t) => [t]);

  for (;;) {
    let bestI = -1;
    let bestJ = -1;
    let bestDist = Infinity;

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        // Average-linkage distance between cluster representatives (first 3 items)
        const sampleA = clusters[i].slice(0, 3);
        const sampleB = clusters[j].slice(0, 3);
        let sum = 0;
        for (const ta of sampleA) {
          for (const tb of sampleB) {
            sum += trackDistance(ta, tb);
          }
        }
        const dist = sum / (sampleA.length * sampleB.length);
        if (dist < bestDist) {
          bestDist = dist;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestI === -1 || bestDist > maxMergeDistance) break;
    clusters[bestI] = [...clusters[bestI], ...clusters[bestJ]];
    clusters.splice(bestJ, 1);
  }

  return clusters
    .filter((c) => c.length >= minClusterSize)
    .sort((a, b) => b.length - a.length)
    .map((group, idx) => {
      const scriptCounts = new Map<DetectedScript, number>();
      const macroCounts = new Map<MacroGenre, number>();
      const microCounts = new Map<string, number>();
      const bpms: number[] = [];

      for (const t of group) {
        scriptCounts.set(t.scriptDetected, (scriptCounts.get(t.scriptDetected) ?? 0) + 1);
        for (const m of t.macroGenres) {
          macroCounts.set(m, (macroCounts.get(m) ?? 0) + 1);
        }
        for (const mic of t.microGenres) {
          microCounts.set(mic, (microCounts.get(mic) ?? 0) + 1);
        }
        if (typeof t.audioFeatures?.tempo === "number" && t.audioFeatures.tempo > 0) {
          bpms.push(t.audioFeatures.tempo);
        }
      }

      const dominantScript =
        [...scriptCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "latin";
      const dominantMacroGenre =
        [...macroCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other";
      const topMicroGenres = [...microCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([g]) => g);

      const averageBpm =
        bpms.length > 0
          ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length)
          : null;

      const label = MACRO_LABELS[dominantMacroGenre] ?? MACRO_LABELS.other;
      const bpmSuffix = averageBpm ? ` · ~${averageBpm} BPM` : "";
      const scriptSuffix =
        dominantScript !== "latin" ? ` · ${dominantScript.toUpperCase()}` : "";

      return {
        clusterId: `cluster-${idx + 1}-${dominantMacroGenre}`,
        suggestedName: {
          "pt-BR": `${label["pt-BR"]}${scriptSuffix}${bpmSuffix}`,
          "en-US": `${label["en-US"]}${scriptSuffix}${bpmSuffix}`,
        },
        dominantScript,
        dominantMacroGenre,
        topMicroGenres,
        averageBpm,
        tracks: group.map((t) => ({
          spotifyTrackId: t.spotifyTrackId,
          title: t.title,
          artists: t.artists,
          scriptDetected: t.scriptDetected,
          originCountry: t.originCountry,
          bpm:
            typeof t.audioFeatures?.tempo === "number"
              ? Math.round(t.audioFeatures.tempo)
              : null,
        })),
      };
    });
}
