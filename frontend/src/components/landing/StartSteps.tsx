"use client";

import { useRef } from "react";
import { motion, useScroll } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, Reveal, SECTION } from "./Reveal";

const STEPS = [
  ["Name your family", "Choose a name, your roots, and who can find you. It takes about a minute."],
  ["Invite the ones who remember", "Send a link. Parents, aunts and cousins add what only they know."],
  ["Watch it grow", "Each name, story and photo finds its place in the tree."],
];

/** Three steps joined by a line that draws itself as the visitor scrolls. */
export function StartSteps() {
  const { tr } = useLanguage();
  const ref = useRef<HTMLOListElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.8", "end 0.6"] });
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-white py-20 dark:bg-[#111115] sm:py-28">
      <div className={SECTION}>
        <Reveal><h2 className={HEADING}>{tr("Begin in three small steps")}</h2></Reveal>
        <ol ref={ref} className="relative mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          <span className="absolute bottom-4 left-[21px] top-4 w-0.5 bg-[#EAE3D6] dark:bg-[#2D2D34] md:hidden" aria-hidden="true">
            <motion.span className="block h-full w-full origin-top bg-brand" style={{ scaleY: scrollYProgress }} />
          </span>
          <span className="absolute left-0 right-[28%] top-[21px] hidden h-0.5 bg-[#EAE3D6] dark:bg-[#2D2D34] md:block" aria-hidden="true">
            <motion.span className="block h-full w-full origin-left bg-brand" style={{ scaleX: scrollYProgress }} />
          </span>
          {STEPS.map(([name, text], i) => (
            <li key={name} className="relative">
              <Reveal delay={i * 0.12} className="flex gap-5 md:block">
                <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand font-serif text-lg font-semibold text-white ring-8 ring-white dark:ring-[#111115]">{i + 1}</span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold md:mt-6">{tr(name)}</h3>
                  <p className="mt-2 max-w-xs text-[15.5px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95]">{tr(text)}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
