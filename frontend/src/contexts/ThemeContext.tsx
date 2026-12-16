"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  resolvedTheme: "light",
  setTheme: async () => {},
  toggleTheme: async () => {},
});

function normalizeTheme(raw?: string | null): ThemePreference {
  const val = (raw || "").trim().toLowerCase();
  if (val === "dark") return "dark";
  if (val === "system") return "system";
  return "light";
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "system") return getSystemTheme();
  return pref;
}

function applyDomTheme(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(pref);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (resolved === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    }
    root.dataset.theme = resolved;
  }
  return resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>("light");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  const syncFromAccount = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!localStorage.getItem("kinkeep_access_token")) return;
    const res = await apiRequest("/api/v1/auth/me");
    if (!res.success || !res.data) return;
    const userObj = res.data?.user || res.data;
    const rawPref = userObj?.profile?.theme_preference;
    if (rawPref) {
      const normalized = normalizeTheme(rawPref);
      setThemeState(normalized);
      setResolvedTheme(applyDomTheme(normalized));
      localStorage.setItem("kinkeep_theme", normalized);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("kinkeep_theme");
    const initial = normalizeTheme(saved);
    setThemeState(initial);
    setResolvedTheme(applyDomTheme(initial));
    syncFromAccount();

    const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const handleMediaChange = () => {
      const current = normalizeTheme(localStorage.getItem("kinkeep_theme"));
      if (current === "system") {
        setResolvedTheme(applyDomTheme("system"));
      }
    };

    const handleAuthOrStorage = () => {
      const stored = localStorage.getItem("kinkeep_theme");
      if (stored) {
        const norm = normalizeTheme(stored);
        setThemeState(norm);
        setResolvedTheme(applyDomTheme(norm));
      }
      syncFromAccount();
    };

    media?.addEventListener("change", handleMediaChange);
    window.addEventListener("kinkeep-auth-changed", handleAuthOrStorage);
    window.addEventListener("storage", handleAuthOrStorage);
    return () => {
      media?.removeEventListener("change", handleMediaChange);
      window.removeEventListener("kinkeep-auth-changed", handleAuthOrStorage);
      window.removeEventListener("storage", handleAuthOrStorage);
    };
  }, [syncFromAccount]);

  const setTheme = useCallback(async (next: ThemePreference) => {
    const normalized = normalizeTheme(next);
    setThemeState(normalized);
    setResolvedTheme(applyDomTheme(normalized));
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_theme", normalized);
      if (localStorage.getItem("kinkeep_access_token")) {
        await apiRequest("/api/v1/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ theme_preference: normalized.toUpperCase() }),
        });
      }
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    await setTheme(next);
  }, [resolvedTheme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
