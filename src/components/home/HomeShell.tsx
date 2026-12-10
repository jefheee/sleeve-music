"use client";

import { ArrowUpRight, Disc3, Layers, Radio, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LocaleToggle, TactileButton, ThemeToggle } from "@/components/ui";
import { BRAND } from "@/config/brand";
import { useLocale } from "@/lib/locale/LocaleProvider";

export function HomeShell() {
  const { t } = useLocale();
  const [showPhaseHint, setShowPhaseHint] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text-primary">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Disc3 className="h-5 w-5 text-signal" strokeWidth={1.75} />
            <span className="font-serif text-2xl tracking-tight">
              {BRAND.APP_NAME}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={BRAND.ROUTES.design}
              className="hifi-surface-transition hidden min-h-9 items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text-secondary hover:text-text-primary sm:inline-flex"
            >
              <span>{t.nav.designSystem}</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
            <LocaleToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-14 px-4 py-12 sm:px-6 sm:py-20">
        <section className="max-w-3xl space-y-6">
          <p className="font-mono text-xs uppercase tracking-widest text-signal">
            {t.home.eyebrow}
          </p>

          <h1 className="font-serif text-5xl leading-[0.98] tracking-tight text-text-primary sm:text-7xl">
            {t.home.headline}
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-text-secondary sm:text-lg">
            {t.home.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <TactileButton
              variant="signal"
              size="lg"
              onClick={() => setShowPhaseHint((prev) => !prev)}
            >
              <Disc3 className="h-4 w-4" strokeWidth={1.75} />
              <span>{t.home.connectSpotify}</span>
            </TactileButton>

            <Link
              href={BRAND.ROUTES.design}
              className="hifi-surface-transition inline-flex min-h-12 items-center gap-2 rounded-md border border-border bg-surface px-5 py-2.5 text-sm font-medium text-text-primary hover:border-text-secondary/60 hover:bg-bg sm:text-base"
            >
              <span>{t.home.exploreDesign}</span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
          </div>

          {showPhaseHint && (
            <p className="inline-block rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-text-secondary">
              {t.home.connectPhaseHint}
            </p>
          )}
        </section>

        <section className="space-y-4 border-t border-border pt-8">
          <h2 className="font-mono text-xs uppercase tracking-widest text-text-secondary">
            {t.home.pillarsTitle}
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <article className="hifi-surface-transition rounded-lg border border-border bg-surface p-5">
              <Layers className="h-4 w-4 text-signal" strokeWidth={1.75} />
              <h3 className="mt-3 font-serif text-2xl tracking-tight">
                {t.home.pillars.triageTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
                {t.home.pillars.triageDesc}
              </p>
            </article>

            <article className="hifi-surface-transition rounded-lg border border-border bg-surface p-5">
              <Radio className="h-4 w-4 text-signal" strokeWidth={1.75} />
              <h3 className="mt-3 font-serif text-2xl tracking-tight">
                {t.home.pillars.culturalTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
                {t.home.pillars.culturalDesc}
              </p>
            </article>

            <article className="hifi-surface-transition rounded-lg border border-border bg-surface p-5">
              <ShieldCheck className="h-4 w-4 text-signal" strokeWidth={1.75} />
              <h3 className="mt-3 font-serif text-2xl tracking-tight">
                {t.home.pillars.stagingTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
                {t.home.pillars.stagingDesc}
              </p>
            </article>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 font-mono text-[11px] uppercase tracking-wider text-text-secondary sm:px-6">
          <span>
            {BRAND.APP_NAME} · {t.common.betaTag}
          </span>
          <Link
            href={BRAND.ROUTES.design}
            className="hover:text-text-primary sm:hidden"
          >
            {t.nav.designSystem}
          </Link>
        </div>
      </footer>
    </div>
  );
}
