export interface DiagnosticRow {
  playlistId: string | null;
  sourceType: "liked" | "playlist";
  trackId: string;
  titleNorm: string;
  artistNorm: string;
  durationMs: number | null;
  position: number | null;
}

export const SEMANTIC_DURATION_TOLERANCE_MS = 2000;

export interface ExactDuplicateGroup {
  kind: "same-id";
  trackId: string;
  positions: (number | null)[];
}

export interface SemanticDuplicateGroup {
  kind: "same-normalized";
  titleNorm: string;
  artistNorm: string;
  trackIds: string[];
  positions: (number | null)[];
}

/** Liked tracks that are not in any (monitored) playlist. */
export function findOrphans(liked: DiagnosticRow[], playlistRows: DiagnosticRow[], monitoredPlaylistIds: Set<string>): DiagnosticRow[] {
  const inPlaylists = new Set<string>();
  for (const row of playlistRows) {
    if (row.playlistId && monitoredPlaylistIds.has(row.playlistId)) inPlaylists.add(row.trackId);
  }
  return liked.filter((row) => !inPlaylists.has(row.trackId));
}

/** Same spotify_track_id appearing more than once in a single playlist. */
export function findExactDuplicates(rows: DiagnosticRow[]): ExactDuplicateGroup[] {
  const byId = new Map<string, (number | null)[]>();
  for (const row of rows) {
    const list = byId.get(row.trackId) ?? [];
    list.push(row.position);
    byId.set(row.trackId, list);
  }
  return [...byId.entries()]
    .filter(([, positions]) => positions.length > 1)
    .map(([trackId, positions]) => ({ kind: "same-id" as const, trackId, positions }));
}

/**
 * Different track ids with the same normalized title + main artist and
 * a duration difference below 2000ms (spotify-dedup heuristic) within one playlist.
 */
export function findSemanticDuplicates(rows: DiagnosticRow[]): SemanticDuplicateGroup[] {
  const buckets = new Map<string, DiagnosticRow[]>();
  for (const row of rows) {
    if (!row.titleNorm || !row.artistNorm) continue;
    const key = `${row.artistNorm}\u0000${row.titleNorm}`;
    const list = buckets.get(key) ?? [];
    list.push(row);
    buckets.set(key, list);
  }

  const groups: SemanticDuplicateGroup[] = [];
  for (const list of buckets.values()) {
    const distinctIds = new Set(list.map((r) => r.trackId));
    if (distinctIds.size < 2) continue;

    // Cluster by duration proximity against any member already in the cluster.
    const clusters: DiagnosticRow[][] = [];
    for (const row of list) {
      const cluster = clusters.find((c) =>
        c.some(
          (m) =>
            m.durationMs == null ||
            row.durationMs == null ||
            Math.abs(m.durationMs - row.durationMs) < SEMANTIC_DURATION_TOLERANCE_MS,
        ),
      );
      if (cluster) cluster.push(row);
      else clusters.push([row]);
    }

    for (const cluster of clusters) {
      const ids = [...new Set(cluster.map((r) => r.trackId))];
      if (ids.length < 2) continue;
      groups.push({
        kind: "same-normalized",
        titleNorm: cluster[0].titleNorm,
        artistNorm: cluster[0].artistNorm,
        trackIds: ids,
        positions: cluster.map((r) => r.position),
      });
    }
  }
  return groups;
}
