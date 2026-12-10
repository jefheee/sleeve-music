import { describe, expect, it } from "vitest";
import { detectPlaylistOutliers } from "./outliers";
import { buildPlaylistProfile } from "./profiler";
import type { ClassifierTrack } from "./types";

function slavTrack(id: string, artist: string): ClassifierTrack {
  return {
    spotifyTrackId: id,
    title: `Песня ${id}`,
    artists: artist,
    titleNorm: `песня ${id}`,
    artistNorm: artist.toLowerCase(),
    releaseDate: "2019-01-01",
    recordLabel: "Sacred Bones",
    scriptDetected: "cyrillic",
    originCountry: "RU",
    primaryLanguage: "ru",
    macroGenres: ["post-punk"],
    microGenres: ["russian post-punk", "coldwave"],
    communityTags: [{ tag: "russian post-punk", weight: 0.9 }],
    audioFeatures: { danceability: 0.62, energy: 0.74, valence: 0.4, acousticness: 0.06, instrumentalness: 0.25, speechiness: 0.04, tempo: 140 },
  };
}

describe("Playlist Outlier Detector", () => {
  it("flags an obvious English pop intruder inside a Cyrillic playlist and suggests a Pop playlist", () => {
    const intruder: ClassifierTrack = {
      spotifyTrackId: "intruder-pop",
      title: "Levitating",
      artists: "Dua Lipa",
      titleNorm: "levitating",
      artistNorm: "dua lipa",
      releaseDate: "2020-03-27",
      recordLabel: "Warner",
      scriptDetected: "latin",
      originCountry: "GB",
      primaryLanguage: "en",
      macroGenres: ["pop"],
      microGenres: ["dance pop", "disco"],
      communityTags: [{ tag: "dance pop", weight: 0.95 }],
      audioFeatures: { danceability: 0.85, energy: 0.82, valence: 0.91, acousticness: 0.01, instrumentalness: 0, speechiness: 0.06, tempo: 103 },
    };

    const tracks = [
      slavTrack("s1", "Молчат Дома"),
      slavTrack("s2", "Кино"),
      slavTrack("s3", "Перемотка"),
      slavTrack("s4", "Буерак"),
      slavTrack("s5", "Увула"),
      slavTrack("s6", "Плнв"),
      intruder,
    ];

    const slavProfile = buildPlaylistProfile({ id: "pl-slav", name: "slav" }, tracks);
    const popProfile = buildPlaylistProfile({ id: "pl-pop", name: "Pop Hits" }, [intruder]);

    const outliers = detectPlaylistOutliers(slavProfile, tracks, [slavProfile, popProfile]);
    expect(outliers.some((o) => o.spotifyTrackId === "intruder-pop")).toBe(true);
    const flagged = outliers.find((o) => o.spotifyTrackId === "intruder-pop");
    expect(flagged?.suggestedAlternative?.playlistId).toBe("pl-pop");
  });
});
