import { describe, expect, it } from "vitest";
import {
  computeLibraryIdf,
  scoreTrackAgainstPlaylist,
  scoreTrackForPlaylists,
} from "./engine";
import { detectPlaylistOutliers } from "./outliers";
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

describe("Phase 2.5 Regressions (IDF + Data Coverage Cap + Outlier Guard)", () => {
  const brTrack = (id: string, artist: string, macro: ClassifierTrack["macroGenres"], micro: string[]) =>
    makeTrack({
      spotifyTrackId: id,
      artistNorm: artist,
      scriptDetected: "latin",
      originCountry: "BR",
      primaryLanguage: "pt",
      macroGenres: macro,
      microGenres: micro,
      communityTags: micro.map((m) => ({ tag: m, weight: 0.85 })),
    });

  const profiles = [
    buildPlaylistProfile({ id: "p-piseiro", name: "piseiro" }, [brTrack("p1", "joao gomes", ["sertanejo"], ["piseiro"])]),
    buildPlaylistProfile({ id: "p-forro", name: "forró" }, [brTrack("f1", "calcinha preta", ["sertanejo"], ["forró"])]),
    buildPlaylistProfile({ id: "p-sertanejo", name: "sertanejo" }, [brTrack("s1", "henrique e juliano", ["sertanejo"], ["sertanejo universitário"])]),
    buildPlaylistProfile({ id: "p-boombap", name: "boombap" }, [
      makeTrack({ spotifyTrackId: "b1", artistNorm: "nas", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.95 }] }),
      makeTrack({ spotifyTrackId: "b2", artistNorm: "wu-tang clan", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.95 }] }),
      makeTrack({ spotifyTrackId: "b3", artistNorm: "a tribe called quest", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.9 }] }),
      makeTrack({ spotifyTrackId: "b4", artistNorm: "gang starr", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.9 }] }),
      makeTrack({ spotifyTrackId: "b5", artistNorm: "j dilla", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.9 }] }),
      makeTrack({ spotifyTrackId: "b6", artistNorm: "mobb deep", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"], communityTags: [{ tag: "boom bap", weight: 0.9 }] }),
    ]),
    buildPlaylistProfile({ id: "p-funk", name: "funk" }, [brTrack("fk1", "mc hariel", ["funk-br"], ["funk paulista"])]),
    buildPlaylistProfile({ id: "p-reggae", name: "reggae br" }, [brTrack("rg1", "natiruts", ["latin"], ["reggae"])]),
    buildPlaylistProfile({ id: "p-acustico", name: "acústico" }, [brTrack("ac1", "ana vitoria", ["folk-country"], ["acoustic"])]),
    buildPlaylistProfile({ id: "p-churras", name: "churras" }, [brTrack("ch1", "turma do pagode", ["pagode-samba"], ["pagode"])]),
    buildPlaylistProfile({ id: "p-mpb", name: "mpb" }, [brTrack("mp1", "djavan", ["mpb"], ["mpb"])]),
    buildPlaylistProfile({ id: "p-slav", name: "slav" }, [
      makeTrack({ spotifyTrackId: "sl1", artistNorm: "molchat doma", scriptDetected: "cyrillic", originCountry: "BY" }),
      makeTrack({ spotifyTrackId: "sl2", artistNorm: "kino", scriptDetected: "cyrillic", originCountry: "RU" }),
    ]),
  ];

  const idf = computeLibraryIdf(profiles);

  it("caps unenriched Brazilian track (L7NNON) at <= 49% with needsEnrichment=true instead of 87% piseiro", () => {
    const unenrichedL7 = makeTrack({
      spotifyTrackId: "l7-jupiter",
      title: "Júpiter",
      artists: "L7NNON",
      titleNorm: "jupiter",
      artistNorm: "l7nnon",
      scriptDetected: "latin",
      originCountry: "BR",
      primaryLanguage: null,
      macroGenres: [],
      microGenres: [],
      communityTags: [],
      audioFeatures: null,
    });

    const recs = scoreTrackForPlaylists(unenrichedL7, profiles, idf);
    const piseiroRec = recs.find((r) => r.playlistId === "p-piseiro")!;
    expect(piseiroRec.needsEnrichment).toBe(true);
    expect(piseiroRec.score).toBeLessThanOrEqual(49);
    expect(piseiroRec.confidence).toBe("low");
  });

  it("keeps high IDF weight for Cyrillic in 'slav' (1 of 10 playlists) while suppressing common LAT/BR", () => {
    expect(idf.scriptIdf.cyrillic!).toBeGreaterThan(idf.scriptIdf.latin! * 3);

    const slavCandidate = makeTrack({
      spotifyTrackId: "slav-new",
      artistNorm: "peremotka",
      scriptDetected: "cyrillic",
      originCountry: "RU",
    });
    const recs = scoreTrackForPlaylists(slavCandidate, profiles, idf);
    expect(recs[0].playlistId).toBe("p-slav");
    expect(recs[0].score).toBeGreaterThanOrEqual(85);
  });

  it("never flags unenriched MF DOOM as an outlier inside 'boombap', and scores high once enriched", () => {
    const boombapProfile = profiles.find((p) => p.playlistId === "p-boombap")!;
    const unenrichedMfDoom = makeTrack({
      spotifyTrackId: "mf-doom-raw",
      title: "Rapp Snitch Knishes",
      artists: "MF DOOM",
      titleNorm: "rapp snitch knishes",
      artistNorm: "mf doom",
      scriptDetected: "latin",
      originCountry: "US",
      macroGenres: [],
      microGenres: [],
      communityTags: [],
      audioFeatures: null,
    });

    const boombapTracks = [
      makeTrack({ spotifyTrackId: "b1", artistNorm: "nas", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      makeTrack({ spotifyTrackId: "b2", artistNorm: "wu-tang clan", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      makeTrack({ spotifyTrackId: "b3", artistNorm: "a tribe called quest", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      makeTrack({ spotifyTrackId: "b4", artistNorm: "gang starr", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      makeTrack({ spotifyTrackId: "b5", artistNorm: "j dilla", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      makeTrack({ spotifyTrackId: "b6", artistNorm: "mobb deep", scriptDetected: "latin", originCountry: "US", macroGenres: ["hip-hop"], microGenres: ["boom bap"] }),
      unenrichedMfDoom,
    ];

    const outliers = detectPlaylistOutliers(boombapProfile, boombapTracks, profiles, idf);
    expect(outliers.some((o) => o.spotifyTrackId === "mf-doom-raw")).toBe(false);

    const enrichedMfDoom: ClassifierTrack = {
      ...unenrichedMfDoom,
      macroGenres: ["hip-hop"],
      microGenres: ["boom bap"],
      communityTags: [{ tag: "boom bap", weight: 0.95 }],
    };
    const rec = scoreTrackAgainstPlaylist(enrichedMfDoom, boombapProfile, idf);
    expect(rec.score).toBeGreaterThanOrEqual(75);
    expect(rec.needsEnrichment).toBe(false);
  });

  it("strictly sorts recommendations descending by rounded integer score ([0] >= [1] >= [2])", () => {
    const candidate = makeTrack({
      spotifyTrackId: "sort-check",
      title: "Sede de Vencer",
      artists: "MC Hariel",
      titleNorm: "sede de vencer",
      artistNorm: "mc hariel",
      scriptDetected: "latin",
      originCountry: "BR",
      primaryLanguage: "pt",
      macroGenres: ["funk-br"],
      microGenres: ["funk paulista"],
      communityTags: [{ tag: "funk paulista", weight: 0.9 }],
    });

    const recs = scoreTrackForPlaylists(candidate, profiles, idf);
    expect(recs.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < recs.length; i += 1) {
      expect(recs[i - 1].score).toBeGreaterThanOrEqual(recs[i].score);
    }
    expect(recs[0].playlistId).toBe("p-funk");
  });
});
