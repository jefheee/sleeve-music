"use client";

import { useLocale } from "@/lib/locale/LocaleProvider";
import { cn } from "@/lib/utils";

export type ConfidenceLevel = "high" | "doubt" | "outlier";

export interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  className?: string;
}

const DOT_CLASS: Record<ConfidenceLevel, string> = {
  high: "bg-emerald-600 dark:bg-emerald-400",
  doubt: "bg-amber-500 dark:bg-amber-400",
  outlier: "bg-signal",
};

const BORDER_CLASS: Record<ConfidenceLevel, string> = {
  high: "border-border text-text-primary",
  doubt: "border-border text-text-primary",
  outlier: "border-signal/60 text-signal",
};

export function ConfidenceBadge({ level, className }: ConfidenceBadgeProps) {
  const { t } = useLocale();

  const label =
    level === "high"
      ? t.confidence.high
      : level === "doubt"
        ? t.confidence.doubt
        : t.confidence.outlier;

  return (
    <span
      className={cn(
        "hifi-surface-transition inline-flex items-center gap-2 rounded-sm border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider",
        BORDER_CLASS[level],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("h-1.5 w-1.5 rounded-full", DOT_CLASS[level])}
      />
      <span>{label}</span>
    </span>
  );
}
