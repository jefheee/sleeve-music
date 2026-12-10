import { SlidingWindowLimiter } from "../async-queue";
import type { WeightedTag } from "../types";

const MB_BASE = "https://musicbrainz.org/ws/2";
const MB_USER_AGENT =
  process.env.ENRICHMENT_USER_AGENT?.trim() ||
  "SleeveMusic/1.0 (https://sleevemusic.vercel.app)";

/** Strictly obeys MusicBrainz 1 req/s etiquette limit. */
const mbLimiter = new SlidingWindowLimiter(1, 1100);

export interface MusicBrainzEnrichment {
  originCountry: string | null;
  primaryLanguage: string | null;
  tags: WeightedTag[];
  rateLimited: boolean;
}

interface MbRecording {
  tags?: { name?: string; count?: number }[];
  releases?: { country?: string; "text-representation"?: { language?: string } }[];
  "artist-credit"?: { artist?: { id?: string; country?: string; area?: { "iso-3166-1-codes"?: string[] } } }[];
}

async function mbFetch(path: string, fetchImpl: typeof fetch): Promise<{ json: unknown; rateLimited: boolean }> {
  await mbLimiter.acquire();
  try {
    const res = await fetchImpl(`${MB_BASE}${path}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": MB_USER_AGENT,
      },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (res.status === 429 || res.status === 503) {
      return { json: null, rateLimited: true };
    }
    if (!res.ok) return { json: null, rateLimited: false };
    return { json: await res.json(), rateLimited: false };
  } catch {
    return { json: null, rateLimited: false };
  }
}

function parseRecording(rec: MbRecording): Omit<MusicBrainzEnrichment, "rateLimited"> {
  const artist = rec["artist-credit"]?.[0]?.artist;
  const country =
    artist?.country ??
    artist?.area?.["iso-3166-1-codes"]?.[0] ??
    rec.releases?.find((r) => r.country && r.country.length === 2)?.country ??
    null;

  const lang =
    rec.releases?.find((r) => r["text-representation"]?.language)?.["text-representation"]?.language ??
    null;

  const tags: WeightedTag[] = (rec.tags ?? [])
    .filter((t) => t.name && t.name.trim().length >= 2)
    .slice(0, 8)
    .map((t) => ({
      tag: (t.name as string).trim().toLowerCase(),
      weight: Math.min(1, Math.max(0.25, (t.count ?? 1) / 5)),
      source: "musicbrainz" as const,
    }));

  return {
    originCountry: country && /^[A-Z]{2}$/i.test(country) ? country.toUpperCase() : null,
    primaryLanguage: lang && lang !== "mul" && lang !== "zxx" ? lang.toLowerCase() : null,
    tags,
  };
}

/**
 * Queries MusicBrainz recording search by ISRC first, falling back to normalized title+artist.
 */
export async function fetchMusicBrainzMetadata(
  input: { isrc: string | null; titleNorm: string; artistNorm: string },
  fetchImpl: typeof fetch = fetch,
): Promise<MusicBrainzEnrichment> {
  const empty: MusicBrainzEnrichment = {
    originCountry: null,
    primaryLanguage: null,
    tags: [],
    rateLimited: false,
  };

  if (input.isrc) {
    const query = encodeURIComponent(`isrc:${input.isrc}`);
    const { json, rateLimited } = await mbFetch(`/recording?query=${query}&limit=1&fmt=json`, fetchImpl);
    if (rateLimited) return { ...empty, rateLimited: true };
    const recordings = (json as { recordings?: MbRecording[] } | null)?.recordings ?? [];
    if (recordings.length > 0) {
      return { ...parseRecording(recordings[0]), rateLimited: false };
    }
  }

  if (!input.titleNorm || !input.artistNorm) return empty;
  const fallbackQuery = encodeURIComponent(
    `recording:"${input.titleNorm}" AND artist:"${input.artistNorm}"`,
  );
  const { json, rateLimited } = await mbFetch(
    `/recording?query=${fallbackQuery}&limit=1&fmt=json`,
    fetchImpl,
  );
  if (rateLimited) return { ...empty, rateLimited: true };
  const recordings = (json as { recordings?: MbRecording[] } | null)?.recordings ?? [];
  if (recordings.length === 0) return empty;

  return { ...parseRecording(recordings[0]), rateLimited: false };
}
