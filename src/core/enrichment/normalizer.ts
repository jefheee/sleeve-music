import type { DetectedScript } from "@/lib/supabase/database.types";
import type { NormalizedTrack } from "@/core/spotify/types";

/** Strip combining marks only from Latin bases so Cyrillic "й" / Japanese dakuten survive. */
function stripLatinDiacritics(input: string): string {
  return input.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC");
}

const DISTINCT_RECORDING_MARKER =
  /\b(?:ao vivo|live|remix|ac[uú]stico|acoustic|sped up|slowed|pt\.?\s*(?:1|2|i|ii)|part\s*(?:1|2|i|ii)|interlude|intro|outro)\b/iu;

const BRACKET_EDITION =
  /\s*[([]([^)\]]*)[)\]]/giu;
const EDITION_KEYWORDS =
  /\b(?:remaster(?:ed)?|deluxe(?:\s+edition)?|radio edit|single version|album version|mono|stereo|bonus track|expanded|anniversary|explicit|feat\.?|ft\.?|featuring)\b/iu;
const DASH_EDITION =
  /\s+-\s+([^-]*)$/iu;
const TRAILING_FEAT = /\s+(?:feat\.?|ft\.?|featuring)\s+.*$/iu;

/**
 * Removes mastering/edition metadata (Remastered, Radio Edit, Deluxe, Explicit, feat.)
 * while STRICTLY preserving distinct recording markers (Ao Vivo, Live, Remix, Acústico, Sped Up, Pt. 1/2, Intro/Outro).
 */
export function stripEditionSuffixes(title: string): string {
  let out = title;
  let prev: string;
  do {
    prev = out;
    out = out
      .replace(BRACKET_EDITION, (match, inner: string) => {
        if (DISTINCT_RECORDING_MARKER.test(inner)) return match;
        return EDITION_KEYWORDS.test(inner) ? "" : match;
      })
      .replace(DASH_EDITION, (match, tail: string) => {
        if (DISTINCT_RECORDING_MARKER.test(tail)) return match;
        return EDITION_KEYWORDS.test(tail) ? "" : match;
      })
      .replace(TRAILING_FEAT, "");
  } while (out !== prev);
  return out.trim();
}

/** Unicode-aware normalization that preserves Cyrillic, CJK, Arabic and Latin letters. */
export function normalizeText(input: string): string {
  return stripLatinDiacritics(input)
    .toLowerCase()
    .replace(/['’`´"]/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export function normalizeTitle(title: string): string {
  const stripped = stripEditionSuffixes(title);
  return normalizeText(stripped || title);
}

export function normalizeArtist(name: string): string {
  return normalizeText(name);
}

export function detectScript(text: string): DetectedScript {
  const counts = { latin: 0, cyrillic: 0, cjk: 0, arabic: 0 };
  for (const ch of text) {
    if (/\p{Script=Latin}/u.test(ch)) counts.latin += 1;
    else if (/\p{Script=Cyrillic}/u.test(ch)) counts.cyrillic += 1;
    else if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(ch)) counts.cjk += 1;
    else if (/\p{Script=Arabic}/u.test(ch)) counts.arabic += 1;
  }
  const total = counts.latin + counts.cyrillic + counts.cjk + counts.arabic;
  if (total === 0) return "latin";
  const [script, value] = (Object.entries(counts) as [keyof typeof counts, number][]).sort((a, b) => b[1] - a[1])[0];
  return value / total >= 0.8 ? script : "mixed";
}

/** ISRC prefixes that are registrant codes rather than ISO country codes. */
const ISRC_COUNTRY_REMAP: Record<string, string> = {
  QM: "US",
  QZ: "US",
  QT: "US",
  UK: "GB",
  CB: "CA",
};

/** Preliminary origin country from the first 2 characters of the ISRC (registration country). */
export function originCountryFromIsrc(isrc: string | null | undefined): string | null {
  if (!isrc) return null;
  const prefix = isrc.trim().slice(0, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(prefix)) return null;
  return ISRC_COUNTRY_REMAP[prefix] ?? prefix;
}

export interface CatalogSeed {
  spotify_track_id: string;
  isrc: string | null;
  title: string;
  title_norm: string;
  artists_json: { id: string | null; name: string }[];
  artist_norm: string;
  album_name: string | null;
  release_date: string | null;
  duration_ms: number | null;
  popularity: number | null;
  explicit: boolean;
  script_detected: DetectedScript;
  origin_country: string | null;
}

/** Builds the tracks_catalog seed row (cultural normalization applied at sync time). */
export function buildCatalogSeed(track: NormalizedTrack): CatalogSeed {
  const mainArtist = track.artists[0]?.name ?? "";
  return {
    spotify_track_id: track.id,
    isrc: track.isrc,
    title: track.title,
    title_norm: normalizeTitle(track.title) || normalizeText(track.title) || track.id.toLowerCase(),
    artists_json: track.artists,
    artist_norm: normalizeArtist(mainArtist),
    album_name: track.albumName,
    release_date: track.releaseDate,
    duration_ms: track.durationMs,
    popularity: track.popularity,
    explicit: track.explicit,
    script_detected: detectScript(`${track.title} ${track.artists.map((a) => a.name).join(" ")}`),
    origin_country: originCountryFromIsrc(track.isrc),
  };
}
