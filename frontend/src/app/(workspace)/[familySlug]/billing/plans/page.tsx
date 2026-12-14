"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, ArrowLeft, CreditCard, Loader2, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/services/api";

export default function PlansPricingPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";

  const [currency, setCurrency] = useState<"ETB" | "USD">("ETB");
  const [plans, setPlans] = useState<any[]>([]);
  const [activePlanSlug, setActivePlanSlug] = useState<string>("free-heritage");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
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
        setErrorMsg(planRes.error?.message || "Failed to load subscription plans.");
      }

      if (subRes.success && subRes.data?.plan?.slug) {
        setActivePlanSlug(subRes.data.plan.slug);
      }
    }
    loadPlans();
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B]">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C18B58]">
                <span>Billing &amp; Plans</span>
                <span>/</span>
                <span>Subscriptions</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B]">
                Choose Your Family&apos;s Plan
              </h1>
            </div>
          </div>

          <Link
            href={`/${slug}/billing`}
            className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#2B2B2B] hover:bg-[#EAE3D6]"
          >
            Back to Billing
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-12 md:px-10">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#C18B58]">
            Live Subscription Tiers
          </p>
          <h2 className="mt-2 font-serif text-3xl font-bold text-[#2B2B2B] md:text-4xl">
            Plans Configured for {slug}
          </h2>

          <div className="mt-6 inline-flex items-center rounded-2xl border border-[#EAE3D6] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setCurrency("ETB")}
              className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                currency === "ETB" ? "bg-[#FAF5EE] text-[#C18B58]" : "text-[#736B5E]"
              }`}
            >
              ETB (Telebirr / Chapa / Bank)
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                currency === "USD" ? "bg-[#FAF5EE] text-[#C18B58]" : "text-[#736B5E]"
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
          <div className="mt-10 rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center text-xs text-[#736B5E]">
            No active subscription plans are currently published.
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const isCurrent = plan.slug === activePlanSlug;
              const isPopular = plan.badge?.toLowerCase().includes("popular");
              const isFree = Number(plan.price_etb) === 0 && Number(plan.price_usd) === 0;
              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col justify-between rounded-3xl border bg-white p-7 transition ${
                    isPopular
                      ? "border-[#C18B58] shadow-lg ring-2 ring-[#C18B58]/20"
                      : "border-[#EAE3D6] shadow-sm"
                  }`}
                >
                  {plan.badge && (
                    <div className="mb-3 inline-block self-start rounded-full bg-[#FAF5EE] border border-[#EAE3D6] px-3 py-0.5 text-[10px] font-bold text-[#C18B58]">
                      {plan.badge}
                    </div>
                  )}

                  <div>
                    <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">{plan.name}</h3>
                    <p className="mt-1 text-xs text-[#736B5E]">{plan.tagline}</p>

                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="font-serif text-3xl font-bold text-[#2B2B2B]">
                        {currency === "USD" ? `$${plan.price_usd}` : `${plan.price_etb} ETB`}
                      </span>
                      <span className="text-xs text-[#736B5E]">
                        / {plan.billing_interval === "ANNUAL" ? "year" : "month"}
                      </span>
                    </div>

                    <div className="mt-6 space-y-2.5 border-t border-[#F2ECE1] pt-5 text-xs">
                      <div className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-[#C18B58]" />
                        <span>
                          <strong>{plan.storage_limit_gb} GB</strong> vault storage quota
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-[#C18B58]" />
                        <span>
                          Up to <strong>{plan.member_limit}</strong> family members
                        </span>
                      </div>
                      {plan.description && (
                        <p className="pt-2 text-[11px] text-[#736B5E]">{plan.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-8 pt-4">
                    {isCurrent ? (
                      <div className="rounded-xl border border-[#4A7C59]/30 bg-[#EAF3EC] py-2.5 text-center text-xs font-semibold text-[#4A7C59]">
                        ✓ Current Active Plan
                      </div>
                    ) : isFree ? (
                      <div className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] py-2.5 text-center text-xs font-semibold text-[#736B5E]">
                        Default Free Tier
                      </div>
                    ) : (
                      <Link
                        href={`/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}&cur=${currency}`}
                        className="block w-full rounded-xl bg-[#C18B58] py-2.5 text-center text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
                      >
                        Select {plan.name}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-12 flex flex-col items-center justify-between gap-4 rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm sm:flex-row">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] text-[#C18B58]">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#2B2B2B]">
                Ethiopian &amp; Diaspora Payment Options
              </h4>
              <p className="text-[11px] text-[#736B5E]">
                Telebirr, Chapa, Stripe, and verified Bank Transfers (CBE / Dashen / Awash).
              </p>
            </div>
          </div>
          <Link href="/support" className="text-xs font-semibold text-[#C18B58] hover:underline">
            Need help with billing? &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
