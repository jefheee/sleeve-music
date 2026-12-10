import type { AcousticFeatures } from "../types";

export interface ReccoBeatsResult {
  featuresBySpotifyId: Map<string, Partial<AcousticFeatures>>;
  rateLimitedSeconds: number | null;
}

interface RawReccoFeature {
  id?: string;
  href?: string;
  spotifyId?: string;
  danceability?: number;
  energy?: number;
  key?: number;
  loudness?: number;
  mode?: number;
  speechiness?: number;
  acousticness?: number;
  instrumentalness?: number;
  liveness?: number;
  valence?: number;
  tempo?: number;
  time_signature?: number;
}

const RECCOBEATS_URL = "https://api.reccobeats.com/v1/audio-features";
const MAX_BATCH = 40;

function extractSpotifyId(item: RawReccoFeature): string | null {
  if (item.spotifyId && /^[A-Za-z0-9]{22}$/.test(item.spotifyId)) return item.spotifyId;
  if (item.href) {
    const m = item.href.match(/track\/([A-Za-z0-9]{22})/);
    if (m) return m[1];
  }
  if (item.id && /^[A-Za-z0-9]{22}$/.test(item.id)) return item.id;
  return null;
}

function toAcoustic(item: RawReccoFeature): Partial<AcousticFeatures> {
  const out: Partial<AcousticFeatures> = {};
  const keys: (keyof AcousticFeatures)[] = [
    "danceability",
    "energy",
    "key",
    "loudness",
    "mode",
    "speechiness",
    "acousticness",
    "instrumentalness",
    "liveness",
    "valence",
    "tempo",
    "time_signature",
  ];
  for (const k of keys) {
    const v = item[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/**
 * Fetches audio features in batch (up to 40 Spotify track IDs per request)
 * from the free ReccoBeats API. Returns gracefully on network errors or 429.
 */
export async function fetchReccoBeatsBatch(
  spotifyIds: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<ReccoBeatsResult> {
  const featuresBySpotifyId = new Map<string, Partial<AcousticFeatures>>();
  if (spotifyIds.length === 0) return { featuresBySpotifyId, rateLimitedSeconds: null };

  const slice = spotifyIds.slice(0, MAX_BATCH);
  const url = `${RECCOBEATS_URL}?ids=${encodeURIComponent(slice.join(","))}`;

  try {
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });

    if (res.status === 429) {
      const retry = Math.max(5, Number(res.headers.get("retry-after") ?? "15") || 15);
      return { featuresBySpotifyId, rateLimitedSeconds: retry };
    }
    if (!res.ok) return { featuresBySpotifyId, rateLimitedSeconds: null };

    const json = (await res.json()) as { content?: RawReccoFeature[] } | RawReccoFeature[];
    const list = Array.isArray(json) ? json : (json.content ?? []);

    for (const item of list) {
      const spId = extractSpotifyId(item);
      if (!spId) continue;
      const af = toAcoustic(item);
      if (Object.keys(af).length > 0) {
        featuresBySpotifyId.set(spId, af);
      }
    }
  } catch {
    // Graceful fallback when ReccoBeats is unreachable
  }

  return { featuresBySpotifyId, rateLimitedSeconds: null };
}
