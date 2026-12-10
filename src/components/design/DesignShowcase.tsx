"use client";

import { ArrowLeft, Disc3, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  ConfidenceBadge,
  LocaleToggle,
  PlaylistPill,
  StagingBar,
  TactileButton,
  ThemeToggle,
  TrackStageCard,
  type StageTrackData,
} from "@/components/ui";
import { BRAND } from "@/config/brand";
import { useLocale } from "@/lib/locale/LocaleProvider";

interface MockPlaylistOption {
  id: string;
  shortcut: number;
  name: string;
  affinityByTrack: Record<string, number>;
  reasonByTrack: Record<string, { "pt-BR": string; "en-US": string }>;
}

const MOCK_TRACKS: StageTrackData[] = [
  {
    id: "trk-latin-01",
    title: "Tape Echo No. 4",
    artist: "Nils Frahm & Fennesz",
    album: "Sonderbau",
    year: "2024",
    bpm: 118,
    durationLabel: "00:30",
    elapsedLabel: "00:14",
    progressRatio: 0.46,
    script: "latin",
    originCountry: "DE",
    macroGenre: "Electronic",
    microGenres: ["modern classical", "ambient techno", "analog dub"],
    confidence: "high",
    ambientColor: "rgba(217, 119, 6, 0.16)",
    coverBg: "#1D1B18",
    coverAccent: "#ECEAE4",
    coverPattern: "rings",
  },
  {
    id: "trk-slav-02",
    title: "Судно (Борис Рыжий)",
    artist: "Молчат Дома",
    album: "Этажи",
    year: "2018",
    bpm: 146,
    durationLabel: "00:30",
    elapsedLabel: "00:21",
    progressRatio: 0.7,
    script: "cyrillic",
    originCountry: "BY",
    macroGenre: "Post-Punk",
    microGenres: ["russian post-punk", "coldwave", "sovietwave"],
    confidence: "high",
    ambientColor: "rgba(94, 129, 172, 0.22)",
    coverBg: "#171B22",
    coverAccent: "#C7D2E0",
    coverPattern: "monolith",
  },
  {
    id: "trk-cjk-03",
    title: "真夜中のドア / Stay With Me",
    artist: "松原みき · Night Tempo Edit",
    album: "Pocket Park",
    year: "1979",
    bpm: 124,
    durationLabel: "00:30",
    elapsedLabel: "00:09",
    progressRatio: 0.3,
    script: "cjk",
    originCountry: "JP",
    macroGenre: "City Pop",
    microGenres: ["shibuya-kei", "jazz fusion", "boogie"],
    confidence: "doubt",
    ambientColor: "rgba(255, 79, 0, 0.14)",
    coverBg: "#211B16",
    coverAccent: "#E9DFC8",
    coverPattern: "grid",
  },
];

const MOCK_PLAYLISTS: MockPlaylistOption[] = [
  {
    id: "pl-slav",
    shortcut: 1,
    name: "slav / coldwave",
    affinityByTrack: {
      "trk-latin-01": 24,
      "trk-slav-02": 96,
      "trk-cjk-03": 14,
    },
    reasonByTrack: {
      "trk-latin-01": {
        "pt-BR": "Semântica distante · apenas timbre analógico",
        "en-US": "Distant semantics · analog timbre only",
      },
      "trk-slav-02": {
        "pt-BR": "Script cirílico + BY + micro-gênero russian post-punk",
        "en-US": "Cyrillic script + BY + russian post-punk micro-genre",
      },
      "trk-cjk-03": {
        "pt-BR": "Origem JP incompatível com priores eslavos",
        "en-US": "JP origin mismatches Slavic playlist priors",
      },
    },
  },
  {
    id: "pl-late-night",
    shortcut: 2,
    name: "Late Night Analog",
    affinityByTrack: {
      "trk-latin-01": 91,
      "trk-slav-02": 62,
      "trk-cjk-03": 74,
    },
    reasonByTrack: {
      "trk-latin-01": {
        "pt-BR": "Distância acústica mínima + tag ambient techno",
        "en-US": "Lowest acoustic distance + ambient techno tag",
      },
      "trk-slav-02": {
        "pt-BR": "Co-ocorrência na biblioteca + BPM próximo",
        "en-US": "Library co-occurrence + close tempo match",
      },
      "trk-cjk-03": {
        "pt-BR": "BPM 124 alinhado · dúvida entre groove e jazz",
        "en-US": "124 BPM aligned · split between groove and jazz",
      },
    },
  },
  {
    id: "pl-tokyo",
    shortcut: 3,
    name: "Tokyo Midnight Press",
    affinityByTrack: {
      "trk-latin-01": 18,
      "trk-slav-02": 11,
      "trk-cjk-03": 89,
    },
    reasonByTrack: {
      "trk-latin-01": {
        "pt-BR": "Sem correspondência cultural JP",
        "en-US": "No JP cultural signal match",
      },
      "trk-slav-02": {
        "pt-BR": "Outlier claro para este perfil de playlist",
        "en-US": "Clear outlier for this playlist profile",
      },
      "trk-cjk-03": {
        "pt-BR": "Script CJK + JP + macro City Pop",
        "en-US": "CJK script + JP + City Pop macro genre",
      },
    },
  },
];

interface StagedItem {
  readonly id: string;
  readonly trackId: string;
  readonly trackTitle: string;
  readonly targetPlaylistId: string;
  readonly targetPlaylistName: string;
}

export function DesignShowcase() {
  const { locale, t } = useLocale();
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedItem[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const currentTrack = MOCK_TRACKS[trackIndex];

  const sortedPlaylists = [...MOCK_PLAYLISTS].sort(
    (a, b) =>
      (b.affinityByTrack[currentTrack.id] ?? 0) -
      (a.affinityByTrack[currentTrack.id] ?? 0),
  );

  const handleCycleTrack = () => {
    setTrackIndex((prev) => (prev + 1) % MOCK_TRACKS.length);
    setSelectedPlaylistId(null);
    setStatusMessage(null);
  };

  const handleTogglePlaylist = (playlist: MockPlaylistOption) => {
    setStatusMessage(null);
    const exists = staged.some(
      (item) =>
        item.targetPlaylistId === playlist.id &&
        item.trackId === currentTrack.id,
    );

    if (exists) {
      setSelectedPlaylistId(null);
      setStaged((prev) =>
        prev.filter(
          (item) =>
            !(
              item.targetPlaylistId === playlist.id &&
              item.trackId === currentTrack.id
            ),
        ),
      );
      return;
    }

    setSelectedPlaylistId(playlist.id);
    setStaged((prev) => [
      ...prev,
      Object.freeze({
        id: `${currentTrack.id}:${playlist.id}`,
        trackId: currentTrack.id,
        trackTitle: currentTrack.title,
        targetPlaylistId: playlist.id,
        targetPlaylistName: playlist.name,
      }),
    ]);
  };

  const handleUndo = () => {
    setStaged((prev) => {
      const removed = prev[prev.length - 1];
      if (removed && removed.targetPlaylistId === selectedPlaylistId) {
        setSelectedPlaylistId(null);
      }
      return prev.slice(0, -1);
    });
  };

  const handleClear = () => {
    setSelectedPlaylistId(null);
    setStaged([]);
  };

  const handleApply = () => {
    setSelectedPlaylistId(null);
    setStaged([]);
    setStatusMessage(t.design.appliedMock);
  };

  const lastSummary =
    staged.length > 0
      ? `${staged[staged.length - 1].trackTitle} -> ${staged[staged.length - 1].targetPlaylistName}`
      : undefined;

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="hifi-surface-transition inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text-secondary hover:text-text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.nav.backHome}</span>
            </Link>
            <div className="flex items-center gap-2">
              <Disc3 className="h-4 w-4 text-signal" strokeWidth={1.75} />
              <span className="font-serif text-xl tracking-tight">
                {BRAND.APP_NAME}
              </span>
              <span className="hidden rounded-sm border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-secondary sm:inline">
                /design
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LocaleToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        className={`mx-auto flex max-w-5xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12 ${
          staged.length > 0 ? "pb-28" : "pb-12"
        }`}
      >
        <section className="flex flex-col gap-4 border-b border-border pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs uppercase tracking-widest text-signal">
              {t.common.betaTag}
            </p>
            <h1 className="font-serif text-4xl leading-none tracking-tight sm:text-5xl">
              {t.design.title}
            </h1>
            <p className="text-sm leading-relaxed text-text-secondary sm:text-base">
              {t.design.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="font-mono text-xs tabular-nums text-text-secondary">
              {t.design.trackCounter} 0{trackIndex + 1} / 0{MOCK_TRACKS.length}
            </span>
            <TactileButton
              variant="signal"
              size="md"
              onClick={handleCycleTrack}
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
              <span>{t.design.simulateSwitch}</span>
            </TactileButton>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
              {t.design.stageHeading}
            </h2>
            <TrackStageCard
              track={currentTrack}
              isPlaying={isPlaying}
              onTogglePlay={() => setIsPlaying((p) => !p)}
            />
          </div>

          <div className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
                {t.design.playlistsHeading}
              </h2>
              <span className="font-mono text-[11px] text-text-secondary">
                {t.design.addToPlaylist}
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {sortedPlaylists.map((playlist, idx) => {
                const isActive =
                  selectedPlaylistId === playlist.id ||
                  staged.some(
                    (item) =>
                      item.targetPlaylistId === playlist.id &&
                      item.trackId === currentTrack.id,
                  );
                return (
                  <PlaylistPill
                    key={playlist.id}
                    shortcut={idx + 1}
                    name={playlist.name}
                    affinityPercent={playlist.affinityByTrack[currentTrack.id]}
                    reason={playlist.reasonByTrack[currentTrack.id][locale]}
                    active={isActive}
                    onClick={() => handleTogglePlaylist(playlist)}
                  />
                );
              })}
            </div>

            {statusMessage && (
              <p className="rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-text-primary">
                {statusMessage}
              </p>
            )}
          </div>
        </section>

        <section className="grid gap-6 border-t border-border pt-8 md:grid-cols-2">
          <div className="space-y-4">
            <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
              {t.design.componentsHeading}
            </h2>
            <div className="flex flex-wrap gap-2.5 rounded-lg border border-border bg-surface p-4">
              <TactileButton variant="primary" size="md">
                Primary
              </TactileButton>
              <TactileButton variant="ghost" size="md">
                Ghost
              </TactileButton>
              <TactileButton variant="signal" size="md">
                Signal
              </TactileButton>
              <TactileButton variant="danger" size="md">
                Danger
              </TactileButton>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
              {t.design.badgesHeading}
            </h2>
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4">
              <ConfidenceBadge level="high" />
              <ConfidenceBadge level="doubt" />
              <ConfidenceBadge level="outlier" />
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-border pt-8">
          <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
            {t.design.tokensHeading}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-border bg-bg p-4">
              <p className="font-mono text-[11px] uppercase text-text-secondary">
                --bg
              </p>
              <p className="mt-1 font-serif text-xl">Papel / Grafite</p>
            </div>
            <div className="rounded-md border border-border bg-surface p-4">
              <p className="font-mono text-[11px] uppercase text-text-secondary">
                --surface
              </p>
              <p className="mt-1 font-serif text-xl">Elevated Chassis</p>
            </div>
            <div className="rounded-md border border-border bg-surface p-4">
              <p className="font-mono text-[11px] uppercase text-text-secondary">
                --signal
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-signal">
                #FF4F00 · REC / CUE
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface p-4">
              <p className="font-mono text-[11px] uppercase text-text-secondary">
                JetBrains Mono
              </p>
              <p className="mt-1 font-mono text-sm tabular-nums">
                128.0 BPM · [01] · 96%
              </p>
            </div>
          </div>
        </section>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 mx-auto max-w-2xl px-4">
        <div className="pointer-events-auto">
          <StagingBar
            pendingCount={staged.length}
            lastActionSummary={lastSummary}
            onUndo={handleUndo}
            onClear={handleClear}
            onApply={handleApply}
          />
        </div>
      </div>
    </div>
  );
}
