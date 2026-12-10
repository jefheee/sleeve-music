import type { WeightedTag } from "../types";

export interface WikidataFallbackResult {
  originCountry: string | null;
  tags: WeightedTag[];
}

const COUNTRY_KEYWORDS: [RegExp, string][] = [
  [/\b(russian|russia|moscow|saint petersburg)\b/i, "RU"],
  [/\b(belarusian|belarus|minsk)\b/i, "BY"],
  [/\b(ukrainian|ukraine|kyiv)\b/i, "UA"],
  [/\b(brazilian|brazil|rio de janeiro|são paulo|sao paulo)\b/i, "BR"],
  [/\b(japanese|japan|tokyo|osaka)\b/i, "JP"],
  [/\b(south korean|korean|seoul)\b/i, "KR"],
  [/\b(british|english|london|manchester|scottish|welsh)\b/i, "GB"],
  [/\b(american|united states|los angeles|new york|chicago|atlanta)\b/i, "US"],
  [/\b(german|germany|berlin)\b/i, "DE"],
  [/\b(french|france|paris)\b/i, "FR"],
  [/\b(swedish|sweden|stockholm)\b/i, "SE"],
  [/\b(canadian|canada|toronto|montreal)\b/i, "CA"],
  [/\b(polish|poland|warsaw)\b/i, "PL"],
  [/\b(italian|italy|rome|milan)\b/i, "IT"],
  [/\b(spanish|spain|madrid|barcelona)\b/i, "ES"],
  [/\b(mexican|mexico)\b/i, "MX"],
  [/\b(argentine|argentina|buenos aires)\b/i, "AR"],
];

const GENRE_PATTERNS = [
  "post-punk",
  "coldwave",
  "darkwave",
  "synthpop",
  "synthwave",
  "city pop",
  "shibuya-kei",
  "shoegaze",
  "indie rock",
  "indie pop",
  "alternative rock",
  "electronic",
  "ambient",
  "techno",
  "house",
  "drum and bass",
  "hip hop",
  "trap",
  "funk carioca",
  "bossa nova",
  "mpb",
  "samba",
  "pagode",
  "sertanejo",
  "jazz",
  "classical",
  "metal",
  "r&b",
  "soul",
  "reggaeton",
  "k-pop",
  "j-pop",
];

/**
 * Lightweight on-demand fallback using the official Wikipedia REST summary API.
 * Triggered only when an artist still has neither origin_country nor genres
 * after MusicBrainz + Last.fm. Short 2.5s timeout + per-batch in-memory cache.
 */
export async function fetchWikidataArtistFallback(
  artistName: string,
  cache: Map<string, WikidataFallbackResult>,
  fetchImpl: typeof fetch = fetch,
): Promise<WikidataFallbackResult> {
  const key = artistName.trim().toLowerCase();
  if (!key) return { originCountry: null, tags: [] };
  const cached = cache.get(key);
  if (cached) return cached;

  const empty: WikidataFallbackResult = { originCountry: null, tags: [] };
  const slug = encodeURIComponent(artistName.trim().replace(/\s+/g, "_"));

  try {
    const res = await fetchImpl(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "SleeveMusic/1.0 (https://sleevemusic.vercel.app)",
        },
        signal: AbortSignal.timeout(2500),
        cache: "no-store",
      },
    );
    if (!res.ok) {
      cache.set(key, empty);
      return empty;
    }

    const data = (await res.json()) as { description?: string; extract?: string };
    const text = `${data.description ?? ""} ${data.extract ?? ""}`;
    if (!/(music|band|singer|rapper|dj|composer|musician|producer|duo|group)/i.test(text)) {
      cache.set(key, empty);
      return empty;
    }

    let originCountry: string | null = null;
    for (const [pattern, code] of COUNTRY_KEYWORDS) {
      if (pattern.test(text)) {
        originCountry = code;
        break;
      }
    }

    const lower = text.toLowerCase();
    const tags: WeightedTag[] = [];
    for (const genre of GENRE_PATTERNS) {
      if (lower.includes(genre)) {
        tags.push({ tag: genre, weight: 0.65, source: "wikidata" });
      }
      if (tags.length >= 4) break;
    }

    const result: WikidataFallbackResult = { originCountry, tags };
    cache.set(key, result);
    return result;
  } catch {
    cache.set(key, empty);
    return empty;
  }
}
