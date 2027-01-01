"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { animate, useInView, useReducedMotion } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";
import { SECTION } from "./Reveal";

const FIRST = 1954;
const LAST = 2026;
const ERAS = [
  { year: 1954, photo: "era-1950s-sepia", text: "One portrait, taken in the studio in their best clothes." },
  { year: 1974, photo: "era-1970s-film", text: "The whole courtyard comes for coffee." },
  { year: 1997, photo: "era-1990s-diaspora", text: "The first graduate comes home." },
  { year: 2026, photo: "era-today-gathering", text: "Three generations, one table." },
];

/** Drag through seventy years of one family; each photograph dissolves into the next. */
export function YearsSlider() {
  const { tr } = useLanguage();
  const calm = useReducedMotion();
  const ref = useRef<HTMLElement | null>(null);
  const nearViewport = useInView(ref, { once: true, margin: "450px" });
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const touched = useRef(false);
  const [year, setYear] = useState(FIRST);

  // Travel through the years once on arrival, unless the visitor takes the slider first
  useEffect(() => {
    if (!seen || touched.current) return;
    if (calm) {
      setYear(LAST);
      return;
    }
    const run = animate(FIRST, LAST, {
      duration: 7,
      delay: 0.6,
      ease: "easeInOut",
      onUpdate: (v) => (touched.current ? run.stop() : setYear(v)),
    });
    return () => run.stop();
  }, [seen, calm]);

  // The next photograph covers the last one during the years between them
  const shown = ERAS.map((era, i) => {
    if (i === 0) return 1;
    const before = ERAS[i - 1].year;
    return Math.max(0, Math.min(1, ((year - before) / (era.year - before) - 0.3) / 0.5));
  });
  const current = shown.reduce((last, v, i) => (v >= 0.5 ? i : last), 0);
  const label = Math.round(year);

  return (
    <section id="era-timeline" ref={ref} className="relative flex min-h-[88vh] scroll-mt-16 items-end overflow-hidden bg-[#120D0A] text-white">
      {ERAS.map((era, i) => (
        <div key={era.photo} className="absolute inset-0" style={{ opacity: shown[i] }} aria-hidden="true">
          {(i === 0 || nearViewport) && (
            <Image src={`/assets/onboarding/${era.photo}.jpg`} alt="" fill quality={70} sizes="100vw" className="object-cover object-[center_25%]" />
          )}
        </div>
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-[#120D0A] via-[#120D0A]/45 to-[#120D0A]/20" />
      <div className={`${SECTION} relative z-10 pb-12 pt-40 sm:pb-16`}>
        <h2 className="text-sm font-semibold text-[#F3C98B] sm:text-base">{tr("Move through the years")}</h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-4 font-serif font-semibold tabular-nums leading-none">
          <span className="text-[5.5rem] tracking-tight sm:text-[9rem]">{label}</span>
          <span className="text-xl text-[#F3C98B] sm:text-3xl">{label - 8} {tr("E.C.")}</span>
        </p>
        <p key={current} className="animate-kk-fade-up mt-3 max-w-3xl font-serif text-xl leading-snug sm:text-2xl">{tr(ERAS[current].text)}</p>
        <input
          type="range"
          min={FIRST}
          max={LAST}
          value={label}
          onPointerDown={() => (touched.current = true)}
          onChange={(e) => {
            touched.current = true;
            setYear(Number(e.target.value));
          }}
          aria-label={tr("Move through the years")}
          aria-valuetext={`${label}. ${tr(ERAS[current].text)}`}
          className="kk-years mt-8 w-full cursor-grab active:cursor-grabbing"
          style={{ ["--fill" as string]: `${((label - FIRST) / (LAST - FIRST)) * 100}%` }}
        />
      </div>
    </section>
  );
}
