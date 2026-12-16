"use client";

import React, { useState } from "react";
import { Keyboard, HelpCircle, ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function AmharicInputHelper({ compact = true }: { compact?: boolean }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-[#EAE3D6] dark:border-[#342D25] bg-[#FAF8F5] dark:bg-[#241F1A] px-3 py-2 text-[11px] text-[#5A5A5A] dark:text-[#D4CBBD]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left font-semibold text-[#2B2B2B] dark:text-[#F2ECE1]"
      >
        <span className="inline-flex items-center gap-1.5">
          <Keyboard className="h-3.5 w-3.5 text-[#C18B58]" />
          <span>{t("amharic.keyboardTitle")}</span>
        </span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {(expanded || !compact) && (
        <p className="mt-1.5 leading-relaxed text-[11px] text-[#736B5E] dark:text-[#B6AC9B]">
          <HelpCircle className="inline h-3 w-3 mr-1 text-[#C18B58]" />
          {t("amharic.keyboardTip")}
        </p>
      )}
    </div>
  );
}
