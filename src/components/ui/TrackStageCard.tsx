"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import type { CSSProperties } from "react";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { CROSSFADE_TRANSITION, TRACK_STAGE_VARIANTS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ConfidenceBadge, type ConfidenceLevel } from "./ConfidenceBadge";

export interface StageTrackData {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  bpm: number;
  durationLabel: string;
  elapsedLabel: string;
  progressRatio: number;
  script: "latin" | "cyrillic" | "cjk" | "arabic";
  originCountry: string;
  macroGenre: string;
  microGenres: string[];
  confidence: ConfidenceLevel;
  ambientColor: string;
  coverAccent: string;
  coverBg: string;
  coverPattern: "rings" | "monolith" | "grid";
}

export interface TrackStageCardProps {
  track: StageTrackData;
  isPlaying: boolean;
  onTogglePlay: () => void;
  className?: string;
}

const VU_SEGMENTS = 24;

function CoverArtwork({ track }: { track: StageTrackData }) {
  return (
    <div
      className="relative aspect-square w-24 shrink-0 overflow-hidden rounded-sm border border-border sm:w-28"
      style={{ backgroundColor: track.coverBg }}
    >
      <svg
        viewBox="0 0 120 120"
        className="h-full w-full"
        aria-hidden="true"
      >
        <rect width="120" height="120" fill={track.coverBg} />
        {track.coverPattern === "rings" && (
          <>
            <circle
              cx="60"
              cy="60"
              r="42"
              fill="none"
              stroke={track.coverAccent}
              strokeWidth="1.5"
              strokeOpacity="0.65"
            />
            <circle
              cx="60"
              cy="60"
              r="28"
              fill="none"
              stroke={track.coverAccent}
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
            <circle cx="60" cy="60" r="8" fill="#FF4F00" />
          </>
        )}
        {track.coverPattern === "monolith" && (
          <>
            <rect
              x="22"
              y="18"
              width="32"
              height="84"
              fill={track.coverAccent}
              fillOpacity="0.85"
            />
            <rect
              x="64"
              y="38"
              width="34"
              height="64"
              fill="none"
              stroke={track.coverAccent}
              strokeWidth="1.75"
            />
            <circle cx="81" cy="26" r="5" fill="#FF4F00" />
          </>
        )}
        {track.coverPattern === "grid" && (
          <>
            <line
              x1="20"
              y1="40"
              x2="100"
              y2="40"
              stroke={track.coverAccent}
              strokeWidth="1.25"
              strokeOpacity="0.5"
            />
            <line
              x1="20"
              y1="80"
              x2="100"
              y2="80"
              stroke={track.coverAccent}
              strokeWidth="1.25"
              strokeOpacity="0.5"
            />
            <line
              x1="40"
              y1="20"
              x2="40"
              y2="100"
              stroke={track.coverAccent}
              strokeWidth="1.25"
              strokeOpacity="0.5"
            />
            <line
              x1="80"
              y1="20"
              x2="80"
              y2="100"
              stroke={track.coverAccent}
              strokeWidth="1.25"
              strokeOpacity="0.5"
            />
            <rect x="46" y="46" width="28" height="28" fill="#FF4F00" />
          </>
        )}
      </svg>
    </div>
  );
}

export function TrackStageCard({
  track,
  isPlaying,
  onTogglePlay,
  className,
}: TrackStageCardProps) {
  const { t } = useLocale();
  const activeSegments = Math.round(track.progressRatio * VU_SEGMENTS);

  const ambientStyle = {
    "--track-ambient": track.ambientColor,
  } as CSSProperties;

  return (
    <section
      style={ambientStyle}
      className={cn(
        "hifi-surface-transition relative overflow-hidden rounded-lg border border-border bg-surface",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="track-ambient-wash pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-text-secondary">
            <span
              className={cn(
                "h-2 w-2 rounded-full transition-colors",
                isPlaying ? "bg-signal" : "bg-text-secondary/50",
              )}
            />
            <span>{t.trackCard.nowAuditioning}</span>
          </div>

          <ConfidenceBadge level={track.confidence} />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={track.id}
            variants={TRACK_STAGE_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={CROSSFADE_TRANSITION}
            className="flex flex-col gap-5"
          >
            <div className="flex items-start gap-4 sm:gap-5">
              <CoverArtwork track={track} />

              <div className="min-w-0 flex-1 space-y-1.5">
                <h3 className="truncate font-serif text-2xl leading-none tracking-tight text-text-primary sm:text-3xl">
                  {track.title}
                </h3>
                <p className="truncate text-sm font-medium text-text-primary sm:text-base">
                  {track.artist}
                </p>
                <p className="truncate font-mono text-xs text-text-secondary tabular-nums">
                  {track.album} · {track.year}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 pt-2">
                  <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-text-primary">
                    {t.trackCard.scriptLabel}: {track.script}
                  </span>
                  <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-text-secondary">
                    {t.trackCard.originLabel}: {track.originCountry}
                  </span>
                  <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-secondary">
                    {track.bpm} {t.trackCard.bpmUnit}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-sm border border-text-primary/25 bg-text-primary px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-bg">
                {track.macroGenre}
              </span>
              {track.microGenres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] text-text-secondary"
                >
                  {genre}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-3 rounded-md border border-border bg-bg/85 px-3 py-2.5">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={
                  isPlaying
                    ? t.trackCard.pausePreview
                    : t.trackCard.playPreview
                }
                className={cn(
                  "hifi-surface-transition flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-sm border",
                  "active:translate-y-[1px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                  isPlaying
                    ? "border-signal bg-signal text-signal-contrast"
                    : "border-border bg-surface text-text-primary hover:border-text-secondary",
                )}
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <Play className="h-4 w-4 translate-x-[1px]" strokeWidth={2} />
                )}
              </button>

              <div
                className="flex flex-1 items-center gap-[3px]"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(track.progressRatio * 100)}
              >
                {Array.from({ length: VU_SEGMENTS }).map((_, index) => {
                  const isFilled = index < activeSegments;
                  const isPeak = index >= VU_SEGMENTS - 3;
                  return (
                    <span
                      key={index}
                      className={cn(
                        "h-4 flex-1 rounded-[1px] transition-colors duration-200",
                        isFilled
                          ? isPeak
                            ? "bg-signal"
                            : "bg-text-primary"
                          : "bg-border",
                      )}
                    />
                  );
                })}
              </div>

              <span className="shrink-0 font-mono text-xs tabular-nums text-text-secondary">
                {track.elapsedLabel} / {track.durationLabel}
              </span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
