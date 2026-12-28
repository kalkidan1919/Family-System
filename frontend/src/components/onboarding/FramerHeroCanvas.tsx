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
import { ArrowRight } from "lucide-react";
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

export function FramerHeroCanvas() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement | null>(null);
  const [idx, setIdx] = useState(0);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  // Scroll-linked zoom & content drift
  const reelScale = useTransform(scrollYProgress, [0, 1], [1, 1.12]);
  const copyY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0.15]);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % HERO_REEL.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  const current = HERO_REEL[idx] || HERO_REEL[0];

  return (
    <section
      id="hero"
      ref={heroRef}
      className="relative h-[calc(100vh-4rem)] min-h-[540px] max-h-[780px] flex flex-col justify-center overflow-hidden bg-[#120D0A] text-white py-8 sm:py-10"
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
            transition={{ duration: 1.3, ease: [0.22, 1, 0.36, 1] }}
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

      {/* Single Focused Hero Message & Single Entry CTA */}
      <motion.div
        style={shouldReduceMotion ? undefined : { y: copyY, opacity: copyOpacity }}
        className="relative z-10 max-w-4xl mx-auto px-6 sm:px-8 text-center will-change-transform"
      >
        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif text-5xl sm:text-6xl lg:text-[4.8rem] font-normal leading-[1.03] tracking-tight text-white mb-6 text-balance"
        >
          {tr("Every Generation,")}{" "}
          <span className="text-[#E4BD88] italic">{tr("In One Sanctuary.")}</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="text-base sm:text-lg text-[#F6F1E9]/90 max-w-xl mx-auto font-light leading-relaxed mb-9"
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
              className="group cursor-pointer inline-flex items-center gap-2 rounded-full bg-[#C18B58] hover:bg-[#AA7345] px-8 py-4 text-sm font-semibold text-white shadow-lg shadow-[#C18B58]/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] focus-visible:ring-offset-2 focus-visible:ring-offset-[#120D0A]"
            >
              <span>{tr("Start Your Family Story")}</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </MagneticButton>
        </motion.div>

        {/* Reel Progress Pips (Comfortable 44px touch targets) */}
        <div className="mt-10 flex items-center justify-center gap-1">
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
