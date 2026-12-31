"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";
import { SECTION } from "./Reveal";

function Word({ text, progress, from, to, gold }: { text: string; progress: MotionValue<number>; from: number; to: number; gold: boolean }) {
  const opacity = useTransform(progress, [from, to], [0.16, 1]);
  return (
    <motion.span style={{ opacity }} className={gold ? "text-brand-ink" : undefined}>
      {text}{" "}
    </motion.span>
  );
}

/** The reason Adera exists, lighting up word by word as the visitor scrolls. */
export function ScrollStatement() {
  const { tr } = useLanguage();
  const ref = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.8", "end 0.75"] });
  const loss = tr("Photographs fade. Voices go quiet. Names are forgotten.").split(" ");
  const words = [...loss, ...tr("Adera keeps them, for the children who come next.").split(" ")];
  return (
    <section ref={ref} className="bg-[#F6F1E9] py-24 dark:bg-[#0B0B0D] sm:py-36">
      <p className={`${SECTION} text-balance font-serif text-[2.1rem] font-semibold leading-[1.2] tracking-tight sm:text-5xl lg:text-6xl`}>
        {words.map((word, i) => (
          <Word key={i} text={word} progress={scrollYProgress} from={i / words.length} to={(i + 1) / words.length} gold={i >= loss.length} />
        ))}
      </p>
    </section>
  );
}
