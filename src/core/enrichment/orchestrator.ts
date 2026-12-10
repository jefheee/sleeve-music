import { resolveMacroGenre } from "./taxonomy";
import type {
  EnrichmentInput,
  EnrichmentOrchestrator,
  EnrichmentPatch,
  EnrichmentProvider,
  MacroGenre,
} from "./types";

/**
 * Stub coordinator for multi-source track enrichment (ReccoBeats, Last.fm,
 * MusicBrainz, Deezer ID, iTunes, and Wikidata/Wikipedia REST API).
 */
export class MultiSourceEnrichmentOrchestrator
  implements EnrichmentOrchestrator
{
  private readonly providers: EnrichmentProvider[] = [];

  registerProvider(provider: EnrichmentProvider): void {
    this.providers.push(provider);
    this.providers.sort((a, b) => a.priority - b.priority);
  }

  async enrichTrack(input: EnrichmentInput): Promise<EnrichmentPatch> {
    const microSet = new Set<string>();
    const macroSet = new Set<MacroGenre>();
    const merged: EnrichmentPatch = {
      microGenres: [],
      macroGenres: [],
      communityTags: [],
    };

    for (const provider of this.providers) {
      if (!provider.supports(input)) continue;
      const patch = await provider.enrich(input);
      if (patch.originCountry) merged.originCountry = patch.originCountry;
      if (patch.primaryLanguage) merged.primaryLanguage = patch.primaryLanguage;
      if (patch.scriptDetected) merged.scriptDetected = patch.scriptDetected;
      if (patch.deezerTrackId) merged.deezerTrackId = patch.deezerTrackId;
      if (patch.itunesPreviewUrl) merged.itunesPreviewUrl = patch.itunesPreviewUrl;
      if (patch.recordLabel) merged.recordLabel = patch.recordLabel;

      for (const micro of patch.microGenres ?? []) {
        microSet.add(micro);
        macroSet.add(resolveMacroGenre(micro));
      }
      for (const macro of patch.macroGenres ?? []) {
        macroSet.add(macro);
      }
      if (patch.communityTags?.length) {
        merged.communityTags?.push(...patch.communityTags);
      }
    }

    merged.microGenres = Array.from(microSet);
    merged.macroGenres = Array.from(macroSet);
    return merged;
  }
}
