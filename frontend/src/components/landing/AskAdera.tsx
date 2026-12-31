"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { Check, ScanLine, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, Reveal, SECTION } from "./Reveal";

const ASKED = [
  ["How many generations have we recorded?", "Five so far, with 21 relatives. The oldest generation still has the fewest birth records, so that is a good place to start."],
  ["What did we add to our albums this year?", "42 photos, 6 voice recordings and 3 documents, added by five different relatives."],
  ["What is still missing?", "Nine relatives have no life story yet, and two suggested relationships are waiting for your review."],
];
const FIELDS = [
  ["Full name", "Almaz Desta Haile"],
  ["Date of birth", "12 March 1948"],
  ["Place of birth", "Gondar"],
];
const CARD = "rounded-3xl border border-white/15 bg-[#2B1D12]/70 p-5 sm:p-7";

/** The assistant that answers about the family's archive, and the reader that fills in documents. */
export function AskAdera() {
  const { tr } = useLanguage();
  const calm = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const seen = useInView(ref, { once: true, amount: 0.35 });
  const [asked, setAsked] = useState(0);
  const [typed, setTyped] = useState(0);
  const answer = tr(ASKED[asked][1]);

  useEffect(() => {
    if (!seen) return;
    if (calm) {
      setTyped(answer.length);
      return;
    }
    setTyped(0);
    const timer = window.setInterval(() => {
      setTyped((n) => {
        if (n >= answer.length) window.clearInterval(timer);
        return Math.min(n + 2, answer.length);
      });
    }, 28);
    return () => window.clearInterval(timer);
  }, [seen, answer, calm]);

  return (
    <section id="ask-adera" className="scroll-mt-16 bg-[#1D140D] py-20 text-white sm:py-28">
      <div ref={ref} className={SECTION}>
        <Reveal>
          <h2 className={`${HEADING} max-w-5xl`}>{tr("Ask your family archive a question")}</h2>
          <p className="mt-4 max-w-3xl [text-wrap:pretty] text-[17px] leading-relaxed text-[#E3D6C5]">
            {tr("Adera's AI assistant is beside you on every page, from the tree to the albums. It tells you what your family has kept and what is still missing. The family owner decides who can use it.")}
          </p>
        </Reveal>
        <div className="mt-10 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div className={`${CARD} flex flex-col`}>
            <div className="flex flex-wrap gap-2">
              {ASKED.map(([q], i) => (
                <button
                  key={q}
                  type="button"
                  aria-pressed={i === asked}
                  onClick={() => setAsked(i)}
                  className={`rounded-full px-4 py-2 text-left text-[14px] font-medium transition-colors ${
                    i === asked ? "bg-[#F3C98B] text-[#22160D]" : "border border-white/25 text-[#EFE4D5] hover:border-[#F3C98B]"
                  }`}
                >
                  {tr(q)}
                </button>
              ))}
            </div>
            <div className="my-auto flex gap-4 py-8">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3C98B] text-[#22160D]">
                <Sparkles className="h-4 w-4" />
              </span>
              {/* The full answer holds the space, so the page never jumps while it is typed */}
              <p className="relative font-serif text-xl leading-snug sm:text-[1.9rem]">
                <span className="invisible" aria-hidden="true">{answer}</span>
                <span className="absolute inset-0" aria-hidden="true">
                  {answer.slice(0, typed)}
                  {typed < answer.length && <span className="ml-0.5 inline-block h-[1em] w-0.5 translate-y-0.5 bg-[#F3C98B]" />}
                </span>
                <span className="sr-only" aria-live="polite">{answer}</span>
              </p>
            </div>
          </div>
          <div className={CARD}>
            <h3 className="flex items-center gap-2.5 font-serif text-xl font-semibold">
              <ScanLine className="h-5 w-5 text-[#F3C98B]" strokeWidth={1.8} />
              {tr("Old papers fill themselves in")}
            </h3>
            <p className="mt-2 text-[15.5px] leading-relaxed text-[#E3D6C5]">
              {tr("Scan a birth certificate or an ID, and Adera reads the details for you to check.")}
            </p>
            <div className="relative mt-5 overflow-hidden rounded-xl bg-[#FFFBF3] px-5 py-4 text-[#2B1D12]">
              {seen && !calm && (
                <motion.span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-16 border-b-2 border-[#C18B58] bg-gradient-to-t from-[#F3C98B]/50 to-transparent"
                  initial={{ y: -70 }}
                  animate={{ y: 260 }}
                  transition={{ duration: 2.6, delay: 0.3, ease: "easeInOut" }}
                />
              )}
              <dl className="space-y-3">
                {FIELDS.map(([label, value], i) => (
                  <div key={label} className="border-b border-[#E8DCC8] pb-2.5 last:border-0 last:pb-0">
                    <dt className="text-[13px] text-[#6B5B49]">{tr(label)}</dt>
                    <motion.dd
                      className="flex items-center justify-between font-serif text-[17px] font-semibold"
                      initial={{ opacity: 0, x: -8 }}
                      animate={seen ? { opacity: 1, x: 0 } : undefined}
                      transition={{ delay: calm ? 0 : 1 + i * 0.55, duration: 0.4 }}
                    >
                      {tr(value)}
                      <Check className="h-4 w-4 text-[#2E6F64]" strokeWidth={2.5} />
                    </motion.dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
