import { describe, expect, it } from "vitest";
import {
  detectScript,
  normalizeArtist,
  normalizeTitle,
  originCountryFromIsrc,
} from "./normalizer";

describe("Cultural normalizer (Unicode + Script + ISRC)", () => {
  it("preserves Cyrillic and CJK characters while stripping edition suffixes", () => {
    expect(normalizeTitle("Судно (Борис Рыжий) [Remastered 2020]")).toBe(
      "судно борис рыжий",
    );
    expect(normalizeTitle("真夜中のドア / Stay With Me (Deluxe Edition)")).toBe(
      "真夜中のドア stay with me",
    );
    expect(normalizeArtist("Молчат Дома")).toBe("молчат дома");
  });

  it("strips Latin diacritics and trailing feat./radio edit suffixes", () => {
    expect(normalizeTitle("Aquarela do Brasil - Radio Edit")).toBe(
      "aquarela do brasil",
    );
    expect(normalizeTitle("Déjà Vu (feat. Guest Artist)")).toBe("deja vu");
  });

  it("detects dominant scripts accurately", () => {
    expect(detectScript("Судно Борис Рыжий Молчат Дома")).toBe("cyrillic");
    expect(detectScript("真夜中のドア 松原みき")).toBe("cjk");
    expect(detectScript("Nils Frahm Tape Echo")).toBe("latin");
    expect(detectScript("Судно / Stay With Me")).toBe("mixed");
  });

  it("extracts preliminary origin country from ISRC prefixes", () => {
    expect(originCountryFromIsrc("RU1232000001")).toBe("RU");
    expect(originCountryFromIsrc("BRUM71900123")).toBe("BR");
    expect(originCountryFromIsrc("QM24S1900001")).toBe("US");
    expect(originCountryFromIsrc("UK4UP1300002")).toBe("GB");
    expect(originCountryFromIsrc(null)).toBeNull();
  });
});
