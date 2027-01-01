"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";
import { loadAmharicBundle, SupportedLanguage, TRANSLATIONS, translateText } from "@/lib/i18n";

export type { SupportedLanguage };

interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (next: SupportedLanguage) => Promise<void>;
  t: (key: string, fallback?: string) => string;
  tr: (englishText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: async () => {},
  t: (key, fallback) => fallback || TRANSLATIONS.en[key] || key,
  tr: (englishText) => englishText,
});

function normalizeLanguage(raw?: string | null): SupportedLanguage {
  return raw && raw.toLowerCase().startsWith("am") ? "am" : "en";
}

function applyHtmlLang(lang: SupportedLanguage) {
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLangState] = useState<SupportedLanguage>("en");
  const [amReady, setAmReady] = useState(0);

  const ensureAmharic = useCallback((lang: SupportedLanguage) => {
    if (lang === "am") {
      loadAmharicBundle().then(() => setAmReady((v) => v + 1));
    }
  }, []);

  useEffect(() => {
    let active = true;

    const syncFromAccount = () => {
      if (typeof window === "undefined") return;
      const saved = localStorage.getItem("kinkeep_language");
      if (saved) {
        const normalized = normalizeLanguage(saved);
        ensureAmharic(normalized);
        setLangState(normalized);
        applyHtmlLang(normalized);
      }
      if (localStorage.getItem("kinkeep_access_token")) {
        apiRequest("/api/v1/auth/me").then((res) => {
          if (!active || !res.success) return;
          const userObj = res.data?.user || res.data;
          if (userObj?.preferred_language) {
            const backendLang = normalizeLanguage(userObj.preferred_language);
            ensureAmharic(backendLang);
            setLangState(backendLang);
            applyHtmlLang(backendLang);
            localStorage.setItem("kinkeep_language", backendLang);
          }
        });
      }
    };

    syncFromAccount();
    if (typeof window !== "undefined") {
      window.addEventListener("kinkeep-auth-changed", syncFromAccount);
      window.addEventListener("storage", syncFromAccount);
    }

    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("kinkeep-auth-changed", syncFromAccount);
        window.removeEventListener("storage", syncFromAccount);
      }
    };
  }, [ensureAmharic]);

  const setLanguage = useCallback(async (next: SupportedLanguage) => {
    if (next === "am") {
      await loadAmharicBundle();
      setAmReady((v) => v + 1);
    }
    setLangState(next);
    applyHtmlLang(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_language", next);
      if (localStorage.getItem("kinkeep_access_token")) {
        await apiRequest("/api/v1/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ preferred_language: next }),
        });
      }
    }
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => {
      void amReady;
      return TRANSLATIONS[language][key] || TRANSLATIONS.en[key] || fallback || key;
    },
    [language, amReady]
  );

  const tr = useCallback(
    (englishText: string) => {
      void amReady;
      return translateText(language, englishText);
    },
    [language, amReady]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        tr,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
