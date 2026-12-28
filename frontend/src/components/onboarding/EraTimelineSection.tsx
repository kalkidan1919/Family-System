"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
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
  objectPos: string;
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
    objectPos: "object-[center_12%]",
  },
  {
    id: "1970s",
    gregorian: "1970s",
    ethiopian: "1962–1971 E.C.",
    title: "Oral Legacies",
    caption: "Grandparents sharing family stories across albums and courtyard gatherings.",
    image: "/assets/onboarding/era-1970s-film.jpg",
    alt: "Warm 1970s Kodachrome photograph of Ethiopian extended family sharing jebena coffee",
    objectPos: "object-[center_28%]",
  },
  {
    id: "1990s",
    gregorian: "1990s",
    ethiopian: "1982–1991 E.C.",
    title: "Home & Diaspora",
    caption: "Milestones spanning Addis Ababa, Gondar, and relatives abroad.",
    image: "/assets/onboarding/era-1990s-diaspora.jpg",
    alt: "Late-1990s Ethiopian graduation homecoming family dinner celebration",
    objectPos: "object-[center_25%]",
  },
  {
    id: "today",
    gregorian: "Today",
    ethiopian: "2017–2018 E.C.",
    title: "Living Gatherings",
    caption: "Celebrations connected across generations in one private archive.",
    image: "/assets/onboarding/era-today-gathering.jpg",
    alt: "Three generations of an Ethiopian family celebrating an outdoor garden reunion feast",
    objectPos: "object-[center_35%]",
  },
];

export function EraTimelineSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [eraIdx, setEraIdx] = useState(0);

  const activeEra = ETHIOPIAN_ERAS[eraIdx];
  const progressPct = (eraIdx / (ETHIOPIAN_ERAS.length - 1)) * 100;

  return (
    <section
      id="era-timeline"
      ref={sectionRef}
      className="md:snap-start relative bg-[#F6F1E9] dark:bg-[#0E0D11] py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center border-t border-[#EAE3D6] dark:border-[#242429] overflow-hidden scroll-mt-16"
    >
      <motion.div
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 34, scale: 0.96 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.16 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
      >
        {/* Compact Header + Live Synced Date Pill */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-6">
          <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-[#181716] dark:text-[#FAFAFA] text-balance max-w-xl">
            {tr("Slide across decades. Every date synced.")}
          </h2>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3.5 py-1.5 text-xs text-[#4D4740] dark:text-[#D4D4DC] shadow-sm tabular-nums shrink-0">
            <Calendar className="w-3.5 h-3.5 text-[#C18B58]" />
            <span className="font-semibold text-[#181716] dark:text-[#FAFAFA]">
              {tr(activeEra.ethiopian)}
            </span>
            <span className="text-[#C18B58]">·</span>
            <span>{tr(activeEra.gregorian)}</span>
          </div>
        </div>

        {/* SIDE-BY-SIDE LAYOUT: Buttons & Slider Left | Portrait-Safe 16:9 Image Right (no cut heads!) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* LEFT: Decade Controls & Slider */}
          <div className="lg:col-span-5 space-y-3.5">
            <div className="space-y-2">
              {ETHIOPIAN_ERAS.map((era, idx) => {
                const active = idx === eraIdx;
                return (
                  <button
                    key={era.id}
                    type="button"
                    onClick={() => setEraIdx(idx)}
                    aria-pressed={active}
                    className={`group w-full cursor-pointer rounded-2xl border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                      active
                        ? "border-[#C18B58] bg-white dark:bg-[#1B1712] shadow-sm"
                        : "border-[#EAE3D6] dark:border-[#242429] bg-white/60 dark:bg-[#151519] hover:border-[#C18B58]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 transition-transform duration-200 group-hover:translate-x-1">
                      <div>
                        <span
                          className={`font-serif text-base font-bold ${
                            active
                              ? "text-[#C18B58]"
                              : "text-[#181716] dark:text-[#FAFAFA]"
                          }`}
                        >
                          {tr(era.gregorian)}
                        </span>
                        <span className="mx-2 text-[#C18B58]/60">·</span>
                        <span className="text-xs font-medium text-[#5A5247] dark:text-[#C8C8D2]">
                          {tr(era.title)}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#6B6357] dark:text-[#9898A4]">
                        {tr(era.ethiopian)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Interactive Range Bar */}
            <div className="pt-1 px-1">
              <div className="relative flex items-center">
                <div className="w-full h-2 rounded-full bg-[#E4DDD0] dark:bg-[#242429] overflow-hidden">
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
            </div>
          </div>

          {/* RIGHT: Natural 16:9 Portrait-Safe Visual Stage (Heads Never Clipped!) */}
          <div className="lg:col-span-7">
            <div className="relative aspect-[16/9] max-h-[400px] w-full rounded-3xl overflow-hidden border border-[#E4DDD0] dark:border-[#2D2D34] bg-[#18120D] shadow-[0_24px_64px_rgba(24,23,22,0.1)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeEra.id}
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0"
                >
                  <Image
                    src={activeEra.image}
                    alt={activeEra.alt}
                    fill
                    sizes="(max-width: 1024px) 100vw, 720px"
                    className={`object-cover ${activeEra.objectPos}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                </motion.div>
              </AnimatePresence>

              <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 z-10">
                <span className="rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3 py-1 text-[11px] font-semibold text-white tabular-nums">
                  {tr(activeEra.ethiopian)} · {tr(activeEra.gregorian)}
                </span>
                <span className="rounded-full bg-[#C18B58] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  {tr(activeEra.title)}
                </span>
              </div>

              <div className="absolute bottom-4 left-4 right-4 z-10 max-w-lg">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={activeEra.id}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="text-xs sm:text-sm text-white/95 font-medium drop-shadow"
                  >
                    {tr(activeEra.caption)}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
