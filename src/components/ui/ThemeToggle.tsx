"use client";

import { Moon, Sun } from "lucide-react";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLocale();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t.nav.switchTheme}
      title={t.nav.switchTheme}
      className={cn(
        "hifi-surface-transition inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-xs text-text-primary sm:px-2.5",
        "hover:border-text-secondary/60 active:translate-y-[1px]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        className,
      )}
    >
      {isDark ? (
        <Moon className="h-3.5 w-3.5 text-signal" strokeWidth={1.75} />
      ) : (
        <Sun className="h-3.5 w-3.5 text-text-primary" strokeWidth={1.75} />
      )}
      <span className="hidden uppercase tracking-wider sm:inline">
        {isDark ? t.nav.themeDark : t.nav.themeLight}
      </span>
    </button>
  );
}
