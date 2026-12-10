import { SlidingWindowLimiter } from "../async-queue";
import type { WeightedTag } from "../types";

/** Respects Deezer sliding window <= 40 req / 5s (freyr-js lesson). */
const deezerLimiter = new SlidingWindowLimiter(40, 5000);
const TIMEOUT_MS = 2500;

export interface FastMetadataResolution {
  /** Permanent Deezer numeric track ID ONLY — never persist signed temporary MP3 URLs. */
  deezerTrackId: number | null;
  /** Stable iTunes preview URL fallback. */
  itunesPreviewUrl: string | null;
  /** High-quality genre tags extracted from iTunes primaryGenreName & Deezer album genres. */
  genreTags: WeightedTag[];
  rateLimited: boolean;
}

interface DeezerTrackResponse {
  id?: number;
  album?: { id?: number };
  error?: { code?: number; message?: string };
}

interface DeezerSearchResponse {
  data?: { id?: number; duration?: number; album?: { id?: number } }[];
  error?: { code?: number; message?: string };
}

interface DeezerAlbumResponse {
  genres?: { data?: { name?: string }[] };
}

async function fetchDeezerAlbumGenres(
  albumId: number,
  albumGenreCache: Map<number, string[]>,
  fetchImpl: typeof fetch,
): Promise<string[]> {
  const cached = albumGenreCache.get(albumId);
  if (cached) return cached;

  await deezerLimiter.acquire();
  try {
    const res = await fetchImpl(`https://api.deezer.com/2.0/album/${albumId}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as DeezerAlbumResponse;
    const names = (data.genres?.data ?? [])
      .map((g) => g.name?.trim().toLowerCase() ?? "")
      .filter((n) => n.length >= 2 && n !== "all");
    albumGenreCache.set(albumId, names);
    return names;
  } catch {
    return [];
  }
}

async function resolveDeezerTrack(
  input: { isrc: string | null; title: string; artist: string; durationMs: number | null },
  fetchImpl: typeof fetch,
): Promise<{ id: number | null; albumId: number | null; rateLimited: boolean }> {
  if (input.isrc) {
    await deezerLimiter.acquire();
    try {
      const res = await fetchImpl(
        `https://api.deezer.com/2.0/track/isrc:${encodeURIComponent(input.isrc)}`,
        { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" },
      );
      if (res.status === 429) return { id: null, albumId: null, rateLimited: true };
      if (res.ok) {
        const data = (await res.json()) as DeezerTrackResponse;
        if (data.error?.code === 4) return { id: null, albumId: null, rateLimited: true };
        if (typeof data.id === "number" && data.id > 0) {
          return { id: data.id, albumId: data.album?.id ?? null, rateLimited: false };
        }
      }
    } catch {
      // fall through
    }
  }

  if (!input.artist.trim() || !input.title.trim()) {
    return { id: null, albumId: null, rateLimited: false };
  }
  await deezerLimiter.acquire();
  try {
    const q = `artist:"${input.artist}" track:"${input.title}"`;
    const res = await fetchImpl(
      `https://api.deezer.com/2.0/search?q=${encodeURIComponent(q)}&limit=3`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" },
    );
    if (res.status === 429) return { id: null, albumId: null, rateLimited: true };
    if (!res.ok) return { id: null, albumId: null, rateLimited: false };
    const data = (await res.json()) as DeezerSearchResponse;
    if (data.error?.code === 4) return { id: null, albumId: null, rateLimited: true };
    const candidates = data.data ?? [];
    if (candidates.length === 0) return { id: null, albumId: null, rateLimited: false };

    const best = input.durationMs
      ? (candidates.find(
          (c) => typeof c.duration === "number" && Math.abs(c.duration * 1000 - input.durationMs!) < 5000,
        ) ?? candidates[0])
      : candidates[0];

    return { id: best?.id ?? null, albumId: best?.album?.id ?? null, rateLimited: false };
  } catch {
    return { id: null, albumId: null, rateLimited: false };
  }
}

async function resolveItunesMetadata(
  artist: string,
  title: string,
  fetchImpl: typeof fetch,
): Promise<{ previewUrl: string | null; primaryGenre: string | null }> {
  if (!artist.trim() || !title.trim()) return { previewUrl: null, primaryGenre: null };
  try {
    const term = encodeURIComponent(`${artist} ${title}`);
    const res = await fetchImpl(
      `https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=1`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" },
    );
    if (!res.ok) return { previewUrl: null, primaryGenre: null };
    const data = (await res.json()) as {
      results?: { previewUrl?: string; primaryGenreName?: string }[];
    };
    const hit = data.results?.[0];
    const previewUrl =
      typeof hit?.previewUrl === "string" && hit.previewUrl.startsWith("https://")
        ? hit.previewUrl
        : null;
    const primaryGenre = hit?.primaryGenreName?.trim().toLowerCase() || null;
    return { previewUrl, primaryGenre };
  } catch {
    return { previewUrl: null, primaryGenre: null };
  }
}

/**
 * Fast parallel metadata & preview resolver with strict 2.5s timeouts & short-circuiting:
 * - When `skipGenreLookup` is true (artist cache hit), skips iTunes genre search and Deezer album calls;
 *   only resolves lightweight `deezer_track_id` (falling back to iTunes preview if Deezer misses).
 */
export async function resolveFastPreviewAndGenres(
  input: {
    isrc: string | null;
    title: string;
    artist: string;
    durationMs: number | null;
    skipGenreLookup?: boolean;
    hasPreviewAlready?: boolean;
  },
  albumGenreCache: Map<number, string[]>,
  fetchImpl: typeof fetch = fetch,
): Promise<FastMetadataResolution> {
  const genreTags: WeightedTag[] = [];

  if (input.skipGenreLookup) {
    if (input.hasPreviewAlready) {
      return { deezerTrackId: null, itunesPreviewUrl: null, genreTags, rateLimited: false };
    }
    const dz = await resolveDeezerTrack(input, fetchImpl);
    if (dz.id) {
      return { deezerTrackId: dz.id, itunesPreviewUrl: null, genreTags, rateLimited: dz.rateLimited };
    }
    const itunes = await resolveItunesMetadata(input.artist, input.title, fetchImpl);
    return {
      deezerTrackId: null,
      itunesPreviewUrl: itunes.previewUrl,
      genreTags,
      rateLimited: dz.rateLimited,
    };
  }

  // Full fast path: Deezer + iTunes in parallel
  const [dz, itunes] = await Promise.all([
    input.hasPreviewAlready
      ? Promise.resolve({ id: null, albumId: null, rateLimited: false })
      : resolveDeezerTrack(input, fetchImpl),
    resolveItunesMetadata(input.artist, input.title, fetchImpl),
  ]);

  if (itunes.primaryGenre && itunes.primaryGenre !== "music") {
    genreTags.push({ tag: itunes.primaryGenre, weight: 0.9, source: "itunes" });
  }

  if (genreTags.length === 0 && dz.albumId) {
    const dzGenres = await fetchDeezerAlbumGenres(dz.albumId, albumGenreCache, fetchImpl);
    for (const g of dzGenres) {
      genreTags.push({ tag: g, weight: 0.85, source: "deezer" });
    }
  }

  return {
    deezerTrackId: dz.id,
    itunesPreviewUrl: itunes.previewUrl,
    genreTags,
    rateLimited: dz.rateLimited,
  };
}
