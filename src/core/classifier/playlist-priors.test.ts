import { describe, expect, it } from "vitest";
import { parsePlaylistPriors } from "./playlist-priors";

describe("Playlist Semantic Priors Parser", () => {
  it("extracts Cyrillic script and Slavic countries from 'slav'", () => {
    const priors = parsePlaylistPriors("slav", "post-punk & doomer vibes");
    expect(priors.targetScripts).toContain("cyrillic");
    expect(priors.targetCountries).toContain("RU");
    expect(priors.targetCountries).toContain("BY");
    expect(priors.targetMacroGenres).toContain("post-punk");
    expect(priors.moodBias.valence).toBe("low");
  });

  it("extracts high-energy mood bias from 'Treino 2026'", () => {
    const priors = parsePlaylistPriors("Treino 2026");
    expect(priors.moodBias.energy).toBe("high");
    expect(priors.moodBias.tempo).toBe("high");
  });

  it("extracts Brazilian MPB genre and calm/acoustic mood from 'MPB Calma'", () => {
    const priors = parsePlaylistPriors("MPB Calma");
    expect(priors.targetCountries).toContain("BR");
    expect(priors.targetMacroGenres).toContain("mpb");
    expect(priors.moodBias.energy).toBe("low");
    expect(priors.moodBias.acousticness).toBe("high");
  });

  it("extracts JP cultural signal and 1980s decade from 'Tokyo 80s'", () => {
    const priors = parsePlaylistPriors("Tokyo 80s", "City Pop & Night Drive");
    expect(priors.targetScripts).toContain("cjk");
    expect(priors.targetCountries).toContain("JP");
    expect(priors.targetDecades).toContain(1980);
    expect(priors.targetMacroGenres).toContain("j-pop");
  });
});
