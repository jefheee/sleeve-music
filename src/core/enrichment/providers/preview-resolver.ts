import { SlidingWindowLimiter } from "../async-queue";

/** Respects Deezer sliding window <= 40 req / 5s (freyr-js lesson). */
const deezerLimiter = new SlidingWindowLimiter(40, 5000);

export interface PreviewResolution {
  /** Permanent Deezer numeric track ID ONLY — never persist signed temporary MP3 URLs. */
  deezerTrackId: number | null;
  /** Stable iTunes preview URL fallback when Deezer lookup fails. */
  itunesPreviewUrl: string | null;
  rateLimited: boolean;
}

interface DeezerTrackResponse {
  id?: number;
  error?: { code?: number; message?: string };
}

interface DeezerSearchResponse {
  data?: { id?: number; duration?: number }[];
  error?: { code?: number; message?: string };
}

async function resolveDeezerId(
  input: { isrc: string | null; title: string; artist: string; durationMs: number | null },
  fetchImpl: typeof fetch,
): Promise<{ id: number | null; rateLimited: boolean }> {
  if (input.isrc) {
    await deezerLimiter.acquire();
    try {
      const res = await fetchImpl(
        `https://api.deezer.com/2.0/track/isrc:${encodeURIComponent(input.isrc)}`,
        { signal: AbortSignal.timeout(4000), cache: "no-store" },
      );
      if (res.status === 429) return { id: null, rateLimited: true };
      if (res.ok) {
        const data = (await res.json()) as DeezerTrackResponse;
        if (data.error?.code === 4) return { id: null, rateLimited: true };
        if (typeof data.id === "number" && data.id > 0) return { id: data.id, rateLimited: false };
      }
    } catch {
      // fall through to search
    }
  }

  if (!input.artist.trim() || !input.title.trim()) return { id: null, rateLimited: false };
  await deezerLimiter.acquire();
  try {
    const q = `artist:"${input.artist}" track:"${input.title}"`;
    const res = await fetchImpl(
      `https://api.deezer.com/2.0/search?q=${encodeURIComponent(q)}&limit=3`,
      { signal: AbortSignal.timeout(4000), cache: "no-store" },
    );
    if (res.status === 429) return { id: null, rateLimited: true };
    if (!res.ok) return { id: null, rateLimited: false };
    const data = (await res.json()) as DeezerSearchResponse;
    if (data.error?.code === 4) return { id: null, rateLimited: true };
    const candidates = data.data ?? [];
    if (candidates.length === 0) return { id: null, rateLimited: false };

    if (input.durationMs) {
      const best = candidates.find(
        (c) => typeof c.duration === "number" && Math.abs(c.duration * 1000 - input.durationMs!) < 5000,
      );
      if (best?.id) return { id: best.id, rateLimited: false };
    }
    return { id: candidates[0]?.id ?? null, rateLimited: false };
  } catch {
    return { id: null, rateLimited: false };
  }
}

async function resolveItunesPreview(
  artist: string,
  title: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  if (!artist.trim() || !title.trim()) return null;
  try {
    const term = encodeURIComponent(`${artist} ${title}`);
    const res = await fetchImpl(
      `https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=1`,
      { signal: AbortSignal.timeout(4000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: { previewUrl?: string }[] };
    const preview = data.results?.[0]?.previewUrl;
    return typeof preview === "string" && preview.startsWith("https://") ? preview : null;
  } catch {
    return null;
  }
}

/**
 * Resolves permanent preview metadata:
 * 1) Deezer numeric track ID (ISRC -> search)
 * 2) iTunes stable preview URL fallback
 */
export async function resolvePreviewMetadata(
  input: { isrc: string | null; title: string; artist: string; durationMs: number | null },
  fetchImpl: typeof fetch = fetch,
): Promise<PreviewResolution> {
  const dz = await resolveDeezerId(input, fetchImpl);
  if (dz.id) {
    return { deezerTrackId: dz.id, itunesPreviewUrl: null, rateLimited: dz.rateLimited };
  }

  const itunesPreviewUrl = await resolveItunesPreview(input.artist, input.title, fetchImpl);
  return {
    deezerTrackId: null,
    itunesPreviewUrl,
    rateLimited: dz.rateLimited,
  };
}
