import { describe, expect, it } from "vitest";
import {
  MICRO_TO_MACRO_TAXONOMY,
  resolveMacroGenre,
  resolveTaxonomy,
} from "./taxonomy";

describe("Hierarchical Taxonomy (Macro <-> Niche)", () => {
  it("contains at least 150 curated niche subgenres and PT/EN aliases", () => {
    expect(Object.keys(MICRO_TO_MACRO_TAXONOMY).length).toBeGreaterThanOrEqual(150);
  });

  it("maps niche PT/EN and international subgenres to canonical macro genres", () => {
    expect(resolveMacroGenre("russian post-punk")).toBe("post-punk");
    expect(resolveMacroGenre("city pop")).toBe("j-pop");
    expect(resolveMacroGenre("funk carioca")).toBe("funk-br");
    expect(resolveMacroGenre("funk mandelão")).toBe("funk-br");
    expect(resolveMacroGenre("sertanejo universitário")).toBe("sertanejo");
    expect(resolveMacroGenre("schlager")).toBe("pop");
    expect(resolveMacroGenre("ambient techno")).toBe("electronic");
    expect(resolveMacroGenre("midwest emo")).toBe("indie");
  });

  it("resolves up to 2 macro genres and up to 5 micro genres with cultural fallback", () => {
    const res = resolveTaxonomy(
      ["russian post-punk", "coldwave", "sovietwave", "darkwave", "synthpop", "minimal wave"],
      "cyrillic",
      "BY",
    );
    expect(res.macroGenres.length).toBeLessThanOrEqual(2);
    expect(res.macroGenres[0]).toBe("post-punk");
    expect(res.microGenres.length).toBeLessThanOrEqual(5);
    expect(res.microGenres).toContain("russian post-punk");

    const sparseSlav = resolveTaxonomy([], "cyrillic", "RU");
    expect(sparseSlav.macroGenres).toEqual(["slavic-eastern"]);
  });
});
