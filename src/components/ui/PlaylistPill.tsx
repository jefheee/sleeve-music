"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PlaylistPillProps {
  shortcut?: number | string;
  name: string;
  affinityPercent: number;
  reason: string;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export function PlaylistPill({
  shortcut,
  name,
  affinityPercent,
  reason,
  active = false,
  onClick,
  className,
}: PlaylistPillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "hifi-surface-transition group flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-left",
        "active:translate-y-[1px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        active
          ? "border-signal bg-signal/8 text-text-primary"
          : "border-border bg-surface text-text-primary hover:border-text-secondary/60 hover:bg-bg",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {shortcut !== undefined && (
          <kbd
            className={cn(
              "hidden h-6 min-w-6 shrink-0 items-center justify-center rounded-sm border px-1.5 font-mono text-[11px] tabular-nums sm:inline-flex",
              active
                ? "border-signal bg-signal text-signal-contrast"
                : "border-border bg-bg text-text-secondary group-hover:text-text-primary",
            )}
          >
            [{shortcut}]
          </kbd>
        )}

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-serif text-lg leading-tight tracking-tight">
              {name}
            </span>
            {active && (
              <Check
                className="h-3.5 w-3.5 shrink-0 text-signal"
                strokeWidth={2.25}
              />
            )}
          </div>
          <p className="truncate text-xs text-text-secondary">{reason}</p>
        </div>
      </div>

      <span
        className={cn(
          "shrink-0 rounded-sm border px-2 py-0.5 font-mono text-xs tabular-nums",
          active
            ? "border-signal/60 bg-signal/10 text-signal"
            : "border-border bg-bg text-text-secondary",
        )}
      >
        {affinityPercent}%
      </span>
    </button>
  );
}
