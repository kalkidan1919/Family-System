"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { Calendar } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HeritageEra {
  id: string;
  gregorian: string;
  ethiopian: string;
  title: string;
  caption: string;
  image: string;
  alt: string;
}

const ETHIOPIAN_ERAS: HeritageEra[] = [
  {
    id: "1950s",
    gregorian: "1950s",
    ethiopian: "1942–1951 E.C.",
    title: "Sepia Roots",
    caption: "Studio portraits & ancestral coffee ceremonies preserved before fading.",
    image: "/assets/onboarding/era-1950s-sepia.jpg",
    alt: "Archival sepia-toned 1950s Addis Ababa studio portrait of Ethiopian husband and wife",
  },
  {
    id: "1970s",
    gregorian: "1970s",
    ethiopian: "1962–1971 E.C.",
    title: "Oral Legacies",
    caption: "Grandparents sharing family stories across albums and courtyard gatherings.",
    image: "/assets/onboarding/era-1970s-film.jpg",
    alt: "Warm 1970s Kodachrome photograph of Ethiopian extended family sharing jebena coffee",
  },
  {
    id: "1990s",
    gregorian: "1990s",
    ethiopian: "1982–1991 E.C.",
    title: "Home & Diaspora",
    caption: "Milestones spanning Addis Ababa, Gondar, and relatives abroad.",
    image: "/assets/onboarding/era-1990s-diaspora.jpg",
    alt: "Late-1990s Ethiopian graduation homecoming family dinner celebration",
  },
  {
    id: "today",
    gregorian: "Today",
    ethiopian: "2017–2018 E.C.",
    title: "Living Gatherings",
    caption: "Celebrations connected across generations in one private archive.",
    image: "/assets/onboarding/era-today-gathering.jpg",
    alt: "Three generations of an Ethiopian family celebrating an outdoor garden reunion feast",
  },
];

export function EraTimelineSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [eraIdx, setEraIdx] = useState(0);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  const containerY = useTransform(scrollYProgress, [0, 0.5, 1], [24, 0, -14]);

  const activeEra = ETHIOPIAN_ERAS[eraIdx];
  const progressPct = (eraIdx / (ETHIOPIAN_ERAS.length - 1)) * 100;

  return (
    <section
      id="era-timeline"
      ref={sectionRef}
      className="relative bg-[#F6F1E9] dark:bg-[#0E0D11] py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center border-t border-[#EAE3D6] dark:border-[#242429] overflow-hidden scroll-mt-16"
    >
      <motion.div
        style={shouldReduceMotion ? undefined : { y: containerY }}
        className="max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
      >
        {/* Clean Editorial Header + Synced Date Readout */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
          <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-normal text-[#181716] dark:text-[#FAFAFA] text-balance max-w-2xl">
            {tr("Slide across decades. Every date synced.")}
          </h2>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-4 py-1.5 text-xs text-[#4D4740] dark:text-[#D4D4DC] shadow-sm tabular-nums shrink-0">
            <Calendar className="w-3.5 h-3.5 text-[#C18B58]" />
            <span className="font-semibold text-[#181716] dark:text-[#FAFAFA]">
              {tr(activeEra.ethiopian)}
            </span>
            <span className="text-[#C18B58]">·</span>
            <span>{tr(activeEra.gregorian)}</span>
          </div>
        </div>

        {/* Single Unified Interactive Frame */}
        <div className="rounded-3xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] overflow-hidden shadow-[0_24px_64px_rgba(24,23,22,0.08)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
          <div className="relative aspect-[21/8] max-h-[320px] w-full bg-[#18120D] overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeEra.id}
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0"
              >
                <Image
                  src={activeEra.image}
                  alt={activeEra.alt}
                  fill
                  sizes="(max-width: 1280px) 100vw, 1200px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/15" />
              </motion.div>
            </AnimatePresence>

            {/* Top Era Pill */}
            <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 z-10">
              <span className="rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-white tabular-nums">
                {tr(activeEra.ethiopian)} · {tr(activeEra.gregorian)}
              </span>
              <span className="rounded-full bg-[#C18B58] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                {tr(activeEra.title)}
              </span>
            </div>

            {/* Bottom Minimal Era Caption */}
            <div className="absolute bottom-5 left-5 right-5 z-10 max-w-xl">
              <AnimatePresence mode="wait">
                <motion.p
                  key={activeEra.id}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="text-sm sm:text-base text-white/95 font-medium drop-shadow"
                >
                  {tr(activeEra.caption)}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          {/* Interactive Slider & Decade Buttons */}
          <div className="p-5 sm:p-6">
            <div className="relative flex items-center">
              <div className="w-full h-2 rounded-full bg-[#EFEAE0] dark:bg-[#242429] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8F5B2D] via-[#C18B58] to-[#E4BD88] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={ETHIOPIAN_ERAS.length - 1}
                step={1}
                value={eraIdx}
                onChange={(e) => setEraIdx(Number(e.target.value))}
                aria-label={tr("Select historical Ethiopian decade")}
                className="absolute inset-0 w-full h-8 -top-3 opacity-0 cursor-pointer z-20"
              />
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ETHIOPIAN_ERAS.map((era, idx) => {
                const active = idx === eraIdx;
                return (
                  <button
                    key={era.id}
                    type="button"
                    onClick={() => setEraIdx(idx)}
                    aria-pressed={active}
                    className={`group cursor-pointer rounded-2xl border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                      active
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#1E1914] shadow-sm"
                        : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#18181D] hover:border-[#C18B58]/50"
                    }`}
                  >
                    <div className="transition-transform duration-200 group-hover:-translate-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-serif text-base font-bold ${
                            active
                              ? "text-[#C18B58]"
                              : "text-[#181716] dark:text-[#FAFAFA]"
                          }`}
                        >
                          {tr(era.gregorian)}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#6B6357] dark:text-[#9898A4]">
                          {tr(era.ethiopian)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#5A5247] dark:text-[#B8B8C2] mt-0.5 truncate">
                        {tr(era.title)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
