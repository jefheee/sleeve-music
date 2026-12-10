import { MICRO_TO_MACRO_TAXONOMY } from "@/core/enrichment/taxonomy";
import type { MacroGenre } from "@/core/enrichment/types";
import type { DetectedScript } from "@/lib/supabase/database.types";
import type { PlaylistMoodBias, PlaylistSemanticPriors } from "./types";

const CULTURAL_RULES: {
  pattern: RegExp;
  scripts?: DetectedScript[];
  countries?: string[];
  macros?: MacroGenre[];
}[] = [
  {
    pattern: /\b(slav|slavic|eslav\w*|russ\w*|russa|russo|soviet\w*|moscow|minsk|eastern|leste|doomer|molchat|kino)\b/i,
    scripts: ["cyrillic"],
    countries: ["RU", "BY", "UA", "PL", "KZ"],
    macros: ["post-punk", "slavic-eastern"],
  },
  {
    pattern: /\b(tokyo|japan\w*|japo\w*|jp|city pop|shibuya|anime|j-?pop|j-?rock)\b/i,
    scripts: ["cjk"],
    countries: ["JP"],
    macros: ["j-pop"],
  },
  {
    pattern: /\b(k-?pop|korea\w*|corea\w*|seoul|kr)\b/i,
    scripts: ["cjk"],
    countries: ["KR"],
    macros: ["k-pop"],
  },
  {
    pattern: /\b(arab\w*|habibi|oriental)\b/i,
    scripts: ["arabic"],
    countries: ["EG", "LB", "MA", "SA"],
  },
  {
    pattern: /\b(brasil\w*|brazil\w*|br|carioca|paulista|baile|mpb|pagode|samba|sertanejo|forro|forró|piseiro)\b/i,
    countries: ["BR"],
  },
  {
    pattern: /\b(latin\w*|reggaeton|salsa|bachata|cumbia|espanhol|spanish)\b/i,
    countries: ["ES", "MX", "CO", "PR", "AR"],
    macros: ["latin"],
  },
];

const MOOD_RULES: { pattern: RegExp; bias: Partial<PlaylistMoodBias> }[] = [
  {
    pattern: /\b(treino|gym|workout|corrida|run|running|cardio|pesado|academia|festa|party|club|rave|hype|energia)\b/i,
    bias: { energy: "high", tempo: "high" },
  },
  {
    pattern: /\b(calma|calm|chill|dormir|sleep|estudo|study|foco|focus|chuv\w*|rain\w*|noite|night|relax|lofi|lo-fi|ambient)\b/i,
    bias: { energy: "low", acousticness: "high", tempo: "low" },
  },
  {
    pattern: /\b(triste|sad|sofrencia|sofrência|melancol\w*|depress\w*|doomer|cry|chorar)\b/i,
    bias: { valence: "low" },
  },
  {
    pattern: /\b(feliz|happy|verao|verão|summer|sol|sun|alegre|good vibes|upbeat)\b/i,
    bias: { valence: "high", energy: "high" },
  },
];

const SORTED_TAXONOMY_KEYS = Object.keys(MICRO_TO_MACRO_TAXONOMY).sort(
  (a, b) => b.length - a.length,
);

function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase();
}

/**
 * Extracts explicit cultural, genre, decade, and mood intents from playlist name + description
 * in PT-BR and EN-US. Works even on empty playlists.
 */
export function parsePlaylistPriors(
  name: string,
  description?: string | null,
): PlaylistSemanticPriors {
  const combined = `${name} ${description ?? ""}`.trim();
  const normalized = normalizeForMatch(combined);

  const scripts = new Set<DetectedScript>();
  const countries = new Set<string>();
  const macros = new Set<MacroGenre>();
  const micros = new Set<string>();
  const decades = new Set<number>();
  const moodBias: PlaylistMoodBias = {};

  // 1. Cultural / geographic / script cues
  for (const rule of CULTURAL_RULES) {
    if (rule.pattern.test(combined) || rule.pattern.test(normalized)) {
      rule.scripts?.forEach((s) => scripts.add(s));
      rule.countries?.forEach((c) => countries.add(c));
      rule.macros?.forEach((m) => macros.add(m));
    }
  }

  // 2. Genres from hierarchical taxonomy
  for (const key of SORTED_TAXONOMY_KEYS) {
    const keyNorm = normalizeForMatch(key);
    const escaped = keyNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "u");
    if (regex.test(normalized)) {
      micros.add(key);
      macros.add(MICRO_TO_MACRO_TAXONOMY[key]);
    }
  }

  // 3. Decade cues (e.g., 80s, anos 90, 2000s, 2010s, clássicos)
  const decadeMatches = normalized.matchAll(/\b(?:anos\s*)?(19[5-9]0|20[0-2]0|[5-9]0)s?\b/g);
  for (const m of decadeMatches) {
    const raw = Number(m[1]);
    if (raw >= 50 && raw <= 90) decades.add(1900 + raw);
    else if (raw >= 1950 && raw <= 2020) decades.add(raw);
  }
  if (/\b(classico\w*|classic\w*|oldies|vintage|retro)\b/i.test(normalized)) {
    decades.add(1970);
    decades.add(1980);
    decades.add(1990);
  }

  // 4. Mood / energy / valence cues
  for (const rule of MOOD_RULES) {
    if (rule.pattern.test(combined) || rule.pattern.test(normalized)) {
      Object.assign(moodBias, rule.bias);
    }
  }

  const tokens = [
    ...new Set(
      normalized
        .split(/[^\p{L}\p{N}]+/u)
        .filter((tok) => tok.length >= 2),
    ),
  ];

  return {
    targetScripts: [...scripts],
    targetCountries: [...countries],
    targetMacroGenres: [...macros],
    targetMicroGenres: [...micros],
    targetDecades: [...decades].sort((a, b) => a - b),
    moodBias,
    tokens,
  };
}
