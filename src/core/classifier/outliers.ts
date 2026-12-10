import { scoreTrackAgainstPlaylist } from "./engine";
import type {
  ClassifierTrack,
  LocalizedText,
  PlaylistOutlier,
  PlaylistProfile,
} from "./types";

const MIN_PLAYLIST_SIZE_FOR_OUTLIERS = 6;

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
    "pt-BR": "Baixa compatibilidade estatística e acústica com o restante da playlist",
    "en-US": "Low statistical and acoustic fit with the rest of this playlist",
  };
}

/**
 * Detects out-of-place tracks (outliers) inside playlists with >= 6 tracks using
 * adaptive thresholding (`mean - 1.8 * std` or severe cultural/genre divergence),
 * and suggests the strongest alternative playlist when available.
 */
export function detectPlaylistOutliers(
  profile: PlaylistProfile,
  playlistTracks: ClassifierTrack[],
  allProfiles: PlaylistProfile[],
): PlaylistOutlier[] {
  if (playlistTracks.length < MIN_PLAYLIST_SIZE_FOR_OUTLIERS) return [];

  // Score each track removing its own single artist count to avoid self-bias
  const scored = playlistTracks.map((track) => {
    const adjustedProfile: PlaylistProfile = {
      ...profile,
      artistCounts: {
        ...profile.artistCounts,
        [track.artistNorm]: Math.max(0, (profile.artistCounts[track.artistNorm] ?? 1) - 1),
      },
    };
    const rec = scoreTrackAgainstPlaylist(track, adjustedProfile);
    return { track, rec };
  });

  const scores = scored.map((s) => s.rec.score);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const std = Math.sqrt(
    scores.reduce((acc, s) => acc + (s - mean) ** 2, 0) / scores.length,
  );
  const adaptiveThreshold = Math.min(48, Math.max(22, mean - 1.8 * std));

  const otherProfiles = allProfiles.filter((p) => p.playlistId !== profile.playlistId);
  const outliers: PlaylistOutlier[] = [];

  for (const { track, rec } of scored) {
    const severeCulturalMismatch =
      rec.breakdown.cultural <= 0.1 && rec.breakdown.genreTags <= 0.25;
    if (rec.score > adaptiveThreshold && !severeCulturalMismatch) continue;

    let bestAlt: PlaylistOutlier["suggestedAlternative"] = null;
    for (const alt of otherProfiles) {
      const altRec = scoreTrackAgainstPlaylist(track, alt);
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
