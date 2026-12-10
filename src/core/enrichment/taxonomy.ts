import type { MacroGenre } from "./types";

/**
 * Hierarchical taxonomy mapping niche subgenres / community tags
 * to standardized macro-genres for consistent cross-playlist classification.
 */
export const MICRO_TO_MACRO_TAXONOMY: Record<string, MacroGenre> = {
  "russian post-punk": "post-punk",
  coldwave: "post-punk",
  darkwave: "post-punk",
  sovietwave: "post-punk",
  shoegaze: "rock",
  "indie rock": "rock",
  "ambient techno": "electronic",
  "minimal synth": "electronic",
  synthwave: "electronic",
  "city pop": "pop",
  "shibuya-kei": "pop",
  "jazz fusion": "jazz",
  "modern classical": "classical",
  mpb: "latin-brazilian",
  "bossa nova": "latin-brazilian",
  "baile funk": "latin-brazilian",
  "boom bap": "hip-hop",
  trap: "hip-hop",
  "neo soul": "rnb-soul",
  "black metal": "metal",
  "doom metal": "metal",
};

/**
 * Maps a raw niche tag into its canonical MacroGenre using exact and substring lookup.
 */
export function resolveMacroGenre(rawTag: string): MacroGenre {
  const normalized = rawTag.trim().toLowerCase();
  if (normalized in MICRO_TO_MACRO_TAXONOMY) {
    return MICRO_TO_MACRO_TAXONOMY[normalized];
  }

  for (const [micro, macro] of Object.entries(MICRO_TO_MACRO_TAXONOMY)) {
    if (normalized.includes(micro)) {
      return macro;
    }
  }

  return "other";
}
