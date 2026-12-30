"use client";

import React from "react";
import { Globe, Moon, Sun } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "@/contexts/ThemeContext";

export function PreferenceControls({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <div className="flex items-center gap-1.5">
      {/* Crisp Black & White Theme Segmented Pill */}
      <div
        role="group"
        aria-label={t("theme.label", "Theme")}
        className="inline-flex items-center rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] p-0.5 dark:border-[#2D2D34] dark:bg-[#141417]"
      >
        <button
          type="button"
          onClick={() => setTheme("light")}
          title={t("theme.light", "Light Mode")}
          aria-label={t("theme.light", "Light Mode")}
          aria-pressed={!isDark}
          className={`${compact && !isDark ? "max-sm:hidden " : ""}inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold transition-all ${
            !isDark
              ? "bg-white dark:bg-[#141417] text-[#181716] shadow-xs border border-[#E4DDD0]"
              : "text-[#9898A4] hover:text-white border border-transparent"
          }`}
        >
          <Sun className={`h-3.5 w-3.5 ${!isDark ? "text-brand-ink" : ""}`} />
          {!compact && <span>{t("theme.light", "Light")}</span>}
        </button>
        <button
          type="button"
          onClick={() => setTheme("dark")}
          title={t("theme.dark", "Dark Mode")}
          aria-label={t("theme.dark", "Dark Mode")}
          aria-pressed={isDark}
          className={`${compact && isDark ? "max-sm:hidden " : ""}inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold transition-all ${
            isDark
              ? "bg-[#242429] text-white shadow-xs border border-[#3A3A44]"
              : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#181716] border border-transparent"
          }`}
        >
          <Moon className={`h-3.5 w-3.5 ${isDark ? "text-[#E4BD88]" : ""}`} />
          {!compact && <span>{t("theme.dark", "Dark")}</span>}
        </button>
      </div>

      {/* EN / አማ Language Switcher */}
      <button
        type="button"
        onClick={() => setLanguage(language === "en" ? "am" : "en")}
        title={t("lang.label", "Interface Language")}
        aria-label={t("lang.label", "Interface Language")}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1.5 text-[12px] font-semibold text-[#181716] hover:border-[#C18B58] transition-colors dark:border-[#2D2D34] dark:bg-[#141417] dark:text-[#FAFAFA]"
      >
        <Globe className="h-3.5 w-3.5 text-brand-ink" />
        <span>
          {compact
            ? language === "am"
              ? "አማ"
              : "EN"
            : language === "am"
            ? t("lang.am")
            : t("lang.en")}
        </span>
      </button>
    </div>
  );
}
