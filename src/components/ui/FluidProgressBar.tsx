"use client";

import { motion } from "framer-motion";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { formatEtaLabel } from "@/lib/progress/eta";
import { cn } from "@/lib/utils";

export interface FluidProgressBarProps {
  current: number;
  total: number;
  unitLabel: string;
  isActive: boolean;
  ratePerSec?: number | null;
  etaSeconds?: number | null;
  statusText?: string | null;
  className?: string;
}

const RULER_TICKS = [0, 25, 50, 75, 100] as const;

export function FluidProgressBar({
  current,
  total,
  unitLabel,
  isActive,
  ratePerSec = null,
  etaSeconds = null,
  statusText,
  className,
}: FluidProgressBarProps) {
  const { locale } = useLocale();
  const safeTotal = Math.max(0, total);
  const safeCurrent = Math.min(safeTotal, Math.max(0, current));
  const percent = safeTotal > 0 ? (safeCurrent / safeTotal) * 100 : 0;
  const formattedPercent = percent.toLocaleString(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const etaLabel = isActive ? formatEtaLabel(etaSeconds, locale) : null;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
        <span className="truncate text-text-secondary">
          {statusText || `${safeCurrent.toLocaleString(locale)} / ${safeTotal.toLocaleString(locale)} ${unitLabel}`}
        </span>

        <div className="flex shrink-0 items-center gap-2.5 text-text-primary">
          <span>
            {safeCurrent.toLocaleString(locale)} / {safeTotal.toLocaleString(locale)}{" "}
            <span className="text-text-secondary">{unitLabel}</span>
          </span>
          <span className="font-medium text-signal">{formattedPercent}%</span>
        </div>
      </div>

      {/* Continuous high-precision linear track */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="relative h-2.5 w-full overflow-hidden rounded-[2px] border border-border bg-bg"
      >
        <motion.div
          className="relative h-full bg-text-primary"
          initial={false}
          animate={{ width: `${percent}%` }}
          transition={{ type: "spring", stiffness: 220, damping: 32, mass: 0.6 }}
        >
          {isActive && percent > 0 && percent < 100 && (
            <span
              aria-hidden="true"
              className="absolute top-0 right-0 h-full w-2 bg-signal shadow-[0_0_8px_#FF4F00]"
            />
          )}
        </motion.div>
      </div>

      {/* Subtle Hi-Fi graduated ruler + throughput & ETA */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-text-secondary">
        <div className="hidden items-center gap-4 sm:flex" aria-hidden="true">
          {RULER_TICKS.map((tick) => (
            <span key={tick} className="inline-flex items-center gap-1">
              <span className="h-1.5 w-[1px] bg-border" />
              <span>{tick}%</span>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {isActive && ratePerSec !== null && ratePerSec > 0 && (
            <span>
              {ratePerSec.toFixed(1)} {unitLabel}/s
            </span>
          )}
          {etaLabel && <span className="text-text-primary">{etaLabel}</span>}
        </div>
      </div>
    </div>
  );
}
