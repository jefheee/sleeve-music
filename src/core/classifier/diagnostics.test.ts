import { describe, expect, it } from "vitest";
import {
  findExactDuplicates,
  findOrphans,
  findSemanticDuplicates,
  type DiagnosticRow,
} from "./diagnostics";

const row = (overrides: Partial<DiagnosticRow>): DiagnosticRow => ({
  playlistId: "pl-1",
  sourceType: "playlist",
  trackId: "track-a",
  titleNorm: "sudno",
  artistNorm: "molchat doma",
  durationMs: 141000,
  position: 0,
  ...overrides,
});

describe("Library diagnostics (Orphans & Exact/Semantic Duplicates)", () => {
  it("detects exact duplicates by spotify_track_id", () => {
    const items = [
      row({ trackId: "t1", position: 0 }),
      row({ trackId: "t2", position: 1 }),
      row({ trackId: "t1", position: 5 }),
    ];
    const exact = findExactDuplicates(items);
    expect(exact).toHaveLength(1);
    expect(exact[0]).toEqual({
      kind: "same-id",
      trackId: "t1",
      positions: [0, 5],
    });
  });

  it("detects semantic duplicates under 2000ms duration delta and ignores >= 2000ms", () => {
    const items = [
      row({ trackId: "album-ver", durationMs: 200_000, position: 0 }),
      row({ trackId: "single-ver", durationMs: 201_500, position: 3 }),
      row({ trackId: "extended-mix", durationMs: 260_000, position: 7 }),
    ];
    const semantic = findSemanticDuplicates(items);
    expect(semantic).toHaveLength(1);
    expect(semantic[0].trackIds).toEqual(["album-ver", "single-ver"]);
    expect(semantic[0].positions).toEqual([0, 3]);
  });

  it("finds liked orphans respecting monitored playlists (excluded_from_auto)", () => {
    const liked = [
      row({ sourceType: "liked", playlistId: null, trackId: "t-in-monitored" }),
      row({ sourceType: "liked", playlistId: null, trackId: "t-in-excluded" }),
      row({ sourceType: "liked", playlistId: null, trackId: "t-orphan" }),
    ];
    const playlistRows = [
      row({ playlistId: "pl-monitored", trackId: "t-in-monitored" }),
      row({ playlistId: "pl-excluded", trackId: "t-in-excluded" }),
    ];

    const orphans = findOrphans(liked, playlistRows, new Set(["pl-monitored"]));
    expect(orphans.map((o) => o.trackId)).toEqual(["t-in-excluded", "t-orphan"]);
  });
});
