"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Heart,
  Mic,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { RevealOnScroll } from "@/components/common/RevealOnScroll";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/services/api";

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
    tagline: "Living memory preservation for small immediate households.",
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
      priority_support: false,
    },
  },
  {
    name: "Family Roots",
    slug: "family-roots",
    tagline: "Our most popular tier for extended Ethiopian families across the diaspora.",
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
      priority_support: false,
    },
  },
  {
    name: "Dynasty Legacy",
    slug: "dynasty-legacy",
    tagline: "Full archival preservation for large clans and multi-generational lineages.",
    price_etb: "850.00",
    price_usd: "12.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: 100,
    member_limit: 100,
    badge: "Clan Archive",
    features: {
      genealogy_tree: true,
      audio_recording: true,
      qr_uploads: true,
      high_res_export: true,
      priority_support: true,
    },
  },
];

const FEATURE_LABELS: Record<string, string> = {
  genealogy_tree: "Multi-generational Family Tree",
  audio_recording: "Elder Oral Audio Memoirs",
  qr_uploads: "Event QR Guest Photo Uploads",
  high_res_export: "Full ZIP Archive & High-Res Exports",
  priority_support: "Priority Family Support",
  dedicated_archivist: "Dedicated Archive Assistance",
};

export default function LandingPage() {
  const { t, tr } = useLanguage();
  const [activeStep, setActiveStep] = useState(0);
  const [activeGeneration, setActiveGeneration] = useState(0);
  const [pricingCurrency, setPricingCurrency] = useState<"ETB" | "USD">("ETB");
  const [plans, setPlans] = useState<LivePlan[]>(FALLBACK_PLANS);
  const landingPlansScrollerRef = useRef<HTMLDivElement | null>(null);

  const generationLenses = [
    {
      role: "Elders & Grandparents",
      tag: "Voice & Wisdom",
      headline: "Record spoken blessings, recipes, and family history before they fade.",
      detail: "Preserve voice memoirs and elders' stories in Amharic or English so grandchildren always hear their real voices.",
      actionLabel: "Record elder stories",
      actionHref: "/register",
      icon: Mic,
    },
    {
      role: "Parents & Uncles/Aunts",
      tag: "Roots & Lineage",
      headline: "Map every branch clearly across parents, spouses, aunts, and cousins.",
      detail: "Build a bilingual family tree with accurate bidirectional links, birthdates, and verified household roles.",
      actionLabel: "Explore the family tree",
      actionHref: "#features",
      icon: GitFork,
    },
    {
      role: "Youth & Children",
      tag: "Celebrations & QR",
      headline: "Turn weddings, graduations, and holidays into one shared album.",
      detail: "Scan an event QR code to contribute photos instantly while Ethiopian and Gregorian dates stay synchronized.",
      actionLabel: "See events & QR",
      actionHref: "#how-it-works",
      icon: QrCode,
    },
    {
      role: "Global Diaspora",
      tag: "Private Connection",
      headline: "Stay close from Addis Ababa to Washington, London, or Toronto.",
      detail: "Share milestones inside an invite-only family vault with admin approval and full archive control.",
      actionLabel: "View privacy & plans",
      actionHref: "#pricing",
      icon: ShieldCheck,
    },
  ];

  const scrollLandingPlans = (dir: "left" | "right") => {
    landingPlansScrollerRef.current?.scrollBy({
      left: dir === "left" ? -380 : 380,
      behavior: "smooth",
    });
  };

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

  const steps = [
    {
      num: "01",
      title: "Create Your Family",
      desc: "Start with yourself. Add the people and places that are part of your story.",
      previewBadge: "Private Ethiopian Heritage Vault",
      previewTitle: "Rooted in Gondar & Addis Ababa",
      previewMeta: "Strict Private or Invite-Only · Bilingual EN & አማርኛ",
      icon: GitFork,
    },
    {
      num: "02",
      title: "Invite Relatives",
      desc: "Bring your family together, across cities, countries, and generations.",
      previewBadge: "Role-Based Stewardship",
      previewTitle: "Invite Parents, Aunts, Uncles & Elders",
      previewMeta: "Bidirectional Tree Linking · Verified Family Invites",
      icon: Users,
    },
    {
      num: "03",
      title: "Preserve Memories",
      desc: "Save a photograph. Record a story. Keep a little more of what matters.",
      previewBadge: "Events, Audio & QR Vault",
      previewTitle: "Scan Event QR Codes & Record Elder Voices",
      previewMeta: "Ethiopian & Gregorian Dates · Lifetime ZIP Backup",
      icon: Camera,
    },
  ];

  const displayPlans = plans;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] overflow-x-hidden">
      <Navbar />

      {/* 1. HERO SECTION */}
      <section className="relative min-h-[680px] lg:min-h-[760px] flex flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image
            src="/assets/images/hero-family.jpeg"
            alt="Ethiopian multi-generational family sharing a warm moment at home"
            fill
            priority
            className="object-cover object-center animate-kk-kenburns"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/30" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-[#C18B58]/20 blur-3xl pointer-events-none" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 pt-20 sm:pt-28 pb-12 w-full">
          <div className="max-w-2xl">
            <div className="animate-kk-fade-up inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 backdrop-blur-md px-3.5 py-1.5 text-[11px] uppercase tracking-[0.2em] text-[#FAF5EE] font-medium mb-6 hover:bg-white/15 transition-colors">
              <Sparkles className="w-3.5 h-3.5 text-[#E4BD88]" />
              <span>{tr("OUR ROOTS. OUR PEOPLE. OUR FOREVER.")}</span>
            </div>

            <h1
              style={{ animationDelay: "90ms" }}
              className="animate-kk-fade-up font-serif text-5xl sm:text-6xl lg:text-7xl font-normal text-white leading-[1.06] mb-6"
            >
              {tr("Every Family Has a Story.")}
            </h1>

            <p
              style={{ animationDelay: "180ms" }}
              className="animate-kk-fade-up text-base sm:text-lg text-[#F6F1E9]/90 max-w-xl font-light leading-relaxed mb-8"
            >
              {tr("Preserve your family tree, your precious memories, and the heritage that makes you who you are. One home for every generation.")}
            </p>

            <div
              style={{ animationDelay: "260ms" }}
              className="animate-kk-fade-up flex flex-wrap items-center gap-4"
            >
              <Link
                href="/register"
                className="group inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-sm font-semibold text-white bg-[#C18B58] hover:bg-[#b07d4b] shadow-lg shadow-[#C18B58]/25 hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
              >
                <span>{tr("Start Your Family Story")}</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>

              <Link
                href="#features"
                className="group inline-flex items-center justify-center gap-1.5 px-5 py-3.5 rounded-xl text-sm font-medium text-white/95 border border-white/25 bg-white/10 hover:bg-white/20 backdrop-blur-sm hover:-translate-y-0.5 transition-all duration-200"
              >
                <span>{tr("Explore KinKeep")}</span>
                <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 pb-8 w-full flex flex-wrap items-center justify-between gap-4">
          <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.25em] text-white/65 font-medium">
            {tr("THE STORIES WE KEEP BECOME THE LEGACY WE LEAVE.")}
          </p>
          <a
            href="#generations"
            className="group inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 backdrop-blur-sm px-4 py-1.5 text-[11px] font-medium text-white/90 hover:-translate-y-0.5 transition-all duration-200"
          >
            <span>{tr("Scroll to explore")}</span>
            <ChevronDown className="w-3.5 h-3.5 animate-bounce motion-reduce:animate-none transition-transform group-hover:translate-y-0.5" />
          </a>
        </div>
      </section>

      {/* 2. TRUST / INTERACTIVE GENERATIONS STATEMENT */}
      <section id="generations" className="bg-[#F6F1E9] dark:bg-[#0B0B0D] py-20 sm:py-24 scroll-mt-16">
        <RevealOnScroll className="max-w-5xl mx-auto px-6">
          <div className="text-center">
            <h2 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal tracking-tight">
              {tr("Different generations. One belonging.")}
            </h2>
            <p className="text-sm sm:text-base text-[#5A5A5A] dark:text-[#A1A1AA] max-w-2xl mx-auto mt-4 leading-relaxed font-light">
              {tr("From the stories of our elders to the first steps of our children, KinKeep keeps your family connected—to each other, to your roots, and to what comes next.")}
            </p>
            <div className="w-20 h-[2px] bg-gradient-to-r from-transparent via-[#C18B58] to-transparent mx-auto mt-7 mb-9" />
          </div>

          {/* Interactive People & Generation Selector */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mb-6" role="tablist" aria-label={tr("Choose a generation perspective")}>
            {generationLenses.map((lens, idx) => {
              const Icon = lens.icon;
              const isSelected = activeGeneration === idx;
              return (
                <button
                  key={lens.role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveGeneration(idx)}
                  onMouseEnter={() => setActiveGeneration(idx)}
                  className={`group inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium border transition-all duration-200 ${
                    isSelected
                      ? "bg-[#C18B58] text-white border-[#C18B58] shadow-md shadow-[#C18B58]/20 -translate-y-0.5"
                      : "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#E4E4E7] border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58]/60 hover:-translate-y-0.5"
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110 ${isSelected ? "text-white" : "text-[#C18B58]"}`} />
                  <span>{tr(lens.role)}</span>
                </button>
              );
            })}
          </div>

          {(() => {
            const currentLens = generationLenses[activeGeneration] || generationLenses[0];
            const ActiveIcon = currentLens.icon;
            return (
              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/90 dark:bg-[#141417]/95 p-6 sm:p-8 shadow-[0_8px_30px_rgba(24,23,22,0.05)] dark:shadow-none transition-all duration-300">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="flex items-start gap-4 text-left">
                    <div className="w-12 h-12 rounded-2xl bg-[#FAF5EE] dark:bg-[#1E1E24] border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-center text-[#C18B58] shrink-0">
                      <ActiveIcon className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] font-semibold text-[#C18B58]">
                        <Heart className="w-3 h-3" />
                        <span>{tr(currentLens.tag)}</span>
                      </div>
                      <h3 className="font-serif text-xl sm:text-2xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal leading-snug">
                        {tr(currentLens.headline)}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] font-light leading-relaxed max-w-2xl">
                        {tr(currentLens.detail)}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={currentLens.actionHref}
                    className="group shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FAF5EE] dark:bg-[#1C1C22] hover:bg-[#C18B58] text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-white border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58] px-4 py-2.5 text-xs font-semibold transition-all duration-200"
                  >
                    <span>{tr(currentLens.actionLabel)}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            );
          })()}
        </RevealOnScroll>
      </section>

      {/* 3. FOUR CORE FEATURES */}
      <section id="features" className="bg-[#F6F1E9] dark:bg-[#0B0B0D] pb-24 sm:pb-32">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <RevealOnScroll className="mb-10">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#C18B58] font-semibold mb-2">
              {tr("A HOME FOR EVERYTHING THAT MATTERS")}
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal mb-2">
              {tr("Keep your family close. Keep your history closer.")}
            </h2>
            <p className="text-sm sm:text-base text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
              {tr("Thoughtful tools for the people, memories, and traditions you never want to lose.")}
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                img: "/assets/images/feature-family-tree.jpeg",
                alt: "Grandfather and child exploring family photo album",
                title: "Family Tree",
                desc: "Connect generations and discover the branches of your family.",
                icon: GitFork,
              },
              {
                img: "/assets/images/feature-memory-archive.jpeg",
                alt: "Vintage sepia Ethiopian photographs and letters preserved",
                title: "Memory Archive",
                desc: "A beautiful home for photos, videos, and treasured moments.",
                icon: Camera,
              },
              {
                img: "/assets/images/feature-family-stories.jpeg",
                alt: "Grandmother and granddaughter sharing oral stories",
                title: "Family Stories",
                desc: "Keep the voices, recipes, and wisdom that make you, you.",
                icon: Mic,
              },
              {
                img: "/assets/images/feature-events-qr.jpeg",
                alt: "Ethiopian family wedding and cultural celebration",
                title: "Events & QR Uploads",
                desc: "Gather together. Let everyone scan, share, and remember.",
                icon: QrCode,
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <RevealOnScroll key={item.title} delayMs={idx * 90}>
                  <div className="h-full bg-white dark:bg-[#141417] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.04)] border border-[#EAE3D6] dark:border-[#242429] flex flex-col group hover:-translate-y-1.5 hover:shadow-[0_14px_30px_rgba(193,139,88,0.14)] hover:border-[#C18B58]/50 transition-all duration-300">
                    <div className="aspect-[4/3] relative w-full overflow-hidden bg-[#EAE3D6] dark:bg-[#1C1C22]">
                      <Image
                        src={item.img}
                        alt={item.alt}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <span className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-white/90 dark:bg-[#141417]/90 backdrop-blur-sm border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-center text-[#C18B58] shadow-sm group-hover-kk-wiggle">
                        <Icon className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="p-6 flex flex-col flex-1 justify-between">
                      <div>
                        <h3 className="font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-2 group-hover:text-[#C18B58] transition-colors">
                          {tr(item.title)}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed mb-6 font-light">
                          {tr(item.desc)}
                        </p>
                      </div>
                      <Link
                        href="/register"
                        className="inline-flex items-center text-xs font-semibold text-[#2B2B2B] dark:text-[#E4BD88] group-hover:text-[#C18B58] transition-colors"
                      >
                        <span>{tr("Explore feature")}</span>
                        <ArrowUpRight className="ml-1 w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </Link>
                    </div>
                  </div>
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. INTERACTIVE HOW IT WORKS */}
      <section
        id="how-it-works"
        className="bg-white dark:bg-[#141417] py-24 sm:py-32 border-y border-[#EAE3D6] dark:border-[#242429]"
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <RevealOnScroll className="mb-14 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.25em] text-[#C18B58] font-semibold mb-2">
                {tr("YOUR LEGACY STARTS HERE")}
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal">
                {tr("Three simple steps. Generations of meaning.")}
              </h2>
            </div>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Click any step below to preview how your family space comes alive.")}
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-4">
              {steps.map((s, idx) => {
                const isSelected = activeStep === idx;
                const Icon = s.icon;
                return (
                  <RevealOnScroll key={s.num} delayMs={idx * 90}>
                    <button
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      onMouseEnter={() => setActiveStep(idx)}
                      className={`group w-full text-left p-5 rounded-2xl border transition-all duration-200 flex items-start gap-4 ${
                        isSelected
                          ? "bg-[#FAF5EE] dark:bg-[#221C16] border-[#C18B58] shadow-md -translate-y-0.5"
                          : "bg-[#FAF8F5] dark:bg-[#1A1A1F] border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58]/50"
                      }`}
                    >
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center font-serif text-sm font-bold shrink-0 transition-all duration-200 ${
                          isSelected
                            ? "bg-[#C18B58] text-white scale-105"
                            : "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] border border-[#D5C9B8] dark:border-[#34343C] group-hover-kk-wiggle"
                        }`}
                      >
                        {s.num}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-lg sm:text-xl font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {tr(s.title)}
                          </h3>
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isSelected ? "text-[#C18B58]" : "text-[#A89F91]"
                            }`}
                          />
                        </div>
                        <p className="mt-1 text-sm text-[#5A5A5A] dark:text-[#A1A1AA] font-light leading-relaxed">
                          {tr(s.desc)}
                        </p>
                      </div>
                    </button>
                  </RevealOnScroll>
                );
              })}
            </div>

            <RevealOnScroll direction="right" className="lg:col-span-5">
              {(() => {
                const current = steps[activeStep];
                const ActiveIcon = current.icon;
                return (
                  <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#F6F1E9] dark:bg-[#1A1A1F] p-8 shadow-sm space-y-6 transition-all duration-300">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-[#242429] border border-[#EAE3D6] dark:border-[#34343C] px-3 py-1 text-[11px] font-semibold text-[#C18B58]">
                        <ActiveIcon className="w-3.5 h-3.5" />
                        <span>{tr(current.previewBadge)}</span>
                      </span>
                      <span className="font-serif text-2xl font-bold text-[#C18B58]/50">
                        {current.num}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-serif text-2xl font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr(current.previewTitle)}
                      </h4>
                      <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                        {tr(current.previewMeta)}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-between">
                      <div className="flex gap-1.5">
                        {steps.map((_, i) => (
                          <span
                            key={i}
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                              activeStep === i ? "w-6 bg-[#C18B58]" : "w-2 bg-[#D5C9B8] dark:bg-[#34343C]"
                            }`}
                          />
                        ))}
                      </div>
                      <Link
                        href="/register"
                        className="group inline-flex items-center gap-1.5 text-xs font-semibold text-[#C18B58] hover:underline"
                      >
                        <span>{tr("Start Step")} {current.num}</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </div>
                  </div>
                );
              })()}
            </RevealOnScroll>
          </div>
        </div>
      </section>

      {/* 5. HERITAGE SHOWCASE */}
      <section id="heritage" className="bg-[#F6F1E9] dark:bg-[#0B0B0D] py-24 sm:py-32">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <RevealOnScroll className="mb-12">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#C18B58] font-semibold mb-2">
              {tr("ROOTED IN ETHIOPIA. CARRIED BY FAMILY.")}
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal mb-2">
              {tr("Heritage lives in the everyday.")}
            </h2>
            <p className="text-sm sm:text-base text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
              {tr("The stories, rituals, and celebrations that make a family unmistakably yours.")}
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {[
              {
                src: "/assets/images/heritage-elders.jpeg",
                alt: "Ethiopian elder grandmother and granddaughter smiling warmly",
                caption: "Wisdom passed from elder to child.",
                delay: 0,
              },
              {
                src: "/assets/images/heritage-coffee.jpeg",
                alt: "Traditional Ethiopian jebena coffee ceremony being poured",
                caption: "A cup of coffee. A sense of home.",
                delay: 100,
              },
              {
                src: "/assets/images/heritage-wedding.jpeg",
                alt: "Ethiopian wedding celebration with traditional white attire and clapping guests",
                caption: "Joy gathered across every generation.",
                delay: 200,
              },
            ].map((photo) => (
              <RevealOnScroll key={photo.src} delayMs={photo.delay}>
                <div className="group h-full rounded-2xl overflow-hidden bg-white dark:bg-[#141417] shadow-sm border border-[#EAE3D6] dark:border-[#242429] hover:-translate-y-1.5 hover:shadow-xl hover:border-[#C18B58]/50 transition-all duration-300">
                  <div className="aspect-[4/3] relative w-full overflow-hidden">
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 pb-3.5 pt-10 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      <p className="text-xs text-white/95 font-serif italic text-center">
                        {tr(photo.caption)}
                      </p>
                    </div>
                  </div>
                </div>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* 6. LIVE PRICING PLANS */}
      <section
        id="pricing"
        className="bg-[#F6F1E9] dark:bg-[#0B0B0D] py-24 sm:py-32 border-t border-[#EAE3D6] dark:border-[#242429]"
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
          <RevealOnScroll className="text-center mb-12">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#C18B58] font-semibold mb-2">
              {tr("A PLAN FOR EVERY CHAPTER")}
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal mb-2">
              {tr("Your family’s next chapter starts here.")}
            </h2>
            <p className="text-sm sm:text-base text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
              {tr("Start simply. Make more room as your family’s story grows.")}
            </p>

            {/* Currency Switcher */}
            <div className="mt-6 inline-flex items-center rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setPricingCurrency("ETB")}
                className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  pricingCurrency === "ETB"
                    ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58]"
                    : "text-[#736B5E] dark:text-[#A1A1AA]"
                }`}
              >
                {tr("ETB (Chapa / Telebirr / Bank)")}
              </button>
              <button
                type="button"
                onClick={() => setPricingCurrency("USD")}
                className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  pricingCurrency === "USD"
                    ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58]"
                    : "text-[#736B5E] dark:text-[#A1A1AA]"
                }`}
              >
                USD
              </button>
            </div>
          </RevealOnScroll>

          {displayPlans.length > 3 && (
            <div className="max-w-6xl mx-auto mb-4 flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Scroll plans horizontally")}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollLandingPlans("left")}
                  aria-label={tr("Scroll plans left")}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollLandingPlans("right")}
                  aria-label={tr("Scroll plans right")}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div
            ref={landingPlansScrollerRef}
            className={
              displayPlans.length > 3
                ? "flex gap-8 max-w-6xl mx-auto overflow-x-auto pb-4 pt-1 snap-x snap-mandatory scroll-smooth items-stretch"
                : "grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto items-stretch"
            }
          >
            {displayPlans.map((plan, idx) => {
              const isPopular = Boolean(plan.badge?.toLowerCase().includes("popular"));
              const isFree = Number(plan.price_etb) === 0 && Number(plan.price_usd) === 0;
              const priceLabel = isFree
                ? tr("Free")
                : pricingCurrency === "USD"
                ? `$${Number(plan.price_usd).toFixed(0)}`
                : `${Number(plan.price_etb).toLocaleString()} ETB`;
              const featureRows = Object.entries(plan.features || {});

              return (
                <RevealOnScroll
                  key={plan.slug}
                  delayMs={idx * 100}
                  className={displayPlans.length > 3 ? "w-[310px] sm:w-[350px] shrink-0 snap-start" : ""}
                >
                  <div
                    className={`h-full rounded-2xl p-8 flex flex-col justify-between relative transition-all duration-300 hover:-translate-y-1.5 ${
                      isPopular
                        ? "bg-white dark:bg-[#181512] border-2 border-[#C18B58] shadow-[0_12px_32px_rgba(193,139,88,0.16)]"
                        : "bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.03)] hover:shadow-lg hover:border-[#C18B58]/50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <p className="text-[10px] uppercase tracking-[0.2em] text-[#C18B58] font-semibold">
                          {plan.badge ? tr(plan.badge) : tr("HERITAGE PLAN")}
                        </p>
                      </div>

                      <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                        {tr(plan.name)}
                      </h3>
                      <p className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA] font-light mb-5 min-h-[32px]">
                        {plan.tagline ? tr(plan.tagline) : ""}
                      </p>

                      <div className="flex items-baseline gap-1.5 flex-wrap pb-6 border-b border-[#F2ECE1] dark:border-[#242429]">
                        <span className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] whitespace-nowrap">
                          {priceLabel}
                        </span>
                        {!isFree && (
                          <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA] whitespace-nowrap">
                            / {plan.billing_interval === "ANNUAL" ? tr("year") : tr("month")}
                          </span>
                        )}
                      </div>

                      <div className="mt-5 space-y-3 text-xs">
                        <div className="flex justify-between items-center py-1">
                          <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Vault Storage")}</span>
                          <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {plan.storage_limit_gb} GB
                          </span>
                        </div>
                        <div className="flex justify-between items-center py-1">
                          <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Family Members")}</span>
                          <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {tr("Up to")} {plan.member_limit}
                          </span>
                        </div>
                        {featureRows.map(([key, enabled]) => (
                          <div key={key} className="flex items-center justify-between gap-2 py-0.5">
                            <span
                              className={
                                enabled
                                  ? "text-[#5A5A5A] dark:text-[#D4D4DC]"
                                  : "text-[#A89F91] dark:text-[#52525B]"
                              }
                            >
                              {tr(FEATURE_LABELS[key] || key.replace(/_/g, " "))}
                            </span>
                            {enabled ? (
                              <Check className="w-3.5 h-3.5 text-[#4A7C59] shrink-0" />
                            ) : (
                              <X className="w-3.5 h-3.5 text-[#A89F91] shrink-0" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <Link
                      href={`/register?plan=${encodeURIComponent(plan.slug)}`}
                      className={`group w-full mt-8 py-3 px-4 rounded-xl text-xs font-semibold transition-all text-center inline-flex items-center justify-center gap-1.5 ${
                        isPopular
                          ? "bg-[#C18B58] hover:bg-[#b07d4b] text-white shadow-sm hover:shadow-md"
                          : "border border-[#EAE3D6] dark:border-[#34343C] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22]"
                      }`}
                    >
                      <span>{isFree ? tr("Start Free") : tr("Choose Plan")}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                  </div>
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. FINAL CALL TO ACTION */}
      <section className="relative min-h-[500px] flex items-center overflow-hidden">
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image
            src="/assets/images/final-cta-family.jpeg"
            alt="Ethiopian multi-generational family walking in traditional dress"
            fill
            className="object-cover object-center animate-kk-kenburns"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/35" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-20 w-full">
          <RevealOnScroll className="max-w-xl">
            <p className="text-xs uppercase tracking-[0.25em] text-[#EAE3D6] font-medium mb-4">
              {tr("FOR YOUR FAMILY. FOR GENERATIONS.")}
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl font-normal text-white leading-tight mb-4">
              {tr("Your Story Deserves to Be Remembered.")}
            </h2>
            <p className="text-sm sm:text-base text-[#F6F1E9]/90 font-light mb-8">
              {tr("Begin with one memory. Keep a lifetime of belonging.")}
            </p>
            <Link
              href="/register"
              className="group inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold text-white bg-[#C18B58] hover:bg-[#b07d4b] transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5"
            >
              <span>{t("pub.getStarted", "Get Started")}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </RevealOnScroll>
        </div>
      </section>

      {/* 8. FOOTER */}
      <Footer />
    </div>
  );
}
