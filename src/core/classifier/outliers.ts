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
const MIN_ENRICHED_COVERAGE_RATIO = 0.5;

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
 * Zero-false-positive Outlier Detector:
 * 1) Requires >= 6 tracks AND >= 50% enriched coverage in the playlist.
 * 2) Never flags an unenriched track (missing data !== outlier).
 * 3) Requires explicit negative evidence (genre/script conflict OR acoustic divergence + score < 42%).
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

  const scored = enrichedTracks.map((track) => {
    const adjustedProfile: PlaylistProfile = {
      ...profile,
      artistCounts: {
        ...profile.artistCounts,
        [track.artistNorm]: Math.max(0, (profile.artistCounts[track.artistNorm] ?? 1) - 1),
      },
    };
    const rec = scoreTrackAgainstPlaylist(track, adjustedProfile, idf);
    return { track, rec };
  });

  const scores = scored.map((s) => s.rec.score);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const std = Math.sqrt(
    scores.reduce((acc, s) => acc + (s - mean) ** 2, 0) / scores.length,
  );
  const adaptiveThreshold = Math.min(42, Math.max(20, mean - 1.8 * std));

  const otherProfiles = allProfiles.filter((p) => p.playlistId !== profile.playlistId);
  const outliers: PlaylistOutlier[] = [];

  for (const { track, rec } of scored) {
    if (rec.needsEnrichment) continue;

    // A track's own single vote (1 / N) must not self-validate its genre in small playlists
    const loneTrackShare = 1 / Math.max(1, playlistTracks.length) + 0.01;
    const hasExplicitGenreConflict =
      track.macroGenres.length > 0 &&
      Object.keys(profile.macroGenreDistribution).length > 0 &&
      !track.macroGenres.some(
        (m) => (profile.macroGenreDistribution[m] ?? 0) > Math.max(0.08, loneTrackShare),
      );

    const hasSevereCulturalConflict =
      rec.breakdown.cultural <= 0.1 && (rec.breakdown.genreTags <= 0.35 || hasExplicitGenreConflict);

    const hasAcousticConflict =
      rec.breakdown.acoustics !== null && rec.breakdown.acoustics <= 0.32;

    const isOutlier =
      hasSevereCulturalConflict ||
      (rec.score <= adaptiveThreshold && (hasExplicitGenreConflict || hasAcousticConflict));

    if (!isOutlier) continue;

    let bestAlt: PlaylistOutlier["suggestedAlternative"] = null;
    for (const alt of otherProfiles) {
      const altRec = scoreTrackAgainstPlaylist(track, alt, idf);
      if (altRec.score >= 60 && (!bestAlt || altRec.score > bestAlt.score)) {
        bestAlt = {
          playlistId: alt.playlistId,
          playlistName: alt.name,
          score: altRec.score,
        };
      }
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
