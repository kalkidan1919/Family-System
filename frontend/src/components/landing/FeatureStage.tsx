"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { CalendarHeart, Check, GitFork, Images, Mic } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, Reveal, SECTION } from "./Reveal";

const SECONDS = 6;
const FEATURES = [
  { id: "tree", icon: GitFork, name: "A tree that knows everyone", text: "Pick any two relatives and see exactly how they are related.", photo: "galaxy-lineage-notebook" },
  { id: "voice", icon: Mic, name: "Stories in their own voice", text: "Record your elders on any phone and keep every word.", photo: "voice-recording-scene" },
  { id: "photos", icon: Images, name: "Photos with their meaning", text: "Tag the people, the place and the year, so nobody has to ask who that was.", photo: "story-grandfather-album" },
  { id: "gathering", icon: CalendarHeart, name: "Gatherings nobody misses", text: "Plan a wedding, a holiday or a Sunday coffee, and see who is coming.", photo: "moment-sunday-buna" },
] as const;

const GLASS = "rounded-2xl border border-white/20 bg-[#1A120C]/80 text-white shadow-2xl backdrop-blur-md";
const pop = (delay: number) => ({
  initial: { opacity: 0, y: 14, scale: 0.94 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { type: "spring" as const, stiffness: 170, damping: 19, delay },
});

function Preview({ id }: { id: (typeof FEATURES)[number]["id"] }) {
  const { tr } = useLanguage();
  if (id === "tree") {
    const steps = [["Liya", "You"], ["Selam", "Mother"], ["Hirut", "Grandmother"], ["Almaz", "Great-grandmother"]];
    return (
      <div className={`${GLASS} w-full max-w-md p-4`}>
        <div className="flex items-start justify-between">
          {steps.map(([name, kin], i) => (
            <motion.div key={name} {...pop(0.25 + i * 0.28)} className="relative flex w-1/4 flex-col items-center text-center">
              {i > 0 && (
                <motion.span
                  className="absolute right-1/2 top-5 -z-10 h-0.5 w-full origin-left bg-[#F3C98B]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 0.2 + i * 0.28, duration: 0.35 }}
                />
              )}
              <span className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#F3C98B] font-serif font-bold ${i === 3 ? "bg-[#F3C98B] text-[#22160D]" : "bg-[#2B1D12] text-[#F3C98B]"}`}>
                {tr(name).charAt(0)}
              </span>
              <span className="mt-1.5 text-[13px] font-semibold">{tr(name)}</span>
              <span className="text-[12.5px] leading-tight text-[#DCCFBE]">{tr(kin)}</span>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }
  if (id === "voice") {
    return (
      <div className={`${GLASS} w-full max-w-md p-4`}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3C98B] text-[#22160D]"><Mic className="h-4 w-4" /></span>
          <span className="flex h-9 flex-1 items-center gap-[3px]">
            {[12, 20, 30, 18, 34, 24, 36, 28, 16, 32, 22, 36, 26, 14, 30, 20, 34, 18, 26, 12].map((h, i) => (
              <span key={i} className="kk-wave flex-1 rounded-full bg-[#F3C98B]" style={{ height: h, animationDelay: `${(i % 7) * 0.13}s` }} />
            ))}
          </span>
        </div>
        <motion.p {...pop(0.5)} className="mt-3 font-serif text-[17px] italic leading-snug">
          {tr("“We walked three days to reach Gondar, and my mother sang the whole way.”")}
        </motion.p>
      </div>
    );
  }
  if (id === "photos") {
    return (
      <div className="flex w-full max-w-md items-end justify-center">
        {["era-1950s-sepia", "moment-baptism-courtyard", "moment-wedding-blessing"].map((photo, i) => (
          <motion.figure
            key={photo}
            initial={{ opacity: 0, y: 60, rotate: 0 }}
            animate={{ opacity: 1, y: 0, rotate: (i - 1) * 7 }}
            whileHover={{ y: -10, rotate: 0, zIndex: 5 }}
            transition={{ type: "spring", stiffness: 140, damping: 16, delay: 0.15 + i * 0.14 }}
            className="-mx-2 w-[34%] rounded-md bg-[#FFFEFC] p-1.5 pb-2 shadow-2xl"
          >
            <span className="relative block aspect-square overflow-hidden rounded-sm">
              <Image src={`/assets/onboarding/${photo}.jpg`} alt="" fill sizes="160px" className="object-cover" />
            </span>
            <figcaption className="pt-1.5 text-center font-serif text-[13px] text-[#3B2A1C]">{["1954", "2019", "2024"][i]}</figcaption>
          </motion.figure>
        ))}
      </div>
    );
  }
  return (
    <motion.div {...pop(0.25)} className={`${GLASS} w-full max-w-md p-5`}>
      <p className="font-serif text-xl font-semibold">{tr("Sunday coffee at Grandmother's")}</p>
      <p className="mt-0.5 text-[14px] text-[#F3C98B]">{tr("Sunday at 3, Gondar")}</p>
      <ul className="mt-4 space-y-2">
        {[["Yonas", "Coming, with two children"], ["Marta", "Coming"], ["Dawit", "Coming, bringing bread"]].map(([who, answer], i) => (
          <motion.li key={who} {...pop(0.6 + i * 0.4)} className="flex items-center gap-2.5 text-[14px]">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F3C98B] text-[#22160D]"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
            <b>{tr(who)}</b> <span className="text-[#DCCFBE]">{tr(answer)}</span>
          </motion.li>
        ))}
      </ul>
    </motion.div>
  );
}

/** Four things Adera does, each shown working rather than described. */
export function FeatureStage() {
  const { tr } = useLanguage();
  const calm = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState(false);
  const playing = inView && !chosen && !calm;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setActive((i) => (i + 1) % FEATURES.length), SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, active]);

  const feature = FEATURES[active];
  return (
    <section id="features" className="scroll-mt-16 bg-white py-20 dark:bg-[#111115] sm:py-28">
      <div className={SECTION}>
        <Reveal>
          <h2 className={`${HEADING} max-w-5xl`}>{tr("Everything your family is, in one place")}</h2>
        </Reveal>
        <div ref={ref} className="mt-10 grid gap-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-10">
          <div className="order-2 flex flex-col justify-center lg:order-1">
            {FEATURES.map((f, i) => {
              const on = i === active;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setChosen(true);
                    setActive(i);
                  }}
                  className="group relative border-t border-[#E4DDD0] py-5 text-left last:border-b dark:border-[#2D2D34]"
                >
                  {on && (
                    <motion.span
                      key={`${i}-${playing}`}
                      className="absolute -top-px left-0 h-0.5 w-full origin-left bg-brand"
                      initial={{ scaleX: playing ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: playing ? SECONDS : 0, ease: "linear" }}
                    />
                  )}
                  <span className={`flex items-center gap-3 font-serif text-[1.65rem] leading-tight font-semibold transition-colors ${on ? "" : "text-[#736B5E] group-hover:text-[#2B2B2B] dark:text-[#9898A4] dark:group-hover:text-white"}`}>
                    <f.icon className={`h-5 w-5 shrink-0 ${on ? "text-brand-ink" : ""}`} strokeWidth={1.8} />
                    {tr(f.name)}
                  </span>
                  <span className={`grid transition-[grid-template-rows] duration-500 ${on ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <span className="overflow-hidden pl-8 text-[15.5px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95]">
                      <span className="block pt-1.5">{tr(f.text)}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative order-1 h-[400px] overflow-hidden rounded-3xl bg-[#1A120C] sm:h-[540px] lg:order-2">
            <AnimatePresence>
              <motion.div key={feature.photo} className="absolute inset-0" initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }}>
                <Image src={`/assets/onboarding/${feature.photo}.jpg`} alt="" fill sizes="(min-width: 1024px) 700px, 100vw" className="object-cover" />
              </motion.div>
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-t from-[#120D0A]/85 via-[#120D0A]/10 to-transparent" />
            <div key={feature.id} className="absolute inset-x-0 bottom-0 flex justify-center p-5 sm:p-8">
              <Preview id={feature.id} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
