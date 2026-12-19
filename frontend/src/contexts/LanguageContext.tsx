"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";
import { SupportedLanguage, TRANSLATIONS, translateText } from "@/lib/i18n";
import {
  applyInputReplacement,
  computeAmharicKeystroke,
  isEligibleTextInput,
} from "@/lib/amharicInput";

export type { SupportedLanguage };

interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (next: SupportedLanguage) => Promise<void>;
  phoneticKeyboardEnabled: boolean;
  setPhoneticKeyboardEnabled: (enabled: boolean) => void;
  t: (key: string, fallback?: string) => string;
  tr: (englishText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: async () => {},
  phoneticKeyboardEnabled: false,
  setPhoneticKeyboardEnabled: () => {},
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
  const [phoneticKeyboardEnabled, setPhoneticState] = useState<boolean>(false);

  const setPhoneticKeyboardEnabled = useCallback((enabled: boolean) => {
    setPhoneticState(enabled);
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_amharic_ime", enabled ? "on" : "off");
    }
  }, []);

  useEffect(() => {
    let active = true;

    const syncFromAccount = () => {
      if (typeof window === "undefined") return;
      const saved = localStorage.getItem("kinkeep_language");
      const savedIme = localStorage.getItem("kinkeep_amharic_ime");
      if (saved) {
        const normalized = normalizeLanguage(saved);
        setLangState(normalized);
        applyHtmlLang(normalized);
        setPhoneticState(savedIme ? savedIme === "on" : normalized === "am");
      }
      if (localStorage.getItem("kinkeep_access_token")) {
        apiRequest("/api/v1/auth/me").then((res) => {
          if (!active || !res.success) return;
          const userObj = res.data?.user || res.data;
          if (userObj?.preferred_language) {
            const backendLang = normalizeLanguage(userObj.preferred_language);
            setLangState(backendLang);
            applyHtmlLang(backendLang);
            localStorage.setItem("kinkeep_language", backendLang);
            const curIme = localStorage.getItem("kinkeep_amharic_ime");
            setPhoneticState(curIme ? curIme === "on" : backendLang === "am");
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
  }, []);

  const setLanguage = useCallback(async (next: SupportedLanguage) => {
    setLangState(next);
    applyHtmlLang(next);
    // Automatically align input keyboard mode with selected language
    const nextIme = next === "am";
    setPhoneticState(nextIme);
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_language", next);
      localStorage.setItem("kinkeep_amharic_ime", nextIme ? "on" : "off");
      if (localStorage.getItem("kinkeep_access_token")) {
        await apiRequest("/api/v1/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ preferred_language: next }),
        });
      }
    }
  }, []);

  // Global non-intrusive Amharic/Ge'ez phonetic keyboard handler for eligible text fields
  useEffect(() => {
    if (typeof document === "undefined") return;

    const onKeyDown = (e: KeyboardEvent) => {
      // Never intercept shortcuts, OS IME compositions, mobile Unidentified keyCodes, or non-printable keys
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.key === "Unidentified" ||
        e.key.length !== 1
      ) {
        return;
      }

      if (!isEligibleTextInput(e.target)) return;
      const el = e.target;
      const fieldMode = el.dataset.keyboardMode;
      const shouldConvert = fieldMode === "amharic" || (phoneticKeyboardEnabled && fieldMode !== "latin");
      if (!shouldConvert) return;

      const start = el.selectionStart ?? el.value.length;
      const textBefore = el.value.slice(0, start);
      const tx = computeAmharicKeystroke(textBefore, e.key);
      if (!tx) return;

      e.preventDefault();
      applyInputReplacement(el, tx.replaceLen, tx.insert);
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [phoneticKeyboardEnabled]);

  const t = useCallback(
    (key: string, fallback?: string) => {
      return TRANSLATIONS[language][key] || TRANSLATIONS.en[key] || fallback || key;
    },
    [language]
  );

  const tr = useCallback(
    (englishText: string) => {
      return translateText(language, englishText);
    },
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        phoneticKeyboardEnabled,
        setPhoneticKeyboardEnabled,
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
