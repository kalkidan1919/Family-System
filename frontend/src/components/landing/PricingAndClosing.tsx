"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Check, X } from "lucide-react";
import { HEADING } from "@/components/landing/Reveal";
import { MagneticButton } from "@/components/onboarding/MagneticButton";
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

export function PricingAndClosing() {
  const { tr } = useLanguage();
  const [plans, setPlans] = useState<LivePlan[]>(FALLBACK_PLANS);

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
    <>
      <section
        id="pricing"
        className="bg-white dark:bg-[#111115] py-20 sm:py-28 scroll-mt-16"
      >
        <div className="w-full mx-auto max-w-7xl px-6 sm:px-8 lg:px-10">
          <div className="max-w-5xl mb-10">
            <h2 className={HEADING}>
              {tr("Room for every chapter of your story.")}
            </h2>
          </div>

          <div className={`grid ${gridColsClass} gap-4 items-stretch`}>
            {plans.map((plan) => {
              const isPopular = Boolean(plan.badge?.toLowerCase().includes("popular"));
              const isFree = Number(plan.price_etb) === 0;
              const priceLabel = isFree
                ? tr("Free")
                : `${Number(plan.price_etb).toLocaleString()} ETB`;
              const featureRows = Object.entries(plan.features || {}).slice(0, 4);

              return (
                <div
                  key={plan.slug}
                  onMouseMove={(e) => {
                    const area = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty("--mx", `${e.clientX - area.left}px`);
                    e.currentTarget.style.setProperty("--my", `${e.clientY - area.top}px`);
                  }}
                  className={`kk-spot rounded-3xl p-6 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1.5 ${
                    isPopular
                      ? "bg-[#FAF5EE] dark:bg-[#1E1914] border-2 border-[#C18B58] shadow-md"
                      : "bg-[#FAF9F6] dark:bg-[#16161B] border border-[#E4DDD0] dark:border-[#242429] hover:border-[#C18B58]/50"
                  }`}
                >
                  <div>
                    <p className="text-[13px] text-brand-ink font-semibold mb-2">
                      {plan.badge ? tr(plan.badge) : tr("HERITAGE PLAN")}
                    </p>
                    <h3 className="font-serif text-2xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                      {tr(plan.name)}
                    </h3>
                    <p className="text-[14px] text-[#6B6357] dark:text-[#9898A4] mt-0.5 mb-3.5 min-h-[3.9em] leading-snug">
                      {plan.tagline ? tr(plan.tagline) : ""}
                    </p>

                    <div className="flex items-baseline gap-1 pb-3.5 border-b border-[#E4DDD0] dark:border-[#242429]">
                      <span className="font-serif text-[2rem] leading-none font-bold tabular-nums text-[#181716] dark:text-[#FAFAFA]">
                        {priceLabel}
                      </span>
                      {!isFree && (
                        <span className="text-[14px] text-[#6B6357] dark:text-[#9898A4]">
                          / {plan.billing_interval === "ANNUAL" ? tr("year") : tr("month")}
                        </span>
                      )}
                    </div>

                    <div className="mt-3.5 space-y-2 text-[14px]">
                      <div className="flex justify-between">
                        <span className="text-[#6B6357] dark:text-[#9898A4]">{tr("Storage")}</span>
                        <span className="font-semibold tabular-nums text-[#181716] dark:text-[#FAFAFA]">
                          {Number(plan.storage_limit_gb) >= 1024
                            ? `${Math.round(Number(plan.storage_limit_gb) / 1024)} TB`
                            : `${plan.storage_limit_gb} GB`}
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
                            className={`${
                              enabled
                                ? "text-[#4D4740] dark:text-[#D4D4DC]"
                                : "text-faint dark:text-[#9898A4]"
                            }`}
                          >
                            {tr(FEATURE_LABELS[k] || k.replace(/_/g, " "))}
                          </span>
                          {enabled ? (
                            <Check className="w-4 h-4 text-[#3F6B4C] dark:text-[#7BC894] shrink-0" />
                          ) : (
                            <X className="w-4 h-4 text-faint shrink-0" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <Link
                    href="/register"
                    className={`relative mt-5 block rounded-lg px-4 py-2.5 text-center text-sm font-semibold transition-colors ${
                      isPopular
                        ? "bg-brand text-white hover:bg-brand-dark"
                        : "border border-[#D5C9B8] hover:border-[#C18B58] dark:border-[#34343C]"
                    }`}
                  >
                    {isFree ? tr("Start free") : tr("Get started")}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section
        id="begin"
        className="relative min-h-[80vh] flex items-end overflow-hidden scroll-mt-16"
      >
        <div className="absolute inset-0 z-0">
          <Image
            src="/assets/onboarding/closing-horizon-family.jpg"
            alt="Three generations of an Ethiopian family walking hand in hand across sunlit highlands"
            fill
            quality={70}
            sizes="100vw"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#0B0907]/90 via-[#0B0907]/40 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-6 sm:px-8 lg:px-10 pb-16 pt-40 sm:pb-24 w-full">
          <div className="max-w-5xl space-y-5">
            <h2 className="text-balance font-serif text-5xl font-semibold leading-[1.05] tracking-tight text-white sm:text-7xl">
              {tr("Someone will want to know.")}
            </h2>
            <p className="text-lg leading-relaxed text-[#EFE4D5]">
              {tr("One day a child in your family will ask where they come from. Start the answer today.")}
            </p>
            <div>
              <MagneticButton>
                <Link
                  href="/register"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#F3C98B] hover:bg-[#FFDDA8] px-7 py-3.5 text-sm font-semibold text-[#22160D] transition-colors"
                >
                  <span>{tr("Create Family Space")}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </MagneticButton>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
