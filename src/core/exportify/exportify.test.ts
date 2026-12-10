import { describe, expect, it } from "vitest";
import {
  catalogItemToExportifyRow,
  EXPORTIFY_COLUMNS,
  parseExportifyCsv,
  serializeExportifyCsv,
} from "./index";

describe("Exportify 25-column bidirectional CSV round-trip", () => {
  it("exports exact 25 headers and round-trips a Cyrillic track with audio features", () => {
    const row = catalogItemToExportifyRow({
      spotify_track_id: "1SHB1hp6267UK9bJQUxjvO",
      isrc: "BYA011800007",
      title: "Судно (Борис Рыжий)",
      artists_json: [{ id: "1nIUhcKHnK6iyumRyoV68C", name: "Молчат Дома" }],
      album_name: "Этажи",
      release_date: "2018-09-07",
      duration_ms: 141913,
      popularity: 79,
      explicit: false,
      record_label: "Sacred Bones Records",
      macro_genres_json: ["post-punk"],
      micro_genres_json: ["russian post-punk", "coldwave"],
      audio_features_json: {
        danceability: 0.72,
        energy: 0.81,
        key: 9,
        loudness: -6.4,
        mode: 0,
        speechiness: 0.04,
        acousticness: 0.03,
        instrumentalness: 0.45,
        liveness: 0.11,
        valence: 0.68,
        tempo: 146.02,
        time_signature: 4,
      },
      added_by: "jefherson",
      added_at: "2026-01-15T12:00:00Z",
    });

    const csv = serializeExportifyCsv([row]);
    const headerLine = csv.split("\n")[0];
    const expectedHeader = EXPORTIFY_COLUMNS.map((c) => `"${c}"`).join(",");
    expect(headerLine).toBe(expectedHeader);
    expect(EXPORTIFY_COLUMNS).toHaveLength(25);

    const parsed = parseExportifyCsv(csv);
    expect(parsed.totalRows).toBe(1);
    expect(parsed.skippedRows).toBe(0);
    expect(parsed.records).toHaveLength(1);

    const rec = parsed.records[0];
    expect(rec.spotifyTrackId).toBe("1SHB1hp6267UK9bJQUxjvO");
    expect(rec.title).toBe("Судно (Борис Рыжий)");
    expect(rec.artists[0]?.name).toBe("Молчат Дома");
    expect(rec.isrc).toBe("BYA011800007");
    expect(rec.recordLabel).toBe("Sacred Bones Records");
    expect(rec.macroGenres).toContain("post-punk");
    expect(rec.audioFeatures?.tempo).toBe(146.02);
    expect(rec.audioFeatures?.danceability).toBe(0.72);
    expect(rec.audioFeatures?.time_signature).toBe(4);
  });
});
