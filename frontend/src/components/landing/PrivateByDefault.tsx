"use client";

import { useState } from "react";
import { Lock, Plus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, LEAD, Reveal, SECTION } from "./Reveal";

const QUESTIONS = [
  ["Who can see our family?", "Only the people you invite. A new family space is hidden from search unless you decide relatives may look for it, and even then you approve each person."],
  ["Do guests need an account to share photos?", "No. They scan the event code and upload from their phone. Nothing appears in your album until your family approves it."],
  ["How do we pay?", "Start free. When you need more room, pay with Chapa using Telebirr, CBE Birr or a bank card, or by bank transfer. We never charge you automatically."],
  ["What if we run out of space?", "We tell you before it happens. Your existing memories stay where they are, and you can upgrade or tidy up whenever you like."],
];

/** The promise of privacy beside the questions families ask first. */
export function PrivateByDefault() {
  const { tr } = useLanguage();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="privacy-promise" className="scroll-mt-16 bg-[#F6F1E9] py-20 dark:bg-[#0B0B0D] sm:py-28">
      <div className={`${SECTION} grid gap-12 lg:grid-cols-[0.9fr_1.1fr]`}>
        <Reveal>
          <Lock className="mb-5 h-9 w-9 text-brand-ink" strokeWidth={1.5} />
          <h2 className={HEADING}>{tr("What is said at home stays at home")}</h2>
          <p className={LEAD}>{tr("Your family's story belongs to your family. You decide who comes in, what each person may change, and what is kept.")}</p>
        </Reveal>
        <Reveal delay={0.1}>
          {QUESTIONS.map(([q, a], i) => {
            const on = open === i;
            return (
              <div key={q} className="border-t border-[#DDD3C2] last:border-b dark:border-[#2D2D34]">
                <h3>
                  <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : i)} className="flex w-full items-center justify-between gap-4 py-4 text-left font-serif text-lg font-semibold hover:text-brand-ink">
                    {tr(q)}
                    <Plus className={`h-5 w-5 shrink-0 text-brand-ink transition-transform duration-300 ${on ? "rotate-45" : ""}`} />
                  </button>
                </h3>
                <div className={`grid transition-[grid-template-rows] duration-300 ${on ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <p className={`overflow-hidden text-[15.5px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95] ${on ? "" : "invisible"}`}>
                    <span className="block pb-5 pr-8">{tr(a)}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
