import type { DetectedScript } from "@/lib/supabase/database.types";
import {
  ACOUSTIC_DIMENSIONS,
  extractAcousticVector,
  extractDecade,
} from "./profiler";
import type {
  ClassifierTrack,
  LibraryIdfWeights,
  LocalizedText,
  PlaylistProfile,
  RecommendationConfidence,
  SignalBreakdown,
  TrackRecommendation,
} from "./types";

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

interface SignalDetail {
  score: number; // 0..1
  weight: number;
  reasonPt?: string;
  reasonEn?: string;
}

/**
 * Computes normalized IDF (0..1) for every script and country across all monitored playlists:
 *   idf = log((N + 1) / (df + 1)) / log(N + 1)
 * Common traits (e.g. LAT in 60/61 playlists, BR in 25/61) drop near zero weight;
 * rare traits (e.g. CYR in 1/61 playlists) retain high discriminative weight.
 */
export function computeLibraryIdf(profiles: PlaylistProfile[]): LibraryIdfWeights {
  const N = profiles.length;
  if (N <= 1) {
    return { scriptIdf: {}, countryIdf: {}, totalPlaylists: N };
  }

  const scriptDf = new Map<DetectedScript, number>();
  const countryDf = new Map<string, number>();

  for (const p of profiles) {
    const scriptsInPlaylist = new Set<DetectedScript>();
    for (const [s, share] of Object.entries(p.scriptDistribution) as [DetectedScript, number | undefined][]) {
      if ((share ?? 0) >= 0.25) scriptsInPlaylist.add(s);
    }
    for (const s of p.semanticPriors.targetScripts) scriptsInPlaylist.add(s);
    for (const s of scriptsInPlaylist) {
      scriptDf.set(s, (scriptDf.get(s) ?? 0) + 1);
    }

    const countriesInPlaylist = new Set<string>();
    for (const [c, share] of Object.entries(p.countryDistribution)) {
      if (share >= 0.2) countriesInPlaylist.add(c.toUpperCase());
    }
    for (const c of p.semanticPriors.targetCountries) countriesInPlaylist.add(c.toUpperCase());
    for (const c of countriesInPlaylist) {
      countryDf.set(c, (countryDf.get(c) ?? 0) + 1);
    }
  }

  const maxLog = Math.log(N + 1);
  const scriptIdf: Partial<Record<DetectedScript, number>> = {};
  for (const [s, df] of scriptDf.entries()) {
    scriptIdf[s] = Number(clamp01(Math.log((N + 1) / (df + 1)) / maxLog).toFixed(4));
  }

  const countryIdf: Record<string, number> = {};
  for (const [c, df] of countryDf.entries()) {
    countryIdf[c] = Number(clamp01(Math.log((N + 1) / (df + 1)) / maxLog).toFixed(4));
  }

  return { scriptIdf, countryIdf, totalPlaylists: N };
}

export function trackHasGenreData(track: ClassifierTrack): boolean {
  return (
    track.macroGenres.length > 0 ||
    track.microGenres.length > 0 ||
    track.communityTags.length > 0
  );
}

export function trackHasAudioData(track: ClassifierTrack): boolean {
  return Boolean(track.audioFeatures && Object.keys(track.audioFeatures).length >= 3);
}

/** Signal 1: Script, Language & Origin Country weighted by library-wide IDF. */
function computeCulturalSignal(
  track: ClassifierTrack,
  profile: PlaylistProfile,
  idf?: LibraryIdfWeights,
): SignalDetail {
  const { scriptDistribution, countryDistribution, semanticPriors } = profile;

  const dominantScriptEntry = Object.entries(scriptDistribution).sort(
    (a, b) => (b[1] ?? 0) - (a[1] ?? 0),
  )[0];
  const dominantScript = dominantScriptEntry?.[0] as DetectedScript | undefined;
  const dominantScriptRatio = dominantScriptEntry?.[1] ?? 0;

  const isNonLatinPlaylist =
    (dominantScript && dominantScript !== "latin" && dominantScriptRatio >= 0.45) ||
    semanticPriors.targetScripts.some((s) => s !== "latin");

  const trackCountry = track.originCountry?.toUpperCase() ?? null;
  const scriptShare = scriptDistribution[track.scriptDetected] ?? 0;
  const countryShare = trackCountry ? (countryDistribution[trackCountry] ?? 0) : 0;
  const matchesPriorScript = semanticPriors.targetScripts.includes(track.scriptDetected);
  const matchesPriorCountry = Boolean(
    trackCountry && semanticPriors.targetCountries.includes(trackCountry),
  );

  // IDF scaling: when IDF is available, common scripts (LAT) & common countries (BR) lose standalone weight
  const scriptIdfFactor =
    idf && idf.totalPlaylists > 1
      ? (idf.scriptIdf[track.scriptDetected] ?? 0.5)
      : track.scriptDetected === "latin"
        ? 0.15
        : 0.9;
  const countryIdfFactor =
    trackCountry && idf && idf.totalPlaylists > 1
      ? (idf.countryIdf[trackCountry] ?? 0.5)
      : 0.45;

  if (isNonLatinPlaylist) {
    if (matchesPriorScript || (scriptShare >= 0.35 && track.scriptDetected !== "latin")) {
      const countryBoost = matchesPriorCountry || countryShare >= 0.15 ? 0.15 : 0;
      const weight = Number((0.2 + 0.18 * Math.max(0.5, scriptIdfFactor)).toFixed(3));
      const countryTagPt = trackCountry ? ` · Origem ${trackCountry}` : "";
      const countryTagEn = trackCountry ? ` · Origin ${trackCountry}` : "";
      return {
        score: clamp01(0.85 + countryBoost),
        weight,
        reasonPt: `Script ${track.scriptDetected}${countryTagPt}`,
        reasonEn: `${track.scriptDetected} script${countryTagEn}`,
      };
    }

    if (matchesPriorCountry || countryShare >= 0.25) {
      return {
        score: 0.78,
        weight: Number((0.18 + 0.14 * countryIdfFactor).toFixed(3)),
        reasonPt: `Origem ${trackCountry}`,
        reasonEn: `Origin ${trackCountry}`,
      };
    }

    // Cultural mismatch against a strongly cultural non-latin playlist
    return {
      score: 0.04,
      weight: 0.36,
    };
  }

  // Country match on Latin playlists: scale weight strictly by country IDF!
  // If BR appears in 25 of 61 playlists, countryIdfFactor is small -> never dominates genre!
  if (matchesPriorCountry || countryShare >= 0.55) {
    const scaledWeight = Number((0.04 + 0.18 * countryIdfFactor).toFixed(3));
    return {
      score: 0.78,
      weight: scaledWeight,
      reasonPt: countryIdfFactor >= 0.45 ? `Origem ${trackCountry}` : undefined,
      reasonEn: countryIdfFactor >= 0.45 ? `Origin ${trackCountry}` : undefined,
    };
  }

  // Neutral Latin playlist: tiny weight
  return {
    score: 0.5,
    weight: Number((0.02 + 0.06 * scriptIdfFactor).toFixed(3)),
  };
}

/** Signal 2: Hierarchical Macro + Micro Genres + Weighted Community Tags. */
function computeGenreSignal(
  track: ClassifierTrack,
  profile: PlaylistProfile,
): SignalDetail {
  const { macroGenreDistribution, microGenreDistribution, tagWeights, semanticPriors } = profile;

  let bestMicro: { name: string; score: number } | null = null;
  let microSum = 0;
  for (const micro of track.microGenres) {
    const dist = microGenreDistribution[micro] ?? 0;
    const inPrior = semanticPriors.targetMicroGenres.includes(micro) ? 0.65 : 0;
    const contribution = Math.max(dist * 2.2, inPrior);
    if (contribution > 0) {
      microSum += contribution;
      if (!bestMicro || contribution > bestMicro.score) {
        bestMicro = { name: micro, score: contribution };
      }
    }
  }

  let bestMacro: { name: string; score: number } | null = null;
  let macroSum = 0;
  for (const macro of track.macroGenres) {
    const dist = macroGenreDistribution[macro] ?? 0;
    const inPrior = semanticPriors.targetMacroGenres.includes(macro) ? 0.6 : 0;
    const contribution = Math.max(dist * 1.4, inPrior);
    if (contribution > 0) {
      macroSum += contribution;
      if (!bestMacro || contribution > bestMacro.score) {
        bestMacro = { name: macro, score: contribution };
      }
    }
  }

  let tagIntersection = 0;
  let tagUnion = 0;
  let bestTag: string | null = null;
  const trackTagMap = new Map(track.communityTags.map((t) => [t.tag, t.weight]));
  const allTagKeys = new Set([...trackTagMap.keys(), ...Object.keys(tagWeights).slice(0, 30)]);

  for (const key of allTagKeys) {
    const a = trackTagMap.get(key) ?? 0;
    const b = Math.min(1, (tagWeights[key] ?? 0) / Math.max(1, profile.trackCount * 0.4));
    tagIntersection += Math.min(a, b);
    tagUnion += Math.max(a, b);
    if (a > 0 && b > 0 && !bestTag) bestTag = key;
  }

  const hasTrackGenres = trackHasGenreData(track);
  if (!hasTrackGenres) {
    return { score: 0.35, weight: 0.16 };
  }

  const microScore = clamp01(microSum);
  const macroScore = clamp01(macroSum);
  const tagScore = tagUnion > 0 ? clamp01(tagIntersection / tagUnion) : 0;
  const combined = clamp01(microScore * 0.55 + macroScore * 0.32 + tagScore * 0.25);

  const reasonPt = bestMicro
    ? `Micro-gênero ${bestMicro.name}`
    : bestMacro
      ? `Macro ${bestMacro.name}`
      : bestTag
        ? `Tag: ${bestTag}`
        : undefined;
  const reasonEn = bestMicro
    ? `Micro-genre ${bestMicro.name}`
    : bestMacro
      ? `Macro ${bestMacro.name}`
      : bestTag
        ? `Tag: ${bestTag}`
        : undefined;

  return {
    score: combined,
    weight: 0.36,
    reasonPt,
    reasonEn,
  };
}

/**
 * Signal 3: Playlist Name & Description Semantic Priors.
 * Guard: if the playlist specifies a genre (e.g. `piseiro`, `boombap`, `funk`),
 * NEVER award a semantic bonus solely because country matches (`BR`) without genre evidence.
 */
function computeSemanticSignal(
  track: ClassifierTrack,
  profile: PlaylistProfile,
): SignalDetail {
  const priors = profile.semanticPriors;
  const hasExplicitGenrePrior =
    priors.targetMacroGenres.length > 0 || priors.targetMicroGenres.length > 0;
  const hasTrackGenres = trackHasGenreData(track);

  const checks: number[] = [];

  if (priors.targetScripts.length > 0) {
    checks.push(priors.targetScripts.includes(track.scriptDetected) ? 1 : 0);
  }

  let genrePriorMatched = false;
  if (priors.targetMacroGenres.length > 0) {
    if (hasTrackGenres) {
      const hit = track.macroGenres.some((m) => priors.targetMacroGenres.includes(m));
      if (hit) genrePriorMatched = true;
      checks.push(hit ? 1 : 0.08);
    } else {
      // Unknown genre against a genre-specific playlist: neutral-low, never a bonus
      checks.push(0.25);
    }
  }

  if (priors.targetMicroGenres.length > 0 && hasTrackGenres) {
    const hit = track.microGenres.some((m) => priors.targetMicroGenres.includes(m));
    if (hit) genrePriorMatched = true;
    checks.push(hit ? 1 : 0.12);
  }

  // Only credit country prior if the playlist is NOT genre-gated OR if genre also matched
  if (
    priors.targetCountries.length > 0 &&
    track.originCountry &&
    (!hasExplicitGenrePrior || genrePriorMatched)
  ) {
    checks.push(priors.targetCountries.includes(track.originCountry.toUpperCase()) ? 1 : 0.1);
  }

  if (priors.targetDecades.length > 0) {
    const dec = extractDecade(track.releaseDate);
    if (dec) {
      checks.push(priors.targetDecades.includes(Number(dec)) ? 1 : 0.15);
    }
  }

  const af = track.audioFeatures;
  if (af) {
    if (priors.moodBias.energy === "high" && typeof af.energy === "number") {
      checks.push(clamp01(af.energy));
    } else if (priors.moodBias.energy === "low" && typeof af.energy === "number") {
      checks.push(clamp01(1 - af.energy));
    }
    if (priors.moodBias.valence === "low" && typeof af.valence === "number") {
      checks.push(clamp01(1 - af.valence));
    } else if (priors.moodBias.valence === "high" && typeof af.valence === "number") {
      checks.push(clamp01(af.valence));
    }
    if (priors.moodBias.acousticness === "high" && typeof af.acousticness === "number") {
      checks.push(clamp01(af.acousticness * 0.7 + (af.instrumentalness ?? 0) * 0.3));
    }
  }

  if (checks.length === 0) {
    return { score: 0.48, weight: profile.trackCount === 0 ? 0.2 : 0.06 };
  }

  const avg = checks.reduce((a, b) => a + b, 0) / checks.length;
  const weight = profile.trackCount === 0 ? 0.5 : 0.22;
  return {
    score: clamp01(avg),
    weight,
    reasonPt: avg >= 0.72 ? `Intenção "${profile.name}"` : undefined,
    reasonEn: avg >= 0.72 ? `"${profile.name}" intent` : undefined,
  };
}

/** Signal 4: Library Co-occurrence (Same Artist, Record Label, Decade). */
function computeCooccurrenceSignal(
  track: ClassifierTrack,
  profile: PlaylistProfile,
): SignalDetail & { artistHits: number } {
  if (profile.trackCount === 0) return { score: 0.4, weight: 0.05, artistHits: 0 };

  const artistHits = track.artistNorm ? (profile.artistCounts[track.artistNorm] ?? 0) : 0;
  const labelKey = track.recordLabel?.trim().toLowerCase() ?? "";
  const labelHits = labelKey ? (profile.labelCounts[labelKey] ?? 0) : 0;
  const dec = extractDecade(track.releaseDate);
  const decadeShare = dec
    ? (profile.decadeCounts[dec] ?? 0) / Math.max(1, profile.trackCount)
    : 0;

  if (artistHits > 0) {
    const score = clamp01(0.86 + Math.min(0.14, artistHits * 0.04));
    return {
      score,
      weight: 0.28,
      artistHits,
      reasonPt: `Mesmo artista (${artistHits}x)`,
      reasonEn: `Same artist (${artistHits}x)`,
    };
  }

  if (labelHits >= 2) {
    return {
      score: 0.76,
      weight: 0.14,
      artistHits: 0,
      reasonPt: "Mesma gravadora",
      reasonEn: "Same record label",
    };
  }

  return {
    score: clamp01(0.32 + decadeShare * 0.38),
    weight: 0.07,
    artistHits: 0,
  };
}

/** Signal 5: Variance-Weighted Acoustic Similarity. */
export function computeVarianceWeightedAcoustics(
  track: ClassifierTrack,
  profile: PlaylistProfile,
): { score: number | null; weight: number; reasonPt?: string; reasonEn?: string } {
  const vec = extractAcousticVector(track.audioFeatures);
  if (!vec) return { score: null, weight: 0 };

  let weightedSimSum = 0;
  let weightSum = 0;

  for (const dim of ACOUSTIC_DIMENSIONS) {
    const trackVal = vec[dim];
    const centerVal = profile.centroid[dim];
    if (typeof trackVal !== "number" || typeof centerVal !== "number") continue;

    const std = Math.max(0.06, profile.variance[dim] ?? 0.2);
    const dimWeight = 1 / (std + 0.08);
    const diff = Math.abs(trackVal - centerVal);
    const sim = Math.exp(-Math.pow(diff / Math.max(0.18, std * 1.6), 2));

    weightedSimSum += sim * dimWeight;
    weightSum += dimWeight;
  }

  if (weightSum === 0) return { score: null, weight: 0 };

  const score = clamp01(weightedSimSum / weightSum);
  return {
    score,
    weight: 0.22,
    reasonPt: score >= 0.74 ? "Perfil acústico compatível" : undefined,
    reasonEn: score >= 0.74 ? "Acoustic profile match" : undefined,
  };
}

export function classifyConfidence(score: number): RecommendationConfidence {
  if (score >= 85) return "high";
  if (score >= 50) return "doubt";
  return "low";
}

/**
 * Scores a single track against a single playlist profile using the 5-signal adaptive engine,
 * incorporating library-wide IDF and data-coverage confidence caps.
 */
export function scoreTrackAgainstPlaylist(
  track: ClassifierTrack,
  profile: PlaylistProfile,
  idf?: LibraryIdfWeights,
): TrackRecommendation {
  const hasGenre = trackHasGenreData(track);
  const hasAudio = trackHasAudioData(track);

  const cultural = computeCulturalSignal(track, profile, idf);
  const genre = computeGenreSignal(track, profile);
  const semantics = computeSemanticSignal(track, profile);
  const cooccurrence = computeCooccurrenceSignal(track, profile);
  const acoustics = computeVarianceWeightedAcoustics(track, profile);

  const activeSignals: { detail: SignalDetail; contribution: number }[] = [
    { detail: cultural, contribution: cultural.score * cultural.weight },
    { detail: genre, contribution: genre.score * genre.weight },
    { detail: semantics, contribution: semantics.score * semantics.weight },
    { detail: cooccurrence, contribution: cooccurrence.score * cooccurrence.weight },
  ];

  let totalWeight =
    cultural.weight + genre.weight + semantics.weight + cooccurrence.weight;
  let weightedScore =
    cultural.score * cultural.weight +
    genre.score * genre.weight +
    semantics.score * semantics.weight +
    cooccurrence.score * cooccurrence.weight;

  if (acoustics.score !== null) {
    totalWeight += acoustics.weight;
    weightedScore += acoustics.score * acoustics.weight;
    activeSignals.push({
      detail: {
        score: acoustics.score,
        weight: acoustics.weight,
        reasonPt: acoustics.reasonPt,
        reasonEn: acoustics.reasonEn,
      },
      contribution: acoustics.score * acoustics.weight,
    });
  }

  const rawRatio = totalWeight > 0 ? weightedScore / totalWeight : 0;
  const consensusBonus =
    cultural.score >= 0.8 && (genre.score >= 0.5 || semantics.score >= 0.75)
      ? 0.08
      : cooccurrence.score >= 0.85 && (genre.score >= 0.45 || !hasGenre)
        ? 0.07
        : 0;

  let finalScore = Math.round(clamp01(rawRatio + consensusBonus) * 100);
  let needsEnrichment = false;

  // Data coverage cap: unenriched tracks (no genre AND no audio features)
  if (!hasGenre && !hasAudio) {
    if (cooccurrence.artistHits >= 2) {
      finalScore = Math.min(finalScore, 88);
    } else {
      finalScore = Math.min(finalScore, 49);
      needsEnrichment = true;
    }
  }

  const topReasons = activeSignals
    .filter((s) => s.detail.reasonPt && s.detail.score >= 0.55)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 3);

  const explanation: LocalizedText = needsEnrichment
    ? {
        "pt-BR": "Aguardando análise de gênero e acústica...",
        "en-US": "Waiting for genre and acoustic analysis...",
      }
    : topReasons.length > 0
      ? {
          "pt-BR": topReasons.map((r) => r.detail.reasonPt).join(" · "),
          "en-US": topReasons.map((r) => r.detail.reasonEn).join(" · "),
        }
      : {
          "pt-BR": "Afinidade baixa com os sinais desta playlist",
          "en-US": "Low affinity with this playlist's signals",
        };

  const breakdown: SignalBreakdown = {
    cultural: Number(cultural.score.toFixed(3)),
    genreTags: Number(genre.score.toFixed(3)),
    semantics: Number(semantics.score.toFixed(3)),
    cooccurrence: Number(cooccurrence.score.toFixed(3)),
    acoustics: acoustics.score !== null ? Number(acoustics.score.toFixed(3)) : null,
  };

  return {
    playlistId: profile.playlistId,
    playlistName: profile.name,
    score: finalScore,
    confidence: classifyConfidence(finalScore),
    needsEnrichment,
    breakdown,
    explanation,
  };
}

/**
 * Scores a track against all monitored playlist profiles using library-wide IDF,
 * sorted strictly by rounded integer `score` descending with deterministic tie-breakers.
 */
export function scoreTrackForPlaylists(
  track: ClassifierTrack,
  profiles: PlaylistProfile[],
  precomputedIdf?: LibraryIdfWeights,
): TrackRecommendation[] {
  const idf = precomputedIdf ?? computeLibraryIdf(profiles);
  const profileById = new Map(profiles.map((p) => [p.playlistId, p]));

  return profiles
    .map((profile) => scoreTrackAgainstPlaylist(track, profile, idf))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const hitsA = track.artistNorm ? (profileById.get(a.playlistId)?.artistCounts[track.artistNorm] ?? 0) : 0;
      const hitsB = track.artistNorm ? (profileById.get(b.playlistId)?.artistCounts[track.artistNorm] ?? 0) : 0;
      if (hitsB !== hitsA) return hitsB - hitsA;
      return a.playlistName.localeCompare(b.playlistName);
    });
}
