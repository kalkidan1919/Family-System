"use client";

import React, { useState } from "react";
import { Keyboard, HelpCircle, ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function AmharicInputHelper({ compact = true }: { compact?: boolean }) {
  const { language, phoneticKeyboardEnabled, setPhoneticKeyboardEnabled, t, tr } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#141417] px-3 py-2 text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA]">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex flex-1 items-center justify-between gap-2 text-left font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Keyboard className="h-3.5 w-3.5 text-[#C18B58]" />
            <span>{t("amharic.keyboardTitle")}</span>
          </span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setPhoneticKeyboardEnabled(!phoneticKeyboardEnabled)}
          className={`shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
            phoneticKeyboardEnabled
              ? "border-[#C18B58] bg-[#FAF5EE] text-[#9C6635] dark:border-[#C18B58]/60 dark:bg-[#2A2016] dark:text-[#E4BD88]"
              : "border-[#D5C9B8] bg-white text-[#5A5A5A] dark:border-[#34343C] dark:bg-[#1C1C22] dark:text-[#A1A1AA]"
          }`}
        >
          {phoneticKeyboardEnabled ? tr("ግዕዝ Keyboard: ON") : tr("ግዕዝ Keyboard: OFF")}
        </button>
      </div>
      {(expanded || !compact) && (
        <div className="mt-2 space-y-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
          <p>
            <HelpCircle className="inline h-3 w-3 mr-1 text-[#C18B58]" />
            {language === "am"
              ? tr("Amharic phonetic input is active: type Latin sounds to produce Ge'ez letters automatically (or toggle OFF to type English). Mobile keyboards and pasted text work untouched.")
              : tr("Switch to Amharic (or turn on the Ge'ez Keyboard button) to type Fidel phonetically across text fields, e.g. selam → ሰላም, gondar → ጎንዳር.")}
          </p>
          <p className="font-mono text-[10px] text-[#9C6635] dark:text-[#E4BD88]">
            sh→ሽ · ch→ች · chh→ጭ · ts→ጽ · tt→ጥ · ph→ጵ · ny/gn→ኝ · zh→ዥ
          </p>
        </div>
      )}
    </div>
  );
}
