"use client";

import { useLanguage } from "@/contexts/LanguageContext";

const WORDS = ["Grandmother's voice", "Family tree", "Wedding photos", "Coffee mornings", "Old letters", "Family stories", "New Year together", "Your children's names"];

/** A slow ribbon of the things families keep. It pauses under the pointer. */
export function WordRibbon() {
  const { tr } = useLanguage();
  return (
    <div className="kk-ribbon overflow-hidden border-y border-[#F3C98B]/20 bg-[#1D140D] py-3.5" aria-hidden="true">
      <div className="kk-ribbon-track flex w-max">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0">
            {WORDS.map((word, i) => (
              <span key={word} className={`flex items-center whitespace-nowrap font-serif text-lg ${i % 2 ? "italic text-[#F3C98B]" : "text-[#F6EDE1]"}`}>
                <span className="px-6">{tr(word)}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#C18B58]" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
