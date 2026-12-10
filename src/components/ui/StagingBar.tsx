"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, RotateCcw, X } from "lucide-react";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { STAGING_BAR_VARIANTS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { TactileButton } from "./TactileButton";

export interface StagingBarProps {
  pendingCount: number;
  lastActionSummary?: string;
  onUndo: () => void;
  onClear?: () => void;
  onApply: () => void;
  className?: string;
}

export function StagingBar({
  pendingCount,
  lastActionSummary,
  onUndo,
  onClear,
  onApply,
  className,
}: StagingBarProps) {
  const { t } = useLocale();

  return (
    <AnimatePresence>
      {pendingCount > 0 && (
        <motion.div
          variants={STAGING_BAR_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          role="status"
          aria-live="polite"
          className={cn(
            "hifi-surface-transition flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 shadow-sm",
            className,
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-sm bg-signal px-2 font-mono text-xs font-semibold tabular-nums text-signal-contrast">
              {pendingCount}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary">
                {pendingCount === 1
                  ? t.staging.pendingSingular
                  : t.staging.pendingPlural}
              </p>
              {lastActionSummary && (
                <p className="truncate font-mono text-[11px] text-text-secondary">
                  {lastActionSummary}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TactileButton variant="ghost" size="sm" onClick={onUndo}>
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{t.staging.undo}</span>
            </TactileButton>

            {onClear && (
              <TactileButton
                variant="ghost"
                size="sm"
                onClick={onClear}
                aria-label={t.staging.clear}
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </TactileButton>
            )}

            <TactileButton variant="signal" size="sm" onClick={onApply}>
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.staging.apply}</span>
            </TactileButton>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
