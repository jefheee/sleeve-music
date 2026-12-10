"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Disc3,
  Layers,
  LogOut,
  Radio,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LocaleToggle, TactileButton, ThemeToggle } from "@/components/ui";
import { BRAND } from "@/config/brand";
import { useLocale } from "@/lib/locale/LocaleProvider";

export interface HomeInitialUser {
  id: string;
  spotifyUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

type AuthErrorKey = "access_denied" | "invalid_state" | "config_missing" | "forbidden" | "failed";

function isAuthErrorKey(val: string | null): val is AuthErrorKey {
  return (
    val === "access_denied" ||
    val === "invalid_state" ||
    val === "config_missing" ||
    val === "forbidden" ||
    val === "failed"
  );
}

export function HomeShell({
  initialUser,
}: {
  initialUser: HomeInitialUser | null;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [user, setUser] = useState<HomeInitialUser | null>(initialUser);
  const [authError, setAuthError] = useState<AuthErrorKey | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("auth");
    if (isAuthErrorKey(err)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAuthError(err);
    }
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-bg text-text-primary">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2">
            <Disc3 className="h-5 w-5 shrink-0 text-signal" strokeWidth={1.75} />
            <span className="truncate font-serif text-xl tracking-tight sm:text-2xl">
              {BRAND.APP_NAME}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {user && (
              <>
                <Link
                  href="/dashboard"
                  className="hifi-surface-transition inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 hover:border-signal/60 sm:px-2.5"
                >
                  {user.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName ?? "Spotify"}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="h-5 w-5 rounded-full bg-signal/25" />
                  )}
                  <span className="max-w-20 truncate font-mono text-xs text-text-primary sm:max-w-32">
                    {user.displayName || user.spotifyUserId || t.nav.dashboard}
                  </span>
                </Link>

                <TactileButton
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  aria-label={t.nav.logout}
                  title={t.nav.logout}
                  className="px-2 sm:px-2.5"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden sm:inline">{t.nav.logout}</span>
                </TactileButton>
              </>
            )}

            {process.env.NODE_ENV === "development" && !user && (
              <Link
                href={BRAND.ROUTES.design}
                className="hifi-surface-transition hidden min-h-9 items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-text-secondary hover:text-text-primary sm:inline-flex"
              >
                <span>{t.nav.designSystem}</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            )}
            <LocaleToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-12 px-4 py-10 sm:gap-14 sm:px-6 sm:py-20">
        <section className="max-w-3xl space-y-6">
          <p className="font-mono text-xs uppercase tracking-widest text-signal">
            {t.home.eyebrow}
          </p>

          <h1 className="font-serif text-4xl leading-[1.02] tracking-tight text-text-primary sm:text-7xl">
            {t.home.headline}
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-text-secondary sm:text-lg">
            {t.home.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {user ? (
              <>
                <Link
                  href="/dashboard"
                  className="hifi-surface-transition inline-flex min-h-12 items-center gap-2 rounded-md border border-signal bg-signal px-5 py-2.5 text-sm font-medium text-signal-contrast hover:brightness-105 active:translate-y-[1px] sm:text-base"
                >
                  <Disc3 className="h-4 w-4" strokeWidth={1.75} />
                  <span>{t.home.openDashboard}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
                <a
                  href="/api/auth/spotify/login?switch=1"
                  className="hifi-surface-transition inline-flex min-h-12 items-center gap-1.5 rounded-md border border-border bg-surface px-4 py-2.5 font-mono text-xs text-text-secondary hover:text-text-primary"
                >
                  <span>{t.home.switchAccount}</span>
                </a>
              </>
            ) : (
              <a
                href="/api/auth/spotify/login"
                className="hifi-surface-transition inline-flex min-h-12 items-center gap-2 rounded-md border border-signal bg-signal px-5 py-2.5 text-sm font-medium text-signal-contrast hover:brightness-105 active:translate-y-[1px] sm:text-base"
              >
                <Disc3 className="h-4 w-4" strokeWidth={1.75} />
                <span>{t.home.connectSpotify}</span>
              </a>
            )}

            {process.env.NODE_ENV === "development" && (
              <Link
                href={BRAND.ROUTES.design}
                className="hifi-surface-transition inline-flex min-h-12 items-center gap-2 rounded-md border border-border bg-surface px-5 py-2.5 text-sm font-medium text-text-primary hover:border-text-secondary/60 hover:bg-bg sm:text-base"
              >
                <span>{t.home.exploreDesign}</span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            )}
          </div>

          {authError && (
            <p
              role="alert"
              className="inline-block rounded-md border border-signal/50 bg-surface px-3.5 py-2 font-mono text-xs text-signal"
            >
              {t.home.authErrors[authError]}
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
          <span>{t.common.betaTag}</span>
          <Link href={BRAND.ROUTES.design} className="hover:text-text-primary">
            {t.nav.designSystem}
          </Link>
        </div>
      </footer>
    </div>
  );
}
