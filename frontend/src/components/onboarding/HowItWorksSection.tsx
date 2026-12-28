"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import { GitFork, Lock, Mic, QrCode, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { KinshipNodeMicroGraph } from "./KinshipNodeMicroGraph";
import { EventQrScanVaultDemo } from "./EventQrScanVaultDemo";

const WORKFLOW_STEPS = [
  {
    id: "space",
    title: "Create Private Space",
    caption: "Choose Private invite-only or Discoverable with owner approval.",
    highlight: "Private invite-only · Ethiopia",
    image: "/assets/onboarding/step-create-space.jpg",
    alt: "Young Ethiopian couple setting up their private family workspace at a sunny wooden table",
    icon: ShieldCheck,
  },
  {
    id: "roots",
    title: "Map Roots & Voices",
    caption: "Connect every generation and record elder voice memoirs.",
    highlight: "Parents · Spouses · Uncles · Aunts",
    image: "/assets/images/feature-family-stories.jpeg",
    alt: "Ethiopian grandmother sharing oral history directly with her smiling granddaughter",
    icon: GitFork,
  },
  {
    id: "celebrate",
    title: "Celebrate with QR",
    caption: "Sync Ethiopian & Gregorian dates and scan table QR codes to upload.",
    highlight: "Gregorian ⇄ Ethiopian · Scan to Upload",
    image: "/assets/images/final-cta-family.jpeg",
    alt: "Three generations of an Ethiopian family walking joyfully together along a sunlit garden path",
    icon: QrCode,
  },
];

export function HowItWorksSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const currentStep = WORKFLOW_STEPS[activeIdx];
  const CurrentIcon = currentStep.icon;

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="bg-white dark:bg-[#111115] py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center border-t border-[#EAE3D6] dark:border-[#242429] scroll-mt-16 overflow-hidden"
    >
      <motion.div
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 34, scale: 0.96 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.16 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
      >
        <div className="max-w-xl mb-5">
          <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-[#181716] dark:text-[#FAFAFA] text-balance">
            {tr("Three steps from gathering to archive.")}
          </h2>
        </div>

        {/* Authored Interactive Split Stage (Dynamic Photo + Live Step Overlay per Step) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
          {/* Left: Interactive Step Selector */}
          <div className="lg:col-span-5 space-y-2.5">
            {WORKFLOW_STEPS.map((step, idx) => {
              const Icon = step.icon;
              const active = idx === activeIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-pressed={active}
                  className={`group w-full cursor-pointer rounded-2xl border p-3.5 sm:p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                    active
                      ? "bg-[#FAF5EE] dark:bg-[#1B1712] border-[#C18B58] shadow-sm"
                      : "bg-[#FAF9F6] dark:bg-[#16161B] border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58]/50"
                  }`}
                >
                  <div className="flex items-start gap-3.5 transition-transform duration-200 group-hover:translate-x-1">
                    <span
                      className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        active
                          ? "bg-[#C18B58] text-white"
                          : "bg-white dark:bg-[#1E1E24] text-[#C18B58] border border-[#EAE3D6] dark:border-[#2D2D34]"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-serif text-base sm:text-lg font-bold text-[#181716] dark:text-[#FAFAFA]">
                        {tr(step.title)}
                      </h3>
                      <p className="mt-0.5 text-xs sm:text-[13px] text-[#5F574D] dark:text-[#A4A4B0] leading-relaxed">
                        {tr(step.caption)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Dedicated Changing Scene per Selected Step */}
          <div className="lg:col-span-7">
            <div className="relative aspect-[16/9] max-h-[305px] w-full rounded-3xl overflow-hidden border border-[#E4DDD0] dark:border-[#2D2D34] bg-[#18120D] shadow-[0_24px_64px_rgba(24,23,22,0.1)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.5)]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentStep.id}
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0"
                >
                  <Image
                    src={currentStep.image}
                    alt={currentStep.alt}
                    fill
                    sizes="(max-width: 1024px) 100vw, 700px"
                    className="object-cover object-top"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                </motion.div>
              </AnimatePresence>

              {/* Animated Bottom Workflow Pill */}
              <div className="absolute bottom-4 left-4 right-4 z-10">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep.id}
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="rounded-2xl bg-black/70 backdrop-blur-md border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-white"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-xl bg-[#C18B58] text-white flex items-center justify-center shrink-0">
                        <CurrentIcon className="w-4 h-4" />
                      </span>
                      <div>
                        <p className="font-serif text-xs sm:text-sm font-semibold">
                          {tr(currentStep.title)}
                        </p>
                        <p className="text-[11px] text-[#EADBC8]">
                          {tr(currentStep.highlight)}
                        </p>
                      </div>
                    </div>

                    {currentStep.id === "space" && (
                      <Lock className="w-4 h-4 text-[#E4BD88] shrink-0" />
                    )}
                    {currentStep.id === "roots" && (
                      <Mic className="w-4 h-4 text-[#E4BD88] shrink-0" />
                    )}
                    {currentStep.id === "celebrate" && (
                      <QrCode className="w-4 h-4 text-[#E4BD88] shrink-0" />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* Always-Visible Interactive Feature Micro-Demos (Kinship Graph + QR Scan-to-Vault) */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <KinshipNodeMicroGraph />
          <EventQrScanVaultDemo />
        </div>
      </motion.div>
    </section>
  );
}
