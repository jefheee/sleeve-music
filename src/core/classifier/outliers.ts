import {
  computeLibraryIdf,
  scoreTrackAgainstPlaylist,
  trackHasAudioData,
  trackHasGenreData,
} from "./engine";
import type {
  ClassifierTrack,
  LibraryIdfWeights,
  LocalizedText,
  PlaylistOutlier,
  PlaylistProfile,
} from "./types";

const MIN_PLAYLIST_SIZE_FOR_OUTLIERS = 6;
const MIN_ENRICHED_COVERAGE_RATIO = 0.6;
const MAX_OUTLIER_CURRENT_SCORE = 28;
const MIN_ALTERNATIVE_SCORE = 75;
const MIN_ALTERNATIVE_DELTA = 35;

function buildOutlierReason(
  track: ClassifierTrack,
  profile: PlaylistProfile,
): LocalizedText {
  const dominantScript = Object.entries(profile.scriptDistribution).sort(
    (a, b) => (b[1] ?? 0) - (a[1] ?? 0),
  )[0];
  if (
    dominantScript &&
    dominantScript[1] &&
    dominantScript[1] >= 0.65 &&
    track.scriptDetected !== dominantScript[0]
  ) {
    return {
      "pt-BR": `Script ${track.scriptDetected} diverge do padrão ${dominantScript[0]} da playlist`,
      "en-US": `${track.scriptDetected} script diverges from playlist's ${dominantScript[0]} profile`,
    };
  }

  const trackMacro = track.macroGenres[0];
  if (trackMacro && !(trackMacro in profile.macroGenreDistribution)) {
    return {
      "pt-BR": `Gênero "${trackMacro}" fora do perfil dominante da playlist`,
      "en-US": `Genre "${trackMacro}" sits outside the playlist's dominant profile`,
    };
  }

  return {
    "pt-BR": "Divergência acústica e de gênero com o restante da playlist",
    "en-US": "Acoustic and genre divergence from the rest of this playlist",
  };
}

/**
 * Zero-false-positive Outlier Detector (Phase 2.6):
 * - Playlist must have >= 6 tracks AND >= 60% enriched tracks.
 * - Never flags tracks that match the playlist's own name/prior or share an artist (>= 2x) in the playlist.
 * - Requires current score <= 28% AND (clear macro-genre/script conflict OR alternative playlist >= 75% and +35 pts higher).
 */
export function detectPlaylistOutliers(
  profile: PlaylistProfile,
  playlistTracks: ClassifierTrack[],
  allProfiles: PlaylistProfile[],
  precomputedIdf?: LibraryIdfWeights,
): PlaylistOutlier[] {
  if (playlistTracks.length < MIN_PLAYLIST_SIZE_FOR_OUTLIERS) return [];

  const enrichedTracks = playlistTracks.filter(
    (t) => trackHasGenreData(t) || trackHasAudioData(t),
  );
  if (enrichedTracks.length / playlistTracks.length < MIN_ENRICHED_COVERAGE_RATIO) {
    return [];
  }

  const idf = precomputedIdf ?? computeLibraryIdf(allProfiles);
  const otherProfiles = allProfiles.filter((p) => p.playlistId !== profile.playlistId);
  const outliers: PlaylistOutlier[] = [];

  for (const track of enrichedTracks) {
    // Protection 1: Artist appears multiple times in this playlist -> intentional member
    const artistTotalInPlaylist = track.artistNorm
      ? (profile.artistCounts[track.artistNorm] ?? 0)
      : 0;
    if (artistTotalInPlaylist >= 2) continue;

    // Protection 2: Track matches the playlist's own semantic name/prior (e.g., funk-br inside "funk 2k")
    const matchesOwnPriorMacro = track.macroGenres.some((m) =>
      profile.semanticPriors.targetMacroGenres.includes(m),
    );
    const matchesOwnPriorMicro = track.microGenres.some((m) =>
      profile.semanticPriors.targetMicroGenres.includes(m),
    );
    const matchesOwnPriorScript =
      profile.semanticPriors.targetScripts.length > 0 &&
      profile.semanticPriors.targetScripts.includes(track.scriptDetected) &&
      track.scriptDetected !== "latin";

    if (matchesOwnPriorMacro || matchesOwnPriorMicro || matchesOwnPriorScript) {
      continue;
    }

    const adjustedProfile: PlaylistProfile = {
      ...profile,
      artistCounts: {
        ...profile.artistCounts,
        [track.artistNorm]: Math.max(0, artistTotalInPlaylist - 1),
      },
    };
    const rec = scoreTrackAgainstPlaylist(track, adjustedProfile, idf);
    if (rec.needsEnrichment) continue;

    // Must have very low fit (<= 28%) in the current playlist
    if (rec.score > MAX_OUTLIER_CURRENT_SCORE) continue;

    const loneTrackShare = 1 / Math.max(1, playlistTracks.length) + 0.01;
    const hasExplicitGenreConflict =
      track.macroGenres.length > 0 &&
      Object.keys(profile.macroGenreDistribution).length > 0 &&
      !track.macroGenres.some(
        (m) => (profile.macroGenreDistribution[m] ?? 0) > Math.max(0.08, loneTrackShare),
      );

    const hasSevereScriptConflict =
      rec.breakdown.cultural <= 0.1 && hasExplicitGenreConflict;

    let bestAlt: PlaylistOutlier["suggestedAlternative"] = null;
    for (const alt of otherProfiles) {
      const altRec = scoreTrackAgainstPlaylist(track, alt, idf);
      if (
        !altRec.needsEnrichment &&
        altRec.score >= MIN_ALTERNATIVE_SCORE &&
        altRec.score - rec.score >= MIN_ALTERNATIVE_DELTA &&
        (!bestAlt || altRec.score > bestAlt.score)
      ) {
        bestAlt = {
          playlistId: alt.playlistId,
          playlistName: alt.name,
          score: altRec.score,
        };
      }
    }

    if (!hasSevereScriptConflict && !hasExplicitGenreConflict && !bestAlt) {
      continue;
    }

    outliers.push({
      playlistId: profile.playlistId,
      playlistName: profile.name,
      spotifyTrackId: track.spotifyTrackId,
      title: track.title,
      artists: track.artists,
      scriptDetected: track.scriptDetected,
      originCountry: track.originCountry,
      currentScore: rec.score,
      reason: buildOutlierReason(track, profile),
      suggestedAlternative: bestAlt,
    });
  }

  return outliers.sort((a, b) => a.currentScore - b.currentScore);
}
