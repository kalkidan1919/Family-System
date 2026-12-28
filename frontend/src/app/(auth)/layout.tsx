"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, GitFork, MessageSquare, Mic, Sparkles } from "lucide-react";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

const AUTH_SHOWCASE_SLIDES = [
  {
    id: "heritage",
    src: "/assets/images/auth-family-split.jpeg",
    alt: "Ethiopian family sharing cherished memories together",
    label: "Family Stories",
    title: "Every Family Has a Story Worth Preserving.",
    caption: "Connect generations and pass down living oral history inside one private digital sanctuary.",
    icon: Mic,
  },
  {
    id: "tree",
    src: "/assets/images/hero-family.jpeg",
    alt: "Three generations of an Ethiopian family laughing together at home",
    label: "Lineage Tree",
    title: "Map Roots Across Generations & Borders.",
    caption: "Link parents, spouses, uncles, and aunts in both English and Amharic across unlimited depths.",
    icon: GitFork,
  },
  {
    id: "circle",
    src: "/assets/images/heritage-coffee.jpeg",
    alt: "Traditional Ethiopian coffee gathering celebrating together",
    label: "Family Circle",
    title: "One Private Home for Every Celebration.",
    caption: "Coordinate Meskel, weddings, and Sunday moments in your private group chat with QR photo vaults.",
    icon: MessageSquare,
  },
];

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % AUTH_SHOWCASE_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  const activeSlide = AUTH_SHOWCASE_SLIDES[slideIdx];
  const SlideIcon = activeSlide.icon;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-[#F6F1E9] dark:bg-[#0B0B0D] transition-colors">
        {/* LEFT COLUMN: Fixed, Non-Scrolling Interactive Showcase (Desktop Only) */}
        <aside className="hidden lg:flex lg:w-1/2 lg:h-screen relative bg-[#18120D] overflow-hidden items-end p-10 xl:p-12 shrink-0 select-none">
          <div className="absolute inset-0 z-0 overflow-hidden">
            <AnimatePresence mode="sync">
              <motion.div
                key={activeSlide.src}
                initial={{ opacity: 0, scale: shouldReduceMotion ? 1 : 1.06 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0"
              >
                <Image
                  src={activeSlide.src}
                  alt={activeSlide.alt}
                  fill
                  priority
                  sizes="50vw"
                  className="object-cover object-top"
                />
              </motion.div>
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0906]/95 via-[#0D0906]/45 to-[#0D0906]/25" />
            <motion.div
              animate={
                shouldReduceMotion
                  ? undefined
                  : { scale: [1, 1.08, 1], opacity: [0.18, 0.28, 0.18] }
              }
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none -top-24 -right-24 absolute w-96 h-96 rounded-full bg-[#C18B58]/30 blur-3xl"
            />
          </div>

          <div className="relative z-10 w-full max-w-lg space-y-5 text-white">
            {/* Brand Badge */}
            <Link href="/" className="group inline-flex items-center space-x-3">
              <KinKeepLogoMark className="w-10 h-10 transition-transform duration-300 group-hover:rotate-6" />
              <span className="font-serif font-bold text-3xl tracking-tight text-white group-hover:text-[#E4BD88] transition-colors">
                KinKeep
              </span>
            </Link>

            {/* Interactive Slide Picker Pills */}
            <div className="flex flex-wrap gap-2">
              {AUTH_SHOWCASE_SLIDES.map((s, i) => {
                const Icon = s.icon;
                const active = i === slideIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(i)}
                    className={`cursor-pointer inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border transition-all ${
                      active
                        ? "bg-[#C18B58] text-white border-[#E4BD88] shadow-md"
                        : "bg-black/45 text-white/80 border-white/20 hover:bg-black/65 hover:text-white"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{tr(s.label)}</span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeSlide.id}
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-2.5"
              >
                <div className="inline-flex items-center space-x-2 text-[11px] uppercase tracking-widest text-[#E4BD88] font-semibold">
                  <SlideIcon className="w-3.5 h-3.5" />
                  <span>{tr(activeSlide.label)}</span>
                </div>
                <h2 className="font-serif text-3xl xl:text-4xl font-normal leading-tight text-balance">
                  {tr(activeSlide.title)}
                </h2>
                <p className="text-sm text-[#F6F1E9]/90 leading-relaxed font-light">
                  {tr(activeSlide.caption)}
                </p>
              </motion.div>
            </AnimatePresence>

            <div className="pt-4 border-t border-white/20 text-xs text-[#EAE3D6]/75 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#E4BD88]" />
                <span>{tr("Privately hosted & tenant isolated")}</span>
              </span>
              <span className="italic font-serif">{tr("Made for families everywhere")}</span>
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN: Independently Scrollable Interactive Auth Form */}
        <div className="flex-1 lg:h-screen lg:overflow-y-auto overscroll-contain relative flex flex-col px-4 sm:px-6 lg:px-12 pb-12">
          <div className="pointer-events-none fixed lg:absolute top-0 right-0 h-72 w-72 rounded-full bg-[#C18B58]/10 blur-3xl dark:bg-[#C18B58]/15" />

          {/* Sticky Clean Arrow-Only Home Link + Theme/Language Bar */}
          <div className="sticky top-0 z-20 pt-4 pb-3 bg-[#F6F1E9]/85 dark:bg-[#0B0B0D]/85 backdrop-blur-md flex items-center justify-between gap-3">
            <Link
              href="/"
              aria-label={tr("Back to Home")}
              title={tr("Back to Home")}
              className="group inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#EAE3D6] dark:border-[#242429] bg-white/90 dark:bg-[#141417]/90 backdrop-blur-md text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] hover:text-[#C18B58] dark:hover:text-[#E4BD88] shadow-sm transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
            >
              <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
            </Link>
            <PreferenceControls compact />
          </div>

          <div className="flex-1 flex items-center justify-center py-4">
            <div className="w-full sm:max-w-md relative z-10">{children}</div>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
