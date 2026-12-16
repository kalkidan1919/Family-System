"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";

export type ThemePreference = "LIGHT" | "DARK" | "SYSTEM";
export type ResolvedTheme = "LIGHT" | "DARK";

interface ThemeContextValue {
  themePreference: ThemePreference;
  isUserOverride: boolean;
  platformDefaultTheme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (next: ThemePreference) => Promise<void>;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  themePreference: "LIGHT",
  isUserOverride: false,
  platformDefaultTheme: "LIGHT",
  resolvedTheme: "LIGHT",
  setThemePreference: async () => {},
  refreshTheme: async () => {},
});

function normalizeTheme(raw?: string | null): ThemePreference | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (upper === "LIGHT" || upper === "DARK" || upper === "SYSTEM") {
    return upper;
  }
  return null;
}

function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "LIGHT";
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "DARK"
    : "LIGHT";
}

function applyDocumentTheme(pref: ThemePreference): ResolvedTheme {
  const resolved: ResolvedTheme = pref === "SYSTEM" ? resolveSystemTheme() : pref;
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (resolved === "DARK") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }
  return resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themePreference, setThemePrefState] = useState<ThemePreference>("LIGHT");
  const [platformDefaultTheme, setPlatformDefaultTheme] = useState<ThemePreference>("LIGHT");
  const [isUserOverride, setIsUserOverride] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("LIGHT");

  const syncWithPlatformAndUser = useCallback(async () => {
    let localOverride: ThemePreference | null = null;
    if (typeof window !== "undefined") {
      localOverride = normalizeTheme(localStorage.getItem("kinkeep_theme"));
      if (localOverride) {
        setThemePrefState(localOverride);
        setIsUserOverride(true);
        setResolvedTheme(applyDocumentTheme(localOverride));
      }
    }

    let platformDefault: ThemePreference = "LIGHT";
    const statusRes = await apiRequest("/api/v1/platform-admin/status/");
    if (statusRes.success && statusRes.data) {
      platformDefault = normalizeTheme(statusRes.data.default_theme) || "LIGHT";
      setPlatformDefaultTheme(platformDefault);
    }

    const hasToken =
      typeof window !== "undefined" && Boolean(localStorage.getItem("kinkeep_access_token"));
    if (hasToken) {
      const meRes = await apiRequest("/api/v1/auth/me");
      const userObj = meRes.success ? meRes.data?.user || meRes.data : null;
      const userPref = normalizeTheme(userObj?.profile?.theme_preference);
      if (userPref) {
        setThemePrefState(userPref);
        setIsUserOverride(true);
        if (typeof window !== "undefined") {
          localStorage.setItem("kinkeep_theme", userPref);
        }
        setResolvedTheme(applyDocumentTheme(userPref));
        return;
      }
    }

    if (localOverride) {
      setThemePrefState(localOverride);
      setIsUserOverride(true);
      setResolvedTheme(applyDocumentTheme(localOverride));
    } else {
      setThemePrefState(platformDefault);
      setIsUserOverride(false);
      setResolvedTheme(applyDocumentTheme(platformDefault));
    }
  }, []);

  useEffect(() => {
    syncWithPlatformAndUser();
  }, [syncWithPlatformAndUser]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => {
      if (themePreference === "SYSTEM") {
        setResolvedTheme(applyDocumentTheme("SYSTEM"));
      }
    };
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [themePreference]);

  const setThemePreference = useCallback(async (next: ThemePreference) => {
    setThemePrefState(next);
    setIsUserOverride(true);
    setResolvedTheme(applyDocumentTheme(next));
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_theme", next);
      if (localStorage.getItem("kinkeep_access_token")) {
        await apiRequest("/api/v1/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ theme_preference: next }),
        });
      }
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        isUserOverride,
        platformDefaultTheme,
        resolvedTheme,
        setThemePreference,
        refreshTheme: syncWithPlatformAndUser,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
