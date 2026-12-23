"use client";

import React from "react";
import { Globe, Keyboard, Moon, Sun } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "@/contexts/ThemeContext";

export function PreferenceControls({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, phoneticKeyboardEnabled, setPhoneticKeyboardEnabled, t, tr } = useLanguage();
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
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all ${
            !isDark
              ? "bg-white dark:bg-[#141417] text-[#181716] shadow-xs border border-[#E4DDD0]"
              : "text-[#9898A4] hover:text-white border border-transparent"
          }`}
        >
          <Sun className={`h-3.5 w-3.5 ${!isDark ? "text-[#C18B58]" : ""}`} />
          {!compact && <span>{t("theme.light", "Light")}</span>}
        </button>
        <button
          type="button"
          onClick={() => setTheme("dark")}
          title={t("theme.dark", "Dark Mode")}
          aria-label={t("theme.dark", "Dark Mode")}
          aria-pressed={isDark}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all ${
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
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#181716] hover:border-[#C18B58] transition-colors dark:border-[#2D2D34] dark:bg-[#141417] dark:text-[#FAFAFA]"
      >
        <Globe className="h-3.5 w-3.5 text-[#C18B58]" />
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

      {language === "am" && (
        <button
          type="button"
          onClick={() => setPhoneticKeyboardEnabled(!phoneticKeyboardEnabled)}
          aria-pressed={phoneticKeyboardEnabled}
          title={
            phoneticKeyboardEnabled
              ? tr("Ge'ez script typing active (click to switch to Latin/English typing)")
              : tr("Latin typing active (click to enable Ge'ez script typing)")
          }
          className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
            phoneticKeyboardEnabled
              ? "border-[#C18B58] bg-[#FAF5EE] text-[#9C6635] dark:border-[#C18B58]/60 dark:bg-[#2A2016] dark:text-[#E4BD88]"
              : "border-[#EAE3D6] bg-[#FAF8F5] text-[#736B5E] dark:border-[#2D2D34] dark:bg-[#141417] dark:text-[#A1A1AA]"
          }`}
        >
          <Keyboard className="h-3.5 w-3.5" />
          <span>{phoneticKeyboardEnabled ? "ግዕዝ" : "ABC"}</span>
        </button>
      )}
    </div>
  );
}
