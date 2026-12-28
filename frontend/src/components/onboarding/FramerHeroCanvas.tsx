"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { ArrowRight, Globe2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MagneticButton } from "./MagneticButton";

const HERO_REEL = [
  {
    src: "/assets/onboarding/hero-gallery-wall.jpg",
    alt: "Ethiopian family living room gallery wall with ancestor portraits and family photos",
    tag: "Family Wall",
  },
  {
    src: "/assets/onboarding/celebration-dinner-qr.jpg",
    alt: "Joyful multi-generational Ethiopian family celebration dinner in traditional attire",
    tag: "Shared Gatherings",
  },
  {
    src: "/assets/onboarding/heritage-flatlay.jpg",
    alt: "Authentic Ethiopian clay jebena pouring coffee beside vintage Ethiopian elder portraits",
    tag: "Coffee & Heritage",
  },
];

const BILINGUAL_FLIPS = [
  { script: "EN", sample: "Tadesse Family · Meskerem 17" },
  { script: "አማ", sample: "የታደሰ ቤተሰብ · መስከረም 17" },
];

export function FramerHeroCanvas() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement | null>(null);
  const [idx, setIdx] = useState(0);
  const [flipIdx, setFlipIdx] = useState(0);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const reelScale = useTransform(scrollYProgress, [0, 1], [1, 1.1]);
  const copyY = useTransform(scrollYProgress, [0, 1], ["0%", "14%"]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.2]);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % HERO_REEL.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const langTimer = window.setInterval(() => {
      setFlipIdx((prev) => (prev + 1) % BILINGUAL_FLIPS.length);
    }, 2600);
    return () => window.clearInterval(langTimer);
  }, [shouldReduceMotion]);

  const current = HERO_REEL[idx] || HERO_REEL[0];
  const currentFlip = BILINGUAL_FLIPS[flipIdx];

  return (
    <section
      id="hero"
      ref={heroRef}
      className="md:snap-start relative h-[calc(100vh-4rem)] min-h-[540px] max-h-[760px] flex flex-col justify-center overflow-hidden bg-[#120D0A] text-white py-8"
    >
      {/* Continuous Auto-Playing Photography Reel */}
      <motion.div
        style={shouldReduceMotion ? undefined : { scale: reelScale }}
        className="absolute inset-0 z-0 overflow-hidden will-change-transform"
      >
        <AnimatePresence mode="sync">
          <motion.div
            key={current.src}
            initial={{ opacity: 0, scale: shouldReduceMotion ? 1 : 1.07 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            <Image
              src={current.src}
              alt={current.alt}
              fill
              priority
              sizes="100vw"
              className={`object-cover object-center ${
                shouldReduceMotion ? "" : "animate-kk-kenburns"
              }`}
            />
          </motion.div>
        </AnimatePresence>

        <div className="absolute inset-0 bg-gradient-to-b from-[#0E0A07]/75 via-[#0E0A07]/50 to-[#0E0A07]/85" />
        <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-80 w-[40rem] rounded-full bg-[#C18B58]/20 blur-[120px]" />
      </motion.div>

      {/* Single Focused Hero Message + Visual EN <-> AM Live Flip Badge */}
      <motion.div
        style={shouldReduceMotion ? undefined : { y: copyY, opacity: copyOpacity }}
        className="relative z-10 max-w-3xl mx-auto px-6 sm:px-8 text-center will-change-transform"
      >
        {/* Interactive Visual Dual-Language Preview Chip */}
        <motion.button
          type="button"
          onClick={() => setFlipIdx((prev) => (prev + 1) % BILINGUAL_FLIPS.length)}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="cursor-pointer inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/45 backdrop-blur-md px-3.5 py-1.5 text-[11px] text-white/95 mb-5 hover:border-[#E4BD88]/70 transition-colors"
        >
          <Globe2 className="w-3.5 h-3.5 text-[#E4BD88]" />
          <span className="font-semibold text-[#E4BD88]">EN ⇄ አማ</span>
          <span className="text-white/40">|</span>
          <AnimatePresence mode="wait">
            <motion.span
              key={currentFlip.script}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -5 }}
              transition={{ duration: 0.25 }}
              className="font-medium tracking-wide"
            >
              {currentFlip.sample}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif text-3xl sm:text-5xl lg:text-[3.6rem] font-normal leading-[1.06] tracking-tight text-white mb-4 text-balance"
        >
          {tr("Every Generation,")}{" "}
          <span className="text-[#E4BD88] italic">{tr("In One Sanctuary.")}</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="text-xs sm:text-sm text-[#F6F1E9]/90 max-w-lg mx-auto font-light leading-relaxed mb-7"
        >
          {tr("Trees, elder voices, celebrations, and family photographs preserved together.")}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="flex justify-center"
        >
          <MagneticButton>
            <Link
              href="/register"
              className="group cursor-pointer inline-flex items-center gap-2 rounded-full bg-[#C18B58] hover:bg-[#AA7345] px-7 py-3.5 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-[#C18B58]/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88]"
            >
              <span>{tr("Start Your Family Story")}</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </MagneticButton>
        </motion.div>

        {/* Reel Progress Pips */}
        <div className="mt-7 flex items-center justify-center gap-1">
          {HERO_REEL.map((frame, i) => (
            <button
              key={frame.src}
              type="button"
              aria-label={tr(frame.tag)}
              aria-pressed={i === idx}
              onClick={() => setIdx(i)}
              className="cursor-pointer p-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] rounded-full"
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  i === idx ? "w-8 bg-[#C18B58]" : "w-2 bg-white/40 hover:bg-white/75"
                }`}
              />
            </button>
          ))}
        </div>
      </motion.div>
    </section>
  );
}
