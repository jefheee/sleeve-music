"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { BRAND } from "@/config/brand";
import {
  DEFAULT_LOCALE,
  DICTIONARIES,
  isSupportedLocale,
  type Dictionary,
  type Locale,
} from "./dict";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: Dictionary;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function persistLocalePreference(locale: Locale): void {
  try {
    window.localStorage.setItem(BRAND.STORAGE_KEYS.locale, locale);
  } catch {
    // Ignore storage quota/private mode errors
  }

  document.cookie = `${BRAND.STORAGE_KEYS.locale}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.lang = locale;
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(BRAND.STORAGE_KEYS.locale);
      if (isSupportedLocale(saved)) {
        // Hydrate client preference after mount to prevent SSR mismatch.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // Fallback to default locale
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    persistLocalePreference(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === "pt-BR" ? "en-US" : "pt-BR";
      persistLocalePreference(next);
      return next;
    });
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: DICTIONARIES[locale],
    }),
    [locale, setLocale, toggleLocale],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used within a LocaleProvider");
  }
  return context;
}
