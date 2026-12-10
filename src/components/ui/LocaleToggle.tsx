"use client";

import { useLocale } from "@/lib/locale/LocaleProvider";
import { cn } from "@/lib/utils";

export function LocaleToggle({ className }: { className?: string }) {
  const { locale, toggleLocale, t } = useLocale();
  const isPt = locale === "pt-BR";

  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label={t.nav.switchLocale}
      title={t.nav.switchLocale}
      className={cn(
        "hifi-surface-transition inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 font-mono text-xs",
        "hover:border-text-secondary/60 active:translate-y-[1px]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        className,
      )}
    >
      <span
        className={cn(
          "rounded px-1.5 py-0.5 transition-colors",
          isPt
            ? "bg-text-primary text-bg font-medium"
            : "text-text-secondary",
        )}
      >
        PT
      </span>
      <span className="text-border">/</span>
      <span
        className={cn(
          "rounded px-1.5 py-0.5 transition-colors",
          !isPt
            ? "bg-text-primary text-bg font-medium"
            : "text-text-secondary",
        )}
      >
        EN
      </span>
    </button>
  );
}
