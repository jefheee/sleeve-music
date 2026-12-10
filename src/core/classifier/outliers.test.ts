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

  it("never flags MC Marcinho - Rap do Solitário inside 'funk 2k' as an outlier for 'reggae br'", () => {
    const funkTrack = (id: string, title: string, artist: string): ClassifierTrack => ({
      spotifyTrackId: id,
      title,
      artists: artist,
      titleNorm: title.toLowerCase(),
      artistNorm: artist.toLowerCase(),
      releaseDate: "2002-01-01",
      recordLabel: "Furacão 2000",
      scriptDetected: "latin",
      originCountry: "BR",
      primaryLanguage: "pt",
      macroGenres: ["funk-br"],
      microGenres: ["funk melody", "funk 2000"],
      communityTags: [{ tag: "funk melody", weight: 0.9 }],
      audioFeatures: {
        danceability: 0.78,
        energy: 0.74,
        valence: 0.7,
        acousticness: 0.14,
        instrumentalness: 0.01,
        speechiness: 0.12,
        tempo: 130,
      },
    });

    const mcMarcinho: ClassifierTrack = {
      ...funkTrack("mc-marcinho-rap", "Rap do Solitário", "MC Marcinho"),
      audioFeatures: {
        danceability: 0.72,
        energy: 0.56,
        valence: 0.55,
        acousticness: 0.25,
        instrumentalness: 0,
        speechiness: 0.09,
        tempo: 96,
      },
    };

    const funk2kTracks = [
      funkTrack("f1", "Glamurosa", "MC Marcinho"),
      funkTrack("f2", "Nosso Sonho", "Claudinho & Buchecha"),
      funkTrack("f3", "Só Love", "Claudinho & Buchecha"),
      funkTrack("f4", "Cerol na Mão", "Bonde do Tigrão"),
      funkTrack("f5", "Tapinha", "Furacão 2000"),
      funkTrack("f6", "Bonde das Maravilhas", "MC Sapão"),
      mcMarcinho,
    ];

    const reggaeTracks: ClassifierTrack[] = [
      {
        spotifyTrackId: "r1",
        title: "Presente de um Beija-Flor",
        artists: "Natiruts",
        titleNorm: "presente de um beija-flor",
        artistNorm: "natiruts",
        releaseDate: "1997-01-01",
        recordLabel: "EMI",
        scriptDetected: "latin",
        originCountry: "BR",
        primaryLanguage: "pt",
        macroGenres: ["latin"],
        microGenres: ["reggae", "reggae br"],
        communityTags: [{ tag: "reggae", weight: 0.95 }],
        audioFeatures: {
          danceability: 0.74,
          energy: 0.54,
          valence: 0.62,
          acousticness: 0.28,
          instrumentalness: 0.02,
          speechiness: 0.06,
          tempo: 92,
        },
      },
    ];

    const funk2kProfile = buildPlaylistProfile({ id: "pl-funk-2k", name: "funk 2k" }, funk2kTracks);
    const reggaeProfile = buildPlaylistProfile({ id: "pl-reggae-br", name: "reggae br" }, reggaeTracks);

    const outliers = detectPlaylistOutliers(funk2kProfile, funk2kTracks, [funk2kProfile, reggaeProfile]);
    expect(outliers.some((o) => o.spotifyTrackId === "mc-marcinho-rap")).toBe(false);
  });
});
