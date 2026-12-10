import { describe, expect, it } from "vitest";
import { clusterUnmatchedOrphans } from "./clusterer";
import type { ClassifierTrack } from "./types";

function makeOrphan(
  id: string,
  script: "latin" | "cyrillic",
  macro: "electronic" | "post-punk" | "jazz",
  micro: string,
  tempo: number,
): ClassifierTrack {
  return {
    spotifyTrackId: id,
    title: `Track ${id}`,
    artists: `Artist ${id}`,
    titleNorm: `track ${id}`,
    artistNorm: `artist ${id}`,
    releaseDate: "2022-01-01",
    recordLabel: null,
    scriptDetected: script,
    originCountry: script === "cyrillic" ? "RU" : "DE",
    primaryLanguage: null,
    macroGenres: [macro],
    microGenres: [micro],
    communityTags: [{ tag: micro, weight: 0.8 }],
    audioFeatures: {
      danceability: 0.65,
      energy: 0.72,
      valence: 0.45,
      acousticness: 0.08,
      instrumentalness: 0.4,
      speechiness: 0.04,
      tempo,
    },
  };
}

describe("Unmatched Orphan Clusterer", () => {
  it("forms cohesive clusters of >= 4 tracks and ignores isolated singles", () => {
    const pool: ClassifierTrack[] = [
      makeOrphan("e1", "latin", "electronic", "ambient techno", 122),
      makeOrphan("e2", "latin", "electronic", "ambient techno", 124),
      makeOrphan("e3", "latin", "electronic", "ambient techno", 120),
      makeOrphan("e4", "latin", "electronic", "ambient techno", 125),
      makeOrphan("p1", "cyrillic", "post-punk", "russian post-punk", 144),
      makeOrphan("p2", "cyrillic", "post-punk", "russian post-punk", 148),
      makeOrphan("p3", "cyrillic", "post-punk", "russian post-punk", 142),
      makeOrphan("p4", "cyrillic", "post-punk", "russian post-punk", 146),
      makeOrphan("j1", "latin", "jazz", "bebop", 95),
    ];

    const clusters = clusterUnmatchedOrphans(pool, 4);
    expect(clusters).toHaveLength(2);
    expect(clusters.map((c) => c.dominantMacroGenre).sort()).toEqual([
      "electronic",
      "post-punk",
    ]);
    for (const c of clusters) {
      expect(c.tracks).toHaveLength(4);
      expect(c.averageBpm).not.toBeNull();
    }
  });
});
