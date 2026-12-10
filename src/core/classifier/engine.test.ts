import { describe, expect, it } from "vitest";
import { scoreTrackAgainstPlaylist } from "./engine";
import { buildPlaylistProfile } from "./profiler";
import type { ClassifierTrack } from "./types";

function makeTrack(overrides: Partial<ClassifierTrack>): ClassifierTrack {
  return {
    spotifyTrackId: "t-default",
    title: "Track",
    artists: "Artist",
    titleNorm: "track",
    artistNorm: "artist",
    releaseDate: "2019-01-01",
    recordLabel: "Sacred Bones",
    scriptDetected: "cyrillic",
    originCountry: "RU",
    primaryLanguage: "ru",
    macroGenres: ["post-punk"],
    microGenres: ["russian post-punk", "coldwave"],
    communityTags: [
      { tag: "russian post-punk", weight: 0.95 },
      { tag: "coldwave", weight: 0.8 },
    ],
    audioFeatures: {
      danceability: 0.62,
      energy: 0.72,
      valence: 0.45,
      acousticness: 0.08,
      instrumentalness: 0.25,
      speechiness: 0.05,
      tempo: 130,
    },
    ...overrides,
  };
}

describe("5-Signal Adaptive Classifier Engine (slav.csv scenario)", () => {
  const slavTracks: ClassifierTrack[] = [
    makeTrack({ spotifyTrackId: "s1", artistNorm: "molchat doma", originCountry: "BY", audioFeatures: { danceability: 0.65, energy: 0.75, valence: 0.48, acousticness: 0.05, instrumentalness: 0.3, speechiness: 0.04, tempo: 75 } }),
    makeTrack({ spotifyTrackId: "s2", artistNorm: "kino", originCountry: "RU", audioFeatures: { danceability: 0.61, energy: 0.7, valence: 0.42, acousticness: 0.09, instrumentalness: 0.2, speechiness: 0.05, tempo: 112 } }),
    makeTrack({ spotifyTrackId: "s3", artistNorm: "peremotka", originCountry: "RU", audioFeatures: { danceability: 0.64, energy: 0.74, valence: 0.46, acousticness: 0.07, instrumentalness: 0.22, speechiness: 0.04, tempo: 148 } }),
    makeTrack({ spotifyTrackId: "s4", artistNorm: "buerak", originCountry: "RU", audioFeatures: { danceability: 0.6, energy: 0.76, valence: 0.44, acousticness: 0.06, instrumentalness: 0.18, speechiness: 0.06, tempo: 199 } }),
  ];

  const slavProfile = buildPlaylistProfile({ id: "pl-slav", name: "slav" }, slavTracks);

  it("assigns high variance to tempo when playlist BPM spans 75 to 199", () => {
    expect(slavProfile.variance.tempo).toBeGreaterThan(0.2);
    expect(slavProfile.variance.energy).toBeLessThan(0.05);
  });

  it("scores a new Russian 165 BPM post-punk track with High Confidence (>= 85%)", () => {
    const newRussianTrack = makeTrack({
      spotifyTrackId: "new-ru",
      title: "Тоска",
      artistNorm: "chernikovskaya hata",
      originCountry: "RU",
      audioFeatures: {
        danceability: 0.63,
        energy: 0.73,
        valence: 0.44,
        acousticness: 0.07,
        instrumentalness: 0.24,
        speechiness: 0.05,
        tempo: 165,
      },
    });

    const rec = scoreTrackAgainstPlaylist(newRussianTrack, slavProfile);
    expect(rec.score).toBeGreaterThanOrEqual(85);
    expect(rec.confidence).toBe("high");
    expect(rec.explanation["pt-BR"].length).toBeGreaterThan(5);
  });

  it("gives a low score (< 50%) to a US English pop track against 'slav'", () => {
    const usPopTrack = makeTrack({
      spotifyTrackId: "us-pop",
      title: "Cruel Summer",
      artists: "Taylor Swift",
      titleNorm: "cruel summer",
      artistNorm: "taylor swift",
      recordLabel: "Republic Records",
      scriptDetected: "latin",
      originCountry: "US",
      primaryLanguage: "en",
      macroGenres: ["pop"],
      microGenres: ["dance pop"],
      communityTags: [{ tag: "pop", weight: 1 }],
      audioFeatures: {
        danceability: 0.55,
        energy: 0.7,
        valence: 0.56,
        acousticness: 0.12,
        instrumentalness: 0,
        speechiness: 0.15,
        tempo: 170,
      },
    });

    const rec = scoreTrackAgainstPlaylist(usPopTrack, slavProfile);
    expect(rec.score).toBeLessThan(50);
    expect(rec.confidence).toBe("low");
  });

  it("redistributes weights cleanly without NaN when audioFeatures is null", () => {
    const noAudioRussian = makeTrack({
      spotifyTrackId: "no-audio",
      artistNorm: "molchat doma",
      audioFeatures: null,
    });

    const rec = scoreTrackAgainstPlaylist(noAudioRussian, slavProfile);
    expect(Number.isNaN(rec.score)).toBe(false);
    expect(rec.breakdown.acoustics).toBeNull();
    expect(rec.score).toBeGreaterThanOrEqual(85);
  });
});
