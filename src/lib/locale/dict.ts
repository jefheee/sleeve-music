export type Locale = "pt-BR" | "en-US";

export const DEFAULT_LOCALE: Locale = "pt-BR";

const ptBR = {
  common: {
    appName: "Sleeve",
    loading: "Carregando",
    cancel: "Cancelar",
    confirm: "Confirmar",
    close: "Fechar",
    betaTag: "FASE 0 · FUNDAÇÃO",
  },
  nav: {
    designSystem: "Design System",
    backHome: "Voltar ao início",
    themeLight: "Claro",
    themeDark: "Escuro",
    switchTheme: "Alternar tema visual",
    switchLocale: "Alternar idioma",
  },
  home: {
    eyebrow: "CURADORIA TÁTIL & ARQUITETURA HI-FI",
    headline: "Sua biblioteca do Spotify, finalmente em ordem.",
    subtitle:
      "Triagem rápida com uma mão, inteligência cultural multi-fonte e controle cirúrgico de playlists — sem ruído visual.",
    connectSpotify: "Conectar com Spotify",
    connectPhaseHint: "Integração OAuth PKCE entra na Fase 1",
    exploreDesign: "Abrir vitrine /design",
    pillarsTitle: "ESPECIFICAÇÕES DO CHASSI",
    pillars: {
      triageTitle: "Triagem 1-Toque",
      triageDesc:
        "Classificação instantânea com atalhos [1-9] no desktop e pílulas ergonômicas no mobile.",
      culturalTitle: "Inteligência Cultural",
      culturalDesc:
        "Detecção de script (Cirílico, CJK, Árabe), país de origem e taxonomia macro + nicho.",
      stagingTitle: "Lotes & Desfazer",
      stagingDesc:
        "Alterações acumuladas em staging com snapshots anteriores antes de gravar no Spotify.",
    },
  },
  design: {
    title: "Sistema Visual Hi-Fi Industrial",
    subtitle:
      "Papel Técnico, Chassi Grafite, Laranja-Sinal e tipografia editorial para longas sessões de curadoria.",
    simulateSwitch: "Testar Troca Fluida de Faixa",
    trackCounter: "Faixa",
    tokensHeading: "Tokens & Tipografia",
    componentsHeading: "Componentes Táteis",
    stageHeading: "Palco Principal (Simulação Ao Vivo)",
    playlistsHeading: "Destinos Sugeridos",
    badgesHeading: "Estados de Confiança",
    stagingHeading: "Barra de Staging",
    addToPlaylist: "Mover ou copiar para playlist",
    explainLabel: "Sinal dominante",
    stagedToast: "Alteração adicionada ao lote de staging.",
    appliedMock: "Lote simulado aplicado com sucesso.",
  },
  trackCard: {
    nowAuditioning: "EM AUDIÇÃO",
    bpmUnit: "BPM",
    scriptLabel: "SCRIPT",
    originLabel: "ORIGEM",
    macroLabel: "MACRO",
    nicheLabel: "NICHO",
    playPreview: "Tocar prévia",
    pausePreview: "Pausar prévia",
  },
  confidence: {
    high: "Alta Confiança",
    doubt: "Dúvida",
    outlier: "Intruso",
  },
  staging: {
    pendingSingular: "alteração em staging",
    pendingPlural: "alterações em staging",
    undo: "Desfazer",
    clear: "Limpar",
    apply: "Aplicar lote",
  },
} as const;

type DeepStringDictionary<T> = {
  readonly [K in keyof T]: T[K] extends string ? string : DeepStringDictionary<T[K]>;
};

const enUS: DeepStringDictionary<typeof ptBR> = {
  common: {
    appName: "Sleeve",
    loading: "Loading",
    cancel: "Cancel",
    confirm: "Confirm",
    close: "Close",
    betaTag: "PHASE 0 · FOUNDATION",
  },
  nav: {
    designSystem: "Design System",
    backHome: "Back to home",
    themeLight: "Light",
    themeDark: "Dark",
    switchTheme: "Toggle color theme",
    switchLocale: "Switch language",
  },
  home: {
    eyebrow: "TACTILE CURATION & HI-FI ARCHITECTURE",
    headline: "Your Spotify library, finally in order.",
    subtitle:
      "One-handed rapid triage, multi-source cultural intelligence, and surgical playlist control — with zero visual noise.",
    connectSpotify: "Connect with Spotify",
    connectPhaseHint: "OAuth PKCE integration arrives in Phase 1",
    exploreDesign: "Open /design showcase",
    pillarsTitle: "CHASSIS SPECIFICATIONS",
    pillars: {
      triageTitle: "1-Tap Triage",
      triageDesc:
        "Instant sorting with [1-9] keyboard shortcuts on desktop and thumb-friendly pills on mobile.",
      culturalTitle: "Cultural Intelligence",
      culturalDesc:
        "Script detection (Cyrillic, CJK, Arabic), origin country, and macro + niche taxonomy.",
      stagingTitle: "Batches & Undo",
      stagingDesc:
        "Staged mutations with before-snapshots before committing changes back to Spotify.",
    },
  },
  design: {
    title: "Hi-Fi Industrial Design System",
    subtitle:
      "Technical Paper, Graphite Chassis, Signal Orange, and editorial typography built for long curation sessions.",
    simulateSwitch: "Test Fluid Track Switch",
    trackCounter: "Track",
    tokensHeading: "Tokens & Typography",
    componentsHeading: "Tactile Components",
    stageHeading: "Main Stage (Live Simulation)",
    playlistsHeading: "Suggested Destinations",
    badgesHeading: "Confidence States",
    stagingHeading: "Staging Bar",
    addToPlaylist: "Move or copy to playlist",
    explainLabel: "Primary signal",
    stagedToast: "Change queued in staging batch.",
    appliedMock: "Simulated batch applied cleanly.",
  },
  trackCard: {
    nowAuditioning: "AUDITIONING",
    bpmUnit: "BPM",
    scriptLabel: "SCRIPT",
    originLabel: "ORIGIN",
    macroLabel: "MACRO",
    nicheLabel: "NICHE",
    playPreview: "Play preview",
    pausePreview: "Pause preview",
  },
  confidence: {
    high: "High Confidence",
    doubt: "Uncertain",
    outlier: "Outlier",
  },
  staging: {
    pendingSingular: "staged change",
    pendingPlural: "staged changes",
    undo: "Undo",
    clear: "Clear",
    apply: "Apply batch",
  },
};

export type Dictionary = DeepStringDictionary<typeof ptBR>;

export const DICTIONARIES: Record<Locale, Dictionary> = {
  "pt-BR": ptBR,
  "en-US": enUS,
};

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return value === "pt-BR" || value === "en-US";
}
