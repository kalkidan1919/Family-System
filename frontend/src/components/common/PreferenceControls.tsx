"use client";

import React from "react";
import { Sun, Moon, Monitor, Globe } from "lucide-react";
import { ThemePreference, useTheme } from "@/contexts/ThemeContext";
import { useLanguage } from "@/contexts/LanguageContext";

export function PreferenceControls({ compact = false }: { compact?: boolean }) {
  const { themePreference, setThemePreference } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const cycleTheme = () => {
    const order: ThemePreference[] = ["LIGHT", "DARK", "SYSTEM"];
    const next = order[(order.indexOf(themePreference) + 1) % order.length];
    setThemePreference(next);
  };

  const ThemeIcon =
    themePreference === "DARK" ? Moon : themePreference === "SYSTEM" ? Monitor : Sun;
  const themeLabel =
    themePreference === "DARK"
      ? t("theme.dark")
      : themePreference === "SYSTEM"
      ? t("theme.system")
      : t("theme.light");

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => setLanguage(language === "en" ? "am" : "en")}
        title={t("lang.label")}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#342D25] bg-[#FAF8F5] dark:bg-[#241F1A] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B2B2B] dark:text-[#F2ECE1] hover:border-[#C18B58] transition-colors"
      >
        <Globe className="h-3.5 w-3.5 text-[#C18B58]" />
        <span>{language === "am" ? "አማ" : "EN"}</span>
      </button>

      <button
        type="button"
        onClick={cycleTheme}
        title={themeLabel}
        aria-label={themeLabel}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#342D25] bg-[#FAF8F5] dark:bg-[#241F1A] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B2B2B] dark:text-[#F2ECE1] hover:border-[#C18B58] transition-colors"
      >
        <ThemeIcon className="h-3.5 w-3.5 text-[#C18B58]" />
        {!compact && <span className="hidden lg:inline">{themeLabel}</span>}
      </button>
    </div>
  );
}
