import type { WeightedTag } from "../types";

const LASTFM_ENDPOINT = "https://ws.audioscrobbler.com/2.0/";

const JUNK_TAGS = new Set([
  "seen live",
  "favorites",
  "favourites",
  "favorite",
  "favourite",
  "my music",
  "awesome",
  "love",
  "loved",
  "beautiful",
  "good",
  "great",
  "chill",
  "cool",
  "best",
  "spotify",
  "under 2000 listeners",
  "albums i own",
  "check out",
  "to listen",
  "my favorite",
]);

function isValidLastFmTag(name: string): boolean {
  const clean = name.trim().toLowerCase();
  if (clean.length < 2 || clean.length > 36) return false;
  if (JUNK_TAGS.has(clean)) return false;
  if (/^\d{4}s?$/.test(clean)) return false; // isolated year
  if (/^under \d+ listeners/.test(clean)) return false;
  return true;
}

interface RawLastFmTag {
  name?: string;
  count?: number | string;
}

async function queryTopTags(
  params: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<{ tags: WeightedTag[]; rateLimited: boolean }> {
  const url = new URL(LASTFM_ENDPOINT);
  url.search = new URLSearchParams({ ...params, format: "json" }).toString();

  try {
    const res = await fetchImpl(url.toString(), {
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    });
    if (res.status === 429) return { tags: [], rateLimited: true };
    if (!res.ok) return { tags: [], rateLimited: false };

    const data = (await res.json()) as {
      error?: number;
      toptags?: { tag?: RawLastFmTag[] | RawLastFmTag };
    };
    if (data.error === 29) return { tags: [], rateLimited: true };

    const rawList = data.toptags?.tag;
    const arr = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];
    const tags: WeightedTag[] = [];

    for (const item of arr) {
      const name = item.name?.trim().toLowerCase() ?? "";
      if (!isValidLastFmTag(name)) continue;
      const count = Number(item.count ?? 50);
      const weight = Number.isFinite(count) ? Math.min(1, Math.max(0.1, count / 100)) : 0.5;
      tags.push({ tag: name, weight: Number(weight.toFixed(3)), source: "lastfm" });
      if (tags.length >= 10) break;
    }
    return { tags, rateLimited: false };
  } catch {
    return { tags: [], rateLimited: false };
  }
}

export function isLastFmConfigured(): boolean {
  return Boolean(process.env.LASTFM_API_KEY?.trim());
}

/**
 * Fetches community tags from Last.fm (`track.getTopTags` with fallback to `artist.getTopTags`).
 * Silently returns empty array if LASTFM_API_KEY is not configured.
 */
export async function fetchLastFmTags(
  artist: string,
  trackTitle: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ tags: WeightedTag[]; rateLimited: boolean }> {
  const apiKey = process.env.LASTFM_API_KEY?.trim();
  if (!apiKey || !artist.trim()) return { tags: [], rateLimited: false };

  const trackRes = await queryTopTags(
    {
      method: "track.getTopTags",
      artist,
      track: trackTitle,
      autocorrect: "1",
      api_key: apiKey,
    },
    fetchImpl,
  );
  if (trackRes.rateLimited || trackRes.tags.length >= 2) {
    return trackRes;
  }

  const artistRes = await queryTopTags(
    {
      method: "artist.getTopTags",
      artist,
      autocorrect: "1",
      api_key: apiKey,
    },
    fetchImpl,
  );

  const combined = [...trackRes.tags];
  const seen = new Set(combined.map((t) => t.tag));
  for (const tag of artistRes.tags) {
    if (!seen.has(tag.tag)) {
      combined.push({ ...tag, weight: Number((tag.weight * 0.85).toFixed(3)) });
      seen.add(tag.tag);
    }
  }
  return { tags: combined.slice(0, 10), rateLimited: artistRes.rateLimited };
}
