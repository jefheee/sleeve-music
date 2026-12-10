import type { DetectedScript } from "@/lib/supabase/database.types";
import type { MacroGenre } from "./types";

/**
 * Deterministic hierarchical taxonomy mapping 165+ niche subgenres and PT/EN aliases
 * into 20 canonical macro-genres. Zero LLM calls; 100% Spotify 2026 compliant.
 */
export const MICRO_TO_MACRO_TAXONOMY: Record<string, MacroGenre> = {
  // --- Brazilian Scenes ---
  "funk carioca": "funk-br",
  "funk mandelao": "funk-br",
  "funk mandelão": "funk-br",
  "funk paulista": "funk-br",
  "funk ostentacao": "funk-br",
  "funk ostentação": "funk-br",
  "funk melody": "funk-br",
  "funk 2000": "funk-br",
  "funk 2k": "funk-br",
  "funk antigo": "funk-br",
  "funk das antigas": "funk-br",
  "funk conscient": "funk-br",
  "funk consciente": "funk-br",
  "funk 150 bpm": "funk-br",
  "baile funk": "funk-br",
  "brega funk": "funk-br",
  "funk brasileiro": "funk-br",
  "funk br": "funk-br",
  "funk mtg": "funk-br",
  "mtg": "funk-br",
  "proibidao": "funk-br",
  "proibidão": "funk-br",
  "mpb": "mpb",
  "musica popular brasileira": "mpb",
  "música popular brasileira": "mpb",
  "bossa nova": "mpb",
  "tropicalia": "mpb",
  "tropicália": "mpb",
  "nova mpb": "mpb",
  "samba-cancao": "mpb",
  "clube da esquina": "mpb",
  "manguebeat": "mpb",
  "pagode": "pagode-samba",
  "pagode romantico": "pagode-samba",
  "pagode romântico": "pagode-samba",
  "pagode baiano": "pagode-samba",
  "pagodao": "pagode-samba",
  "pagodão": "pagode-samba",
  "samba": "pagode-samba",
  "samba de raiz": "pagode-samba",
  "samba rock": "pagode-samba",
  "samba-enredo": "pagode-samba",
  "partido alto": "pagode-samba",
  "choro": "pagode-samba",
  "axe": "pagode-samba",
  "axé": "pagode-samba",
  "sertanejo": "sertanejo",
  "sertanejo universitario": "sertanejo",
  "sertanejo universitário": "sertanejo",
  "sertanejo raiz": "sertanejo",
  "modao": "sertanejo",
  "modão": "sertanejo",
  "agronejo": "sertanejo",
  "feminejo": "sertanejo",
  "sofrencia": "sertanejo",
  "sofrência": "sertanejo",
  "arrocha": "sertanejo",
  "forro": "sertanejo",
  "forró": "sertanejo",
  "piseiro": "sertanejo",
  "pisadinha": "sertanejo",
  "vaquejada": "sertanejo",
  "trap br": "hip-hop",
  "trap brasileiro": "hip-hop",
  "rap nacional": "hip-hop",
  "rap brasileiro": "hip-hop",
  "boombap": "hip-hop",
  "boombap br": "hip-hop",
  "rock nacional": "rock",
  "rock brasileiro": "rock",

  // --- Eastern European & Slavic Scenes ---
  "russian post-punk": "post-punk",
  "soviet post-punk": "post-punk",
  "post-punk": "post-punk",
  "post punk": "post-punk",
  "coldwave": "post-punk",
  "cold wave": "post-punk",
  "darkwave": "post-punk",
  "dark wave": "post-punk",
  "sovietwave": "post-punk",
  "minimal wave": "post-punk",
  "gothic rock": "post-punk",
  "goth rock": "post-punk",
  "deathrock": "post-punk",
  "new wave": "post-punk",
  "no wave": "post-punk",
  "hardbass": "slavic-eastern",
  "russian pop": "slavic-eastern",
  "russian rock": "slavic-eastern",
  "russian rap": "slavic-eastern",
  "russian hip hop": "slavic-eastern",
  "russian indie": "slavic-eastern",
  "russian electronic": "slavic-eastern",
  "ukrainian pop": "slavic-eastern",
  "ukrainian rock": "slavic-eastern",
  "belarusian post-punk": "post-punk",
  "polish rock": "slavic-eastern",
  "balkan pop": "slavic-eastern",
  "balkan beat": "slavic-eastern",
  "turbo-folk": "slavic-eastern",
  "slavic folk": "slavic-eastern",
  "slavic": "slavic-eastern",
  "schlager": "pop",
  "europop": "pop",
  "eurodance": "electronic",
  "phonk": "hip-hop",
  "drift phonk": "electronic",
  "brazilian phonk": "funk-br",
  "memphis rap": "hip-hop",

  // --- Japanese & Korean Scenes ---
  "city pop": "j-pop",
  "shibuya-kei": "j-pop",
  "j-pop": "j-pop",
  "jpop": "j-pop",
  "anime": "j-pop",
  "anisong": "j-pop",
  "j-rock": "j-pop",
  "jrock": "j-pop",
  "visual kei": "j-pop",
  "vocaloid": "j-pop",
  "japanese indie": "j-pop",
  "japanese jazz": "jazz",
  "k-pop": "k-pop",
  "kpop": "k-pop",
  "korean pop": "k-pop",
  "k-hip-hop": "k-pop",
  "k-r&b": "k-pop",
  "k-indie": "k-pop",

  // --- Electronic & Ambient ---
  "electronic": "electronic",
  "eletronica": "electronic",
  "eletrônica": "electronic",
  "edm": "electronic",
  "synthpop": "electronic",
  "synth-pop": "electronic",
  "synthwave": "electronic",
  "retrowave": "electronic",
  "vaporwave": "electronic",
  "house": "electronic",
  "deep house": "electronic",
  "tech house": "electronic",
  "progressive house": "electronic",
  "french house": "electronic",
  "acid house": "electronic",
  "afro house": "electronic",
  "melodic house": "electronic",
  "techno": "electronic",
  "minimal techno": "electronic",
  "hard techno": "electronic",
  "melodic techno": "electronic",
  "ambient techno": "electronic",
  "dub techno": "electronic",
  "drum and bass": "electronic",
  "drum & bass": "electronic",
  "dnb": "electronic",
  "liquid dnb": "electronic",
  "jungle": "electronic",
  "uk garage": "electronic",
  "2-step": "electronic",
  "dubstep": "electronic",
  "breakbeat": "electronic",
  "idm": "electronic",
  "electro": "electronic",
  "electroclash": "electronic",
  "trance": "electronic",
  "psytrance": "electronic",
  "hyperpop": "electronic",
  "future bass": "electronic",
  "glitch": "electronic",
  "minimal synth": "electronic",
  "ebm": "electronic",
  "industrial": "electronic",
  "trip-hop": "electronic",
  "downtempo": "electronic",
  "chillwave": "electronic",
  "ambient": "ambient",
  "dark ambient": "ambient",
  "drone": "ambient",
  "new age": "ambient",
  "lo-fi": "ambient",
  "lofi": "ambient",
  "lo-fi beats": "ambient",
  "chillout": "ambient",
  "soundscape": "ambient",

  // --- Rock, Indie & Metal ---
  "rock": "rock",
  "classic rock": "rock",
  "hard rock": "rock",
  "alternative rock": "rock",
  "alt rock": "rock",
  "grunge": "rock",
  "britpop": "rock",
  "garage rock": "rock",
  "psychedelic rock": "rock",
  "progressive rock": "rock",
  "prog rock": "rock",
  "punk": "rock",
  "punk rock": "rock",
  "pop punk": "rock",
  "skate punk": "rock",
  "hardcore punk": "rock",
  "shoegaze": "indie",
  "dream pop": "indie",
  "midwest emo": "indie",
  "emo": "indie",
  "math rock": "indie",
  "post-rock": "indie",
  "indie": "indie",
  "indie rock": "indie",
  "indie pop": "indie",
  "bedroom pop": "indie",
  "lo-fi indie": "indie",
  "chamber pop": "indie",
  "slacker rock": "indie",
  "metal": "metal",
  "heavy metal": "metal",
  "nu metal": "metal",
  "thrash metal": "metal",
  "death metal": "metal",
  "black metal": "metal",
  "doom metal": "metal",
  "metalcore": "metal",
  "deathcore": "metal",
  "power metal": "metal",
  "progressive metal": "metal",
  "stoner metal": "metal",
  "sludge metal": "metal",

  // --- Pop, Hip-Hop & R&B ---
  "pop": "pop",
  "dance pop": "pop",
  "electropop": "pop",
  "art pop": "pop",
  "teen pop": "pop",
  "disco": "pop",
  "italo disco": "pop",
  "hip-hop": "hip-hop",
  "hip hop": "hip-hop",
  "rap": "hip-hop",
  "boom bap": "hip-hop",
  "trap": "hip-hop",
  "drill": "hip-hop",
  "uk drill": "hip-hop",
  "gangsta rap": "hip-hop",
  "conscious hip hop": "hip-hop",
  "cloud rap": "hip-hop",
  "old school hip hop": "hip-hop",
  "r&b": "r-and-b",
  "rnb": "r-and-b",
  "r-and-b": "r-and-b",
  "contemporary r&b": "r-and-b",
  "neo soul": "r-and-b",
  "neo-soul": "r-and-b",
  "soul": "r-and-b",
  "funk": "r-and-b",
  "motown": "r-and-b",
  "quiet storm": "r-and-b",
  "gospel": "r-and-b",

  // --- Jazz, Classical, Folk & Latin ---
  "jazz": "jazz",
  "jazz fusion": "jazz",
  "bebop": "jazz",
  "cool jazz": "jazz",
  "smooth jazz": "jazz",
  "acid jazz": "jazz",
  "nu jazz": "jazz",
  "swing": "jazz",
  "blues": "jazz",
  "classical": "classical",
  "modern classical": "classical",
  "neoclassical": "classical",
  "contemporary classical": "classical",
  "baroque": "classical",
  "romantic": "classical",
  "opera": "classical",
  "soundtrack": "classical",
  "film score": "classical",
  "orchestral": "classical",
  "piano": "classical",
  "folk": "folk-country",
  "indie folk": "folk-country",
  "americana": "folk-country",
  "country": "folk-country",
  "bluegrass": "folk-country",
  "singer-songwriter": "folk-country",
  "acoustic": "folk-country",
  "latin": "latin",
  "latin pop": "latin",
  "latin rock": "latin",
  "reggaeton": "latin",
  "urbano latino": "latin",
  "salsa": "latin",
  "bachata": "latin",
  "cumbia": "latin",
  "merengue": "latin",
  "flamenco": "latin",
  "tango": "latin",
  "bolero": "latin",
  "reggae": "latin",
  "dub": "latin",
  "ska": "latin",
};

const SLAVIC_COUNTRIES = new Set(["RU", "BY", "UA", "PL", "RS", "BG", "CZ", "SK", "HR", "SI", "BA", "MK", "KZ"]);

const SORTED_MICRO_KEYS = Object.keys(MICRO_TO_MACRO_TAXONOMY).sort(
  (a, b) => b.length - a.length,
);

function normalizeTagKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Maps a single raw tag into its canonical MacroGenre using exact and longest-substring match.
 */
export function resolveMacroGenre(rawTag: string): MacroGenre {
  const normalized = normalizeTagKey(rawTag);
  if (!normalized) return "other";
  if (normalized in MICRO_TO_MACRO_TAXONOMY) {
    return MICRO_TO_MACRO_TAXONOMY[normalized];
  }
  for (const key of SORTED_MICRO_KEYS) {
    if (normalized.includes(key)) {
      return MICRO_TO_MACRO_TAXONOMY[key];
    }
  }
  return "other";
}

export interface TaxonomyResolution {
  macroGenres: MacroGenre[];
  microGenres: string[];
  normalizedTags: Record<string, number>;
}

/**
 * Pure deterministic taxonomy resolver converting raw community/provider tags
 * plus optional cultural signals (script/country) into up to 2 macro-genres and 5 micro-genres.
 */
export function resolveTaxonomy(
  rawTags: string[],
  script?: DetectedScript,
  country?: string | null,
  artistName?: string | null,
): TaxonomyResolution {
  const normalizedTags: Record<string, number> = {};
  const macroScores = new Map<MacroGenre, number>();
  const microScores = new Map<string, number>();

  rawTags.forEach((raw, idx) => {
    const clean = normalizeTagKey(raw);
    if (!clean || clean.length < 2) return;
    // Earlier tags in provider responses carry higher relevance
    const weight = Math.max(0.2, 1 - idx * 0.08);
    normalizedTags[clean] = Math.max(normalizedTags[clean] ?? 0, Number(weight.toFixed(3)));

    const macro = resolveMacroGenre(clean);
    if (macro !== "other") {
      macroScores.set(macro, (macroScores.get(macro) ?? 0) + weight);
      microScores.set(clean, (microScores.get(clean) ?? 0) + weight);
    } else if (clean.length <= 28) {
      // Keep short niche tags as secondary micro candidates
      microScores.set(clean, (microScores.get(clean) ?? 0) + weight * 0.45);
    }
  });

  // Cultural reinforcement when tags are sparse
  const upperCountry = country?.trim().toUpperCase() ?? null;
  if (script === "cyrillic" || (upperCountry && SLAVIC_COUNTRIES.has(upperCountry))) {
    if (macroScores.size === 0) {
      macroScores.set("slavic-eastern", 0.65);
    } else if (macroScores.has("post-punk") && !microScores.has("russian post-punk")) {
      microScores.set("russian post-punk", 0.7);
    }
  }
  if (script === "cjk" && upperCountry === "JP" && macroScores.size === 0) {
    macroScores.set("j-pop", 0.6);
  }
  if (script === "cjk" && upperCountry === "KR" && macroScores.size === 0) {
    macroScores.set("k-pop", 0.6);
  }
  // Lightweight BR Funk heuristic for `MC ...` artists when no conflicting genre exists
  if (
    artistName &&
    /^mc\s+/i.test(artistName.trim()) &&
    (script === undefined || script === "latin") &&
    (!upperCountry || upperCountry === "BR") &&
    macroScores.size === 0
  ) {
    macroScores.set("funk-br", 0.55);
    microScores.set("funk carioca", 0.5);
  }

  const macroGenres = [...macroScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([m]) => m);

  const microGenres = [...microScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([m]) => m);

  return {
    macroGenres,
    microGenres,
    normalizedTags,
  };
}
