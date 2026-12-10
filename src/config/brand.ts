export const BRAND = {
  APP_NAME: "Sleeve",
  SLUG: "sleeve",
  TAGLINE: {
    "pt-BR": "Organização tátil e curadoria inteligente para sua biblioteca Spotify.",
    "en-US": "Tactile organization and intelligent curation for your Spotify library.",
  },
  DESCRIPTION: {
    "pt-BR":
      "Organizador inteligente de biblioteca e playlists do Spotify com triagem rápida, enriquecimento multi-fonte e controle Hi-Fi.",
    "en-US":
      "Intelligent Spotify library and playlist organizer with rapid triage, multi-source enrichment, and Hi-Fi tactile control.",
  },
  THEME_COLORS: {
    light: "#F4F3EF",
    lightSurface: "#ECEAE4",
    dark: "#111111",
    darkSurface: "#1A1A1C",
    signal: "#FF4F00",
  },
  STORAGE_KEYS: {
    theme: "sleeve_theme",
    locale: "sleeve_locale",
  },
  PWA: {
    shortName: "Sleeve",
    startUrl: "/",
    display: "standalone" as const,
    orientation: "portrait-primary" as const,
    categories: ["music", "utilities", "productivity"],
  },
  ROUTES: {
    home: "/",
    design: "/design",
  },
} as const;

export type BrandConfig = typeof BRAND;
