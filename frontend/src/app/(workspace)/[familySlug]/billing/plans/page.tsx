"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, X, ArrowLeft, CreditCard, Loader2, AlertTriangle } from "lucide-react";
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
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

      if (subRes.success && subRes.data?.plan?.slug) {
        setActivePlanSlug(subRes.data.plan.slug);
      }
    }
    loadPlans();
  }, [slug]);

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] rounded-2xl">
      <div className="border-b border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-6 py-4 md:px-10 rounded-t-2xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B] dark:text-[#B9AA95] dark:hover:bg-[#2A221B] dark:hover:text-[#F4EDE2]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C18B58]">
                <span>{t("nav.billing", "Subscription")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("plans.title", "Choose Your Family Plan")}
              </h1>
            </div>
          </div>

          <Link
            href={`/${slug}/billing`}
            className="rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#EAE3D6] dark:hover:bg-[#2D241C]"
          >
            {t("common.back", "Back")}
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-10 md:px-10">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#C18B58]">
            {tr("Live Subscription Tiers")}
          </p>
          <h2 className="mt-2 font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] md:text-4xl">
            {tr("Plans for")} {access.familyName || slug}
          </h2>

          <div className="mt-6 inline-flex items-center rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setCurrency("ETB")}
              className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                currency === "ETB" ? "bg-[#FAF5EE] dark:bg-[#2A221B] text-[#C18B58]" : "text-[#736B5E] dark:text-[#B9AA95]"
              }`}
            >
              {tr("ETB (Chapa / Telebirr / Bank)")}
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                currency === "USD" ? "bg-[#FAF5EE] dark:bg-[#2A221B] text-[#C18B58]" : "text-[#736B5E] dark:text-[#B9AA95]"
              }`}
            >
              USD (Stripe)
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          </div>
        ) : plans.length === 0 ? (
          <div className="mt-10 rounded-3xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-10 text-center text-xs text-[#736B5E] dark:text-[#B9AA95]">
            {tr("No active subscription plans are currently published.")}
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const isCurrent = plan.slug === activePlanSlug;
              const isPopular = plan.badge?.toLowerCase().includes("popular");
              const isFree = Number(plan.price_etb) === 0 && Number(plan.price_usd) === 0;
              const featureEntries = Object.entries(plan.features || {});

              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col justify-between rounded-3xl border bg-white dark:bg-[#1D1814] p-7 transition ${
                    isPopular
                      ? "border-[#C18B58] shadow-lg ring-2 ring-[#C18B58]/20"
                      : "border-[#EAE3D6] dark:border-[#342B22] shadow-sm"
                  }`}
                >
                  <div>
                    {plan.badge && (
                      <div className="mb-3 inline-block self-start rounded-full bg-[#FAF5EE] dark:bg-[#2A221B] border border-[#EAE3D6] dark:border-[#342B22] px-3 py-0.5 text-[10px] font-bold text-[#C18B58]">
                        {tr(plan.badge)}
                      </div>
                    )}

                    <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">{tr(plan.name)}</h3>
                    <p className="mt-1 text-xs text-[#736B5E] dark:text-[#B9AA95]">{plan.tagline ? tr(plan.tagline) : ""}</p>

                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                        {currency === "USD" ? `$${plan.price_usd}` : `${plan.price_etb} ETB`}
                      </span>
                      <span className="text-xs text-[#736B5E] dark:text-[#B9AA95]">
                        / {plan.billing_interval === "ANNUAL" ? tr("year") : tr("month")}
                      </span>
                    </div>

                    <div className="mt-6 space-y-2.5 border-t border-[#F2ECE1] dark:border-[#342B22] pt-5 text-xs">
                      <div className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-[#C18B58] shrink-0" />
                        <span>
                          <strong>{plan.storage_limit_gb} GB</strong> {tr("vault storage quota")}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-[#C18B58] shrink-0" />
                        <span>
                          {tr("Up to")} <strong>{plan.member_limit}</strong> {tr("family members")}
                        </span>
                      </div>
                      {featureEntries.map(([key, enabled]) => (
                        <div key={key} className="flex items-center gap-2">
                          {enabled ? (
                            <Check className="h-3.5 w-3.5 text-[#4A7C59] shrink-0" />
                          ) : (
                            <X className="h-3.5 w-3.5 text-[#A89F91] shrink-0" />
                          )}
                          <span className={enabled ? "text-[#2B2B2B] dark:text-[#F4EDE2]" : "text-[#A89F91] line-through"}>
                            {tr(FEATURE_LABELS[key] || key.replace(/_/g, " "))}
                          </span>
                        </div>
                      ))}
                      {plan.description && (
                        <p className="pt-2 text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{plan.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-8 pt-4">
                    {isCurrent ? (
                      <div className="rounded-xl border border-[#4A7C59]/30 bg-[#EAF3EC] dark:bg-[#1E3325] py-2.5 text-center text-xs font-semibold text-[#4A7C59] dark:text-[#86EFAC]">
                        ✓ {tr("Current Active Plan")}
                      </div>
                    ) : isFree ? (
                      <div className="rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] py-2.5 text-center text-xs font-semibold text-[#736B5E] dark:text-[#B9AA95]">
                        {tr("Default Free Tier")}
                      </div>
                    ) : (
                      <Link
                        href={`/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}&cur=${currency}`}
                        className="block w-full rounded-xl bg-[#C18B58] py-2.5 text-center text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
                      >
                        {tr("Subscribe with")} {currency === "ETB" ? tr("Chapa / ETB") : "Stripe"}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-12 flex flex-col items-center justify-between gap-4 rounded-3xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-6 shadow-sm sm:flex-row">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#2A221B] text-[#C18B58]">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {tr("Ethiopian & Diaspora Payment Options")}
              </h4>
              <p className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">
                {tr("Chapa (Telebirr, CBEBirr, Awash, Amole & Cards), Stripe (USD), and verified Ethiopian Bank Transfers.")}
              </p>
            </div>
          </div>
          <Link href={`/support?family=${encodeURIComponent(slug)}`} className="text-xs font-semibold text-[#C18B58] hover:underline">
            {tr("Need billing support?")} &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
