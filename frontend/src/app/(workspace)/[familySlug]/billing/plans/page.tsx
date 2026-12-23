"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Check,
  X,
  ArrowLeft,
  CreditCard,
  Loader2,
  AlertTriangle,
  Sparkles,
  HardDrive,
  Users,
  ShieldCheck,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

const FEATURE_LABELS: Record<string, string> = {
  genealogy_tree: "Multi-generational Family Tree",
  audio_recording: "Elder Oral Audio Memoirs",
  qr_uploads: "Event QR Guest Photo Uploads",
  high_res_export: "Full ZIP Archive & High-Res Exports",
  priority_support: "Priority Family Support",
  dedicated_archivist: "Dedicated Archive Assistance",
};

export default function PlansPricingPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();

  const [currency, setCurrency] = useState<"ETB" | "USD">("ETB");
  const [plans, setPlans] = useState<any[]>([]);
  const [activePlanSlug, setActivePlanSlug] = useState<string>("free-heritage");
  const [subSummary, setSubSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const plansScrollerRef = useRef<HTMLDivElement | null>(null);

  const scrollPlans = (dir: "left" | "right") => {
    plansScrollerRef.current?.scrollBy({
      left: dir === "left" ? -370 : 370,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    if (!slug) return;
    async function loadPlans() {
      setLoading(true);
      setErrorMsg(null);
      const [planRes, subRes] = await Promise.all([
        apiRequest(`/api/v1/subscriptions/plans/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/subscription/`),
      ]);
      setLoading(false);

      if (planRes.success && Array.isArray(planRes.data)) {
        setPlans(planRes.data);
      } else {
        setErrorMsg(tr(planRes.error?.message || "Failed to load subscription plans."));
      }

      if (subRes.success && subRes.data) {
        setSubSummary(subRes.data);
        if (subRes.data.plan?.slug) {
          setActivePlanSlug(subRes.data.plan.slug);
        }
      }
    }
    loadPlans();
  }, [slug]);

  const allFeatureKeys = Array.from(
    new Set(plans.flatMap((p) => Object.keys(p.features || {})))
  );

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-3xl">
      {/* Header Bar */}
      <div className="border-b border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-6 py-5 md:px-10 rounded-t-3xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing`}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] p-2 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B] dark:text-[#A1A1AA] dark:hover:bg-[#1C1C22] dark:hover:text-[#FAFAFA]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C18B58]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t("nav.billing", "Subscription")}</span>
              </div>
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {t("plans.title", "Choose Your Family Plan")}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {subSummary?.plan?.name && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-3 py-1 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                ✓ {tr("Active:")} {tr(subSummary.plan.name)}
              </span>
            )}
            <Link
              href={`/${slug}/billing`}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
            >
              {t("common.back", "Back")}
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-10 md:px-10 space-y-12">
        {/* Intro + Currency Selector */}
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C18B58]">
            {tr("Live Subscription Tiers")}
          </p>
          <h2 className="mt-2 font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] md:text-4xl">
            {tr("Plans for")} {access.familyName || slug}
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Every tier keeps your family archive private, encrypted at rest, and exportable anytime.")}
          </p>

          <div className="mt-6 inline-flex items-center rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setCurrency("ETB")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                currency === "ETB"
                  ? "bg-[#C18B58] text-white shadow-xs"
                  : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
              }`}
            >
              {tr("ETB (Chapa / Telebirr / Bank)")}
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                currency === "USD"
                  ? "bg-[#C18B58] text-white shadow-xs"
                  : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
              }`}
            >
              USD (Stripe)
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          </div>
        ) : plans.length === 0 ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("No active subscription plans are currently published.")}
          </div>
        ) : (
          <>
            {/* Redesigned Plan Cards (horizontal scroll when > 3 plans so cards stay uncompressed) */}
            {plans.length > 3 && (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Scroll plans horizontally")}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => scrollPlans("left")}
                    aria-label={tr("Scroll plans left")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollPlans("right")}
                    aria-label={tr("Scroll plans right")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div
              ref={plansScrollerRef}
              className={
                plans.length > 3
                  ? "flex gap-6 overflow-x-auto pb-4 pt-1 snap-x snap-mandatory scroll-smooth items-stretch"
                  : "grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 items-stretch"
              }
            >
              {plans.map((plan) => {
                const isCurrent = plan.slug === activePlanSlug;
                const isPopular = plan.badge?.toLowerCase().includes("popular");
                const isFree = Number(plan.price_etb) === 0 && Number(plan.price_usd) === 0;
                const featureEntries = Object.entries(plan.features || {});

                return (
                  <div
                    key={plan.id || plan.slug}
                    className={`group relative flex flex-col justify-between rounded-3xl border p-7 transition-all duration-300 hover:-translate-y-1.5 ${
                      plans.length > 3 ? "w-[310px] sm:w-[350px] shrink-0 snap-start" : ""
                    } ${
                      isPopular
                        ? "bg-white dark:bg-[#181512] border-2 border-[#C18B58] shadow-[0_14px_34px_rgba(193,139,88,0.16)]"
                        : isCurrent
                        ? "bg-white dark:bg-[#141417] border-[#4A7C59]/60 shadow-sm"
                        : "bg-white dark:bg-[#141417] border-[#EAE3D6] dark:border-[#242429] shadow-xs hover:shadow-lg hover:border-[#C18B58]/50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 min-h-[26px] mb-3">
                        {plan.badge ? (
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              isPopular
                                ? "bg-[#C18B58] text-white"
                                : "bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#3A2F22] text-[#C18B58]"
                            }`}
                          >
                            {tr(plan.badge)}
                          </span>
                        ) : (
                          <span />
                        )}
                        {isCurrent && (
                          <span className="rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[10px] font-bold text-[#4A7C59] dark:text-[#7BE0A3]">
                            {tr("Current")}
                          </span>
                        )}
                      </div>

                      <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr(plan.name)}
                      </h3>
                      <p className="mt-1.5 text-xs text-[#736B5E] dark:text-[#A1A1AA] min-h-[34px]">
                        {plan.tagline ? tr(plan.tagline) : ""}
                      </p>

                      {/* Price Display */}
                      <div className="mt-5 pb-5 border-b border-[#F2ECE1] dark:border-[#242429] flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] whitespace-nowrap">
                          {isFree
                            ? tr("Free")
                            : currency === "USD"
                            ? `$${plan.price_usd}`
                            : `${Number(plan.price_etb).toLocaleString()} ETB`}
                        </span>
                        {!isFree && (
                          <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA] whitespace-nowrap">
                            / {plan.billing_interval === "ANNUAL" ? tr("year") : tr("month")}
                          </span>
                        )}
                      </div>

                      {/* Capacity Highlight Pills */}
                      <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] p-2.5">
                          <HardDrive className="w-3.5 h-3.5 text-[#C18B58] mb-1" />
                          <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{plan.storage_limit_gb} GB</p>
                          <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Storage")}</p>
                        </div>
                        <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] p-2.5">
                          <Users className="w-3.5 h-3.5 text-[#C18B58] mb-1" />
                          <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{plan.member_limit}</p>
                          <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Members")}</p>
                        </div>
                      </div>

                      {/* Feature Checklist */}
                      <div className="mt-5 space-y-2.5 text-xs">
                        {featureEntries.map(([key, enabled]) => (
                          <div key={key} className="flex items-center gap-2">
                            {enabled ? (
                              <Check className="h-3.5 w-3.5 text-[#4A7C59] shrink-0" />
                            ) : (
                              <X className="h-3.5 w-3.5 text-[#A89F91] dark:text-[#52525B] shrink-0" />
                            )}
                            <span
                              className={
                                enabled
                                  ? "text-[#2B2B2B] dark:text-[#E4E4E7]"
                                  : "text-[#A89F91] dark:text-[#52525B] line-through"
                              }
                            >
                              {tr(FEATURE_LABELS[key] || key.replace(/_/g, " "))}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-7 pt-2">
                      {isCurrent ? (
                        <div className="rounded-xl border border-[#4A7C59]/30 bg-[#EAF3EC] dark:bg-[#1E3325] py-2.5 text-center text-xs font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                          ✓ {tr("Current Active Plan")}
                        </div>
                      ) : isFree ? (
                        <div className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] py-2.5 text-center text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                          {tr("Default Free Tier")}
                        </div>
                      ) : (
                        <Link
                          href={`/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}&cur=${currency}`}
                          className="group/btn flex items-center justify-center gap-1.5 w-full rounded-xl bg-[#C18B58] py-2.5 text-center text-xs font-semibold text-white shadow-sm hover:bg-[#A97544] transition-all"
                        >
                          <span>
                            {tr("Subscribe with")} {currency === "ETB" ? tr("Chapa / ETB") : "Stripe"}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/btn:translate-x-0.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Interactive Feature Comparison Table */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-xs overflow-hidden">
              <div className="px-6 py-5 border-b border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Compare Plan Capabilities")}
                  </h3>
                  <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Side-by-side comparison pulled directly from active KinKeep subscription tiers.")}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4A7C59] dark:text-[#7BE0A3]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{tr("Upgrade or cancel anytime")}</span>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] dark:bg-[#1A1A1F] border-b border-[#F2ECE1] dark:border-[#242429]">
                    <tr>
                      <th className="py-3.5 pl-6 pr-4 font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                        {tr("Feature / Allowance")}
                      </th>
                      {plans.map((p) => (
                        <th key={p.slug} className="px-4 py-3.5 text-center font-serif font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr(p.name)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2ECE1] dark:divide-[#242429]">
                    <tr>
                      <td className="py-3.5 pl-6 pr-4 font-medium text-[#2B2B2B] dark:text-[#E4E4E7]">
                        {tr("Vault Storage Quota")}
                      </td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-4 py-3.5 text-center font-semibold text-[#C18B58]">
                          {p.storage_limit_gb} GB
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3.5 pl-6 pr-4 font-medium text-[#2B2B2B] dark:text-[#E4E4E7]">
                        {tr("Family Member Limit")}
                      </td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-4 py-3.5 text-center font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {p.member_limit}
                        </td>
                      ))}
                    </tr>
                    {allFeatureKeys.map((featKey) => (
                      <tr key={featKey} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-[#1A1A1F]/60">
                        <td className="py-3.5 pl-6 pr-4 text-[#5A5A5A] dark:text-[#D4D4DC]">
                          {tr(FEATURE_LABELS[featKey] || featKey.replace(/_/g, " "))}
                        </td>
                        {plans.map((p) => {
                          const on = Boolean(p.features?.[featKey]);
                          return (
                            <td key={p.slug} className="px-4 py-3.5 text-center">
                              {on ? (
                                <Check className="w-4 h-4 text-[#4A7C59] mx-auto" />
                              ) : (
                                <X className="w-4 h-4 text-[#D5C9B8] dark:text-[#52525B] mx-auto" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* Payment Gateway Strip */}
        <div className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs sm:flex-row">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] shrink-0">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Ethiopian & Diaspora Payment Options")}
              </h4>
              <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Chapa (Telebirr, CBEBirr, Awash, Amole & Cards), Stripe (USD), and verified Ethiopian Bank Transfers.")}
              </p>
            </div>
          </div>
          <Link href={`/support?family=${encodeURIComponent(slug)}`} className="text-xs font-semibold text-[#C18B58] hover:underline shrink-0">
            {tr("Need billing support?")} &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
