"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { MotionConfig, motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { FramerHeroCanvas } from "@/components/onboarding/FramerHeroCanvas";
import { WordRibbon } from "@/components/onboarding/WordRibbon";
import { EraTimelineSection } from "@/components/onboarding/EraTimelineSection";
import { HowItWorksSection } from "@/components/onboarding/HowItWorksSection";
import { KinshipShowcaseSection } from "@/components/onboarding/KinshipShowcaseSection";
import { EventQrVaultSection } from "@/components/onboarding/EventQrVaultSection";
import { InteractiveDashboardStage } from "@/components/onboarding/InteractiveDashboardStage";
import { BubblyMomentsSection } from "@/components/onboarding/BubblyMomentsSection";
import { ScrollHairline } from "@/components/onboarding/ScrollHairline";
import { MagneticButton } from "@/components/onboarding/MagneticButton";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/services/api";

const UniverseGalaxy3D = dynamic(
  () => import("@/components/onboarding/UniverseGalaxy3D").then((m) => m.UniverseGalaxy3D),
  {
    ssr: false,
    loading: () => (
      <section id="features" className="bg-[#120D09] py-24 sm:py-32 scroll-mt-16">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <div className="h-[540px] rounded-3xl border border-[#C18B58]/25 bg-[#0F0B08] animate-pulse" />
        </div>
      </section>
    ),
  }
);

interface LivePlan {
  id?: string;
  name: string;
  slug: string;
  tagline?: string;
  price_etb: string | number;
  price_usd: string | number;
  billing_interval?: string;
  storage_limit_gb: number;
  member_limit: number;
  badge?: string;
  features?: Record<string, boolean>;
}

const FALLBACK_PLANS: LivePlan[] = [
  {
    name: "Free Heritage",
    slug: "free-heritage",
    tagline: "For small immediate households.",
    price_etb: "0.00",
    price_usd: "0.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: 1,
    member_limit: 5,
    badge: "Free Forever",
    features: {
      genealogy_tree: true,
      audio_recording: true,
      qr_uploads: false,
      high_res_export: false,
    },
  },
  {
    name: "Family Roots",
    slug: "family-roots",
    tagline: "Extended Ethiopian families across diaspora.",
    price_etb: "350.00",
    price_usd: "5.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: 25,
    member_limit: 25,
    badge: "Most Popular",
    features: {
      genealogy_tree: true,
      audio_recording: true,
      qr_uploads: true,
      high_res_export: true,
    },
  },
  {
    name: "Dynasty Legacy",
    slug: "dynasty-legacy",
    tagline: "Large clans and multi-generational lineages.",
    price_etb: "850.00",
    price_usd: "12.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: 100,
    member_limit: 100,
    badge: "Extended family",
    features: {
      genealogy_tree: true,
      audio_recording: true,
      qr_uploads: true,
      high_res_export: true,
    },
  },
  {
    name: "Ancestral Archive",
    slug: "ancestral-archive",
    tagline: "Institutional storage for global family federations.",
    price_etb: "1800.00",
    price_usd: "25.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: 1024,
    member_limit: 500,
    badge: "Enterprise",
    features: {
      genealogy_tree: true,
      audio_recording: true,
      qr_uploads: true,
      high_res_export: true,
    },
  },
];

const FEATURE_LABELS: Record<string, string> = {
  genealogy_tree: "Multi-gen Family Tree",
  audio_recording: "Elder Audio Memoirs",
  qr_uploads: "Event QR Uploads",
  high_res_export: "ZIP & High-Res Exports",
  priority_support: "Priority Support",
  dedicated_archivist: "Archive Assistance",
};

export default function OnboardingLandingPage() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [plans, setPlans] = useState<LivePlan[]>(FALLBACK_PLANS);
  const pricingRef = useRef<HTMLElement | null>(null);
  const closingRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress: pricingProgress } = useScroll({
    target: pricingRef,
    offset: ["start end", "center center"],
  });
  const pricingY = useTransform(pricingProgress, [0, 1], [32, 0]);
  const pricingOpacity = useTransform(pricingProgress, [0, 0.7], [0.55, 1]);

  const { scrollYProgress: closingProgress } = useScroll({
    target: closingRef,
    offset: ["start end", "end end"],
  });
  const closingBgScale = useTransform(closingProgress, [0, 1], [1.1, 1]);

  useEffect(() => {
    let active = true;
    apiRequest<LivePlan[]>("/api/v1/subscriptions/plans/").then((res) => {
      if (active && res.success && Array.isArray(res.data) && res.data.length > 0) {
        setPlans(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const gridColsClass =
    plans.length >= 4
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : plans.length === 2
      ? "grid-cols-1 md:grid-cols-2"
      : "grid-cols-1 md:grid-cols-3";

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#181716] dark:text-[#FAFAFA] overflow-x-clip">
        <Navbar />
        <ScrollHairline />

        {/* 1. AUTO-PLAYING REEL COSMIC HERO (#hero -> Home) */}
        <FramerHeroCanvas />
        <WordRibbon />

        {/* 2. ETHIOPIAN HERITAGE GALAXY & EXPANDABLE FEATURE PLANETS (#features -> Features) */}
        <UniverseGalaxy3D />

        {/* 3. INTERACTIVE ETHIOPIAN ERA FLIP-TIMELINE (1950s -> 1970s -> Today) */}
        <EraTimelineSection />

        {/* 4. VISUAL HOW IT WORKS JOURNEY (#how-it-works -> Steps) */}
        <HowItWorksSection />

        {/* 5. DEEP 2-SCROLL INTERACTIVE KINSHIP CONSTELLATION (#kinship-graph -> Kinship) */}
        <KinshipShowcaseSection />

        {/* 6. DEDICATED SPACIOUS EVENT QR SCAN-TO-VAULT FLOW (#qr-vault -> QR Vault) */}
        <EventQrVaultSection />

        {/* 7. SCROLL-SLIDING LIVING MOMENTS (#heritage -> Moments) */}
        <BubblyMomentsSection />

        {/* 6. LAST FEATURE SHOWCASE: REAL WORKSPACE DASHBOARD SCREENSHOT */}
        <InteractiveDashboardStage />

        {/* 7. COMPACT 4-COLUMN PLANS & STORAGE (#pricing -> Pricing) */}
        <section
          id="pricing"
          ref={pricingRef}
          className="bg-white dark:bg-[#111115] py-10 sm:py-14 min-h-[calc(100vh-4rem)] flex items-center border-t border-[#EAE3D6] dark:border-[#242429] scroll-mt-16"
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 32, scale: 0.96 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: false, amount: 0.14 }}
            transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
            style={shouldReduceMotion ? undefined : { y: pricingY, opacity: pricingOpacity }}
            className="max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
          >
            <div className="max-w-2xl mb-7">
              <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-[#181716] dark:text-[#FAFAFA] text-balance">
                {tr("Room for every chapter of your story.")}
              </h2>
            </div>

            <div className={`grid ${gridColsClass} gap-4 items-stretch`}>
              {plans.map((plan, idx) => {
                const isPopular = Boolean(plan.badge?.toLowerCase().includes("popular"));
                const isFree = Number(plan.price_etb) === 0;
                const priceLabel = isFree
                  ? tr("Free")
                  : `${Number(plan.price_etb).toLocaleString()} ETB`;
                const featureRows = Object.entries(plan.features || {}).slice(0, 4);

                return (
                  <motion.div
                    key={plan.slug}
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 24, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: false, amount: 0.15 }}
                    transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1], delay: idx * 0.05 }}
                    whileHover={shouldReduceMotion ? undefined : { y: -6 }}
                    onMouseMove={(e) => {
                      const area = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty("--mx", `${e.clientX - area.left}px`);
                      e.currentTarget.style.setProperty("--my", `${e.clientY - area.top}px`);
                    }}
                    className={`kk-spot rounded-2xl p-5 flex flex-col justify-between transition-colors ${
                      isPopular
                        ? "bg-[#FAF5EE] dark:bg-[#1E1914] border-2 border-[#C18B58] shadow-md"
                        : "bg-[#FAF9F6] dark:bg-[#16161B] border border-[#E4DDD0] dark:border-[#242429] hover:border-[#C18B58]/50"
                    }`}
                  >
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.18em] text-brand-ink font-semibold mb-1.5">
                        {plan.badge ? tr(plan.badge) : tr("HERITAGE PLAN")}
                      </p>
                      <h3 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA]">
                        {tr(plan.name)}
                      </h3>
                      <p className="text-[12px] text-[#6B6357] dark:text-[#9898A4] mt-0.5 mb-3.5 min-h-[28px] leading-snug">
                        {plan.tagline ? tr(plan.tagline) : ""}
                      </p>

                      <div className="flex items-baseline gap-1 pb-3.5 border-b border-[#E4DDD0] dark:border-[#242429]">
                        <span className="font-serif text-2xl font-bold tabular-nums text-[#181716] dark:text-[#FAFAFA]">
                          {priceLabel}
                        </span>
                        {!isFree && (
                          <span className="text-[12px] text-[#6B6357] dark:text-[#9898A4]">
                            / {plan.billing_interval === "ANNUAL" ? tr("year") : tr("month")}
                          </span>
                        )}
                      </div>

                      <div className="mt-3.5 space-y-2 text-[12px]">
                        <div className="flex justify-between">
                          <span className="text-[#6B6357] dark:text-[#9898A4]">{tr("Storage")}</span>
                          <span className="font-semibold tabular-nums text-[#181716] dark:text-[#FAFAFA]">
                            {plan.storage_limit_gb} GB
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6B6357] dark:text-[#9898A4]">{tr("Members")}</span>
                          <span className="font-semibold tabular-nums text-[#181716] dark:text-[#FAFAFA]">
                            {tr("Up to")} {plan.member_limit}
                          </span>
                        </div>
                        {featureRows.map(([k, enabled]) => (
                          <div key={k} className="flex items-center justify-between gap-1.5">
                            <span
                              className={`truncate ${
                                enabled
                                  ? "text-[#4D4740] dark:text-[#D4D4DC]"
                                  : "text-faint dark:text-[#9898A4]"
                              }`}
                            >
                              {tr(FEATURE_LABELS[k] || k.replace(/_/g, " "))}
                            </span>
                            {enabled ? (
                              <Check className="w-3 h-3 text-[#3F6B4C] dark:text-[#7BC894] shrink-0" />
                            ) : (
                              <X className="w-3 h-3 text-faint shrink-0" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <Link
                      href="/register"
                      className={`relative mt-5 block rounded-lg px-4 py-2 text-center text-xs font-semibold transition-colors ${
                        isPopular
                          ? "bg-brand text-white hover:bg-brand-dark"
                          : "border border-[#D5C9B8] hover:border-[#C18B58] dark:border-[#34343C]"
                      }`}
                    >
                      {isFree ? tr("Start free") : tr("Get started")}
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        </section>

        {/* 6. CLOSING GOLDEN-HOUR HORIZON CTA (Single Focused Entry) */}
        <section
          id="begin"
          ref={closingRef}
          className="relative min-h-[380px] flex items-center overflow-hidden scroll-mt-16"
        >
          <motion.div
            style={shouldReduceMotion ? undefined : { scale: closingBgScale }}
            className="absolute inset-0 z-0 will-change-transform"
          >
            <Image
              src="/assets/onboarding/closing-horizon-family.jpg"
              alt="Three generations of an Ethiopian family walking hand in hand across sunlit highlands"
              fill
              sizes="100vw"
              className="object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0907]/85 via-[#0B0907]/50 to-transparent" />
          </motion.div>

          <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-14 sm:py-16 w-full">
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 28, scale: 0.96 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: false, amount: 0.2 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-lg space-y-5"
            >
              <h2 className="font-serif text-3xl sm:text-4xl lg:text-[2.85rem] font-normal text-white leading-[1.08]">
                {tr("Keep What Matters.")}
              </h2>
              <div>
                <MagneticButton>
                  <Link
                    href="/register"
                    className="group inline-flex items-center gap-2 rounded-full bg-brand hover:bg-brand-dark px-8 py-3.5 text-sm font-semibold text-white shadow-lg transition-all"
                  >
                    <span>{tr("Create Family Space")}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                </MagneticButton>
              </div>
            </motion.div>
          </div>
        </section>

        <Footer />
      </div>
    </MotionConfig>
  );
}
