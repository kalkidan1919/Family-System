"use client";

import React from "react";
import { Globe, Moon, Sun } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "@/contexts/ThemeContext";

export function PreferenceControls({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleTheme}
        title={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
        aria-label={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B2B2B] hover:border-[#C18B58] transition-colors"
      >
        {isDark ? (
          <Sun className="h-3.5 w-3.5 text-[#C18B58]" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-[#C18B58]" />
        )}
        {!compact && <span>{isDark ? t("theme.dark") : t("theme.light")}</span>}
      </button>

      <button
        type="button"
        onClick={() => setLanguage(language === "en" ? "am" : "en")}
        title={t("lang.label")}
        aria-label={t("lang.label")}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B2B2B] hover:border-[#C18B58] transition-colors"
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
    </div>
  );
}
