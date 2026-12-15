"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CreditCard,
  CheckCircle2,
  Lock,
  Phone,
  Loader2,
  Landmark,
  ExternalLink,
  Clock,
} from "lucide-react";
import { apiRequest } from "@/services/api";

export default function BillingCheckoutPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "family";

  const selectedPlanSlug = searchParams.get("plan") || "family-roots";
  const initialCur = (searchParams.get("cur") || "ETB").toUpperCase() === "USD" ? "USD" : "ETB";

  const [plan, setPlan] = useState<any>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<"CHAPA" | "TELEBIRR" | "STRIPE" | "BANK_TRANSFER">(
    initialCur === "USD" ? "STRIPE" : "CHAPA"
  );

  const [bankName, setBankName] = useState("Commercial Bank of Ethiopia (CBE)");
  const [bankRef, setBankRef] = useState("");
  const [bankNote, setBankNote] = useState("");

  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<any>(null);
  const [verifiedTx, setVerifiedTx] = useState<any>(null);
  const [bankSubmittedTx, setBankSubmittedTx] = useState<any>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    async function loadPlan() {
      setLoadingPlan(true);
      const res = await apiRequest(`/api/v1/subscriptions/plans/`);
      setLoadingPlan(false);
      if (res.success && Array.isArray(res.data)) {
        const match = res.data.find((p: any) => p.slug === selectedPlanSlug) || res.data[0];
        setPlan(match || null);
      }
    }
    loadPlan();
  }, [selectedPlanSlug]);

  const handleGatewayCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    setCheckoutError(null);
    setIsProcessing(true);

    if (paymentMethod === "BANK_TRANSFER") {
      const bankRes = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/bank-transfer/`, {
        method: "POST",
        body: JSON.stringify({
          plan_slug: plan.slug,
          bank_name: bankName,
          bank_reference: bankRef.trim(),
          currency: "ETB",
          evidence_note: bankNote.trim(),
        }),
      });
      setIsProcessing(false);
      if (!bankRes.success) {
        setCheckoutError(bankRes.error?.message || "Failed to submit bank transfer reference.");
        return;
      }
      setBankSubmittedTx(bankRes.data);
      return;
    }

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/checkout/`, {
      method: "POST",
      body: JSON.stringify({
        plan_slug: plan.slug,
        provider: paymentMethod,
        return_url: typeof window !== "undefined" ? window.location.href : "",
      }),
    });
    setIsProcessing(false);

    if (!res.success || !res.data) {
      setCheckoutError(res.error?.message || "Unable to initiate payment checkout.");
      return;
    }

    setCheckoutResult(res.data);

    // For real live gateway sessions, redirect directly to hosted provider checkout URL
    if (!res.data.is_sandbox && res.data.checkout_url && typeof window !== "undefined") {
      window.location.href = res.data.checkout_url;
    }
  };

  const handleServerVerify = async () => {
    if (!checkoutResult?.reference) return;
    setIsProcessing(true);
    setCheckoutError(null);
    const verifyRes = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/verify/`, {
      method: "POST",
      body: JSON.stringify({ reference: checkoutResult.reference }),
    });
    setIsProcessing(false);
    if (!verifyRes.success) {
      setCheckoutError(verifyRes.error?.message || "Server payment verification failed.");
      return;
    }
    setVerifiedTx(verifyRes.data);
  };

  const displayAmount =
    paymentMethod === "STRIPE"
      ? `$${plan?.price_usd ?? "0.00"} USD`
      : `${plan?.price_etb ?? "0.00"} ETB`;

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B]">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing/plans`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B]">Secure Checkout</h1>
              <p className="text-xs text-[#736B5E]">
                Chapa, Telebirr, Stripe, or verified Ethiopian Bank Transfer
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4A7C59]">
            <Lock className="h-4 w-4" />
            <span>Server-Verified Billing</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-6 py-8 md:px-10">
        {checkoutError && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {checkoutError}
          </div>
        )}

        {loadingPlan ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          </div>
        ) : !plan ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-8 text-center text-xs text-[#736B5E]">
            Selected subscription plan was not found.
          </div>
        ) : verifiedTx ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#4A7C59]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <p className="mt-4 font-serif text-xs font-semibold text-[#C18B58] uppercase tracking-wider">
              Payment Verified &amp; Activated
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-[#2B2B2B]">
              {plan.name} is Now Active
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#736B5E]">
              Reference <strong className="font-mono">{verifiedTx.reference}</strong> ({verifiedTx.amount} {verifiedTx.currency}) was verified by the backend. Your workspace storage quota is updated.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={`/${slug}/billing`}
                className="rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                Go to Billing Hub
              </Link>
            </div>
          </div>
        ) : bankSubmittedTx ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <Clock className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B]">
              Bank Transfer Submitted for Verification
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#736B5E]">
              Reference <strong className="font-mono">{bankSubmittedTx.reference}</strong> is currently <strong>PENDING</strong>. Your subscription will activate once a Platform Administrator verifies the bank settlement reference.
            </p>
            <Link
              href={`/${slug}/billing`}
              className="mt-6 inline-block rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white"
            >
              Return to Billing
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="space-y-6 md:col-span-2">
              <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">Select Payment Method</h3>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  {[
                    { id: "CHAPA", label: "Chapa (ETB)", icon: CreditCard },
                    { id: "TELEBIRR", label: "Telebirr (ETB)", icon: Phone },
                    { id: "STRIPE", label: "Stripe Card (USD)", icon: CreditCard },
                    { id: "BANK_TRANSFER", label: "Bank Transfer (ETB)", icon: Landmark },
                  ].map((g) => {
                    const Icon = g.icon;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setCheckoutResult(null);
                          setCheckoutError(null);
                          setPaymentMethod(g.id as any);
                        }}
                        className={`flex items-center justify-center gap-2 rounded-2xl border-2 p-3 text-xs font-semibold transition ${
                          paymentMethod === g.id
                            ? "border-[#C18B58] bg-[#FAF5EE] text-[#C18B58]"
                            : "border-[#EAE3D6] bg-white text-[#736B5E]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{g.label}</span>
                      </button>
                    );
                  })}
                </div>

                {checkoutResult ? (
                  <div className="mt-6 rounded-2xl border border-[#C18B58]/40 bg-[#FAF5EE] p-5 space-y-4 text-xs">
                    <div>
                      <p className="font-bold text-[#2B2B2B]">
                        Transaction Initiated: <span className="font-mono">{checkoutResult.reference}</span>
                      </p>
                      <p className="text-[#736B5E] mt-1">
                        Gateway: <strong>{checkoutResult.provider}</strong> · Amount:{" "}
                        <strong>{checkoutResult.amount} {checkoutResult.currency}</strong>
                        {checkoutResult.is_sandbox ? " · Sandbox Test Mode" : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {checkoutResult.checkout_url && (
                        <a
                          href={checkoutResult.checkout_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-4 py-2 font-semibold text-[#2B2B2B]"
                        >
                          <span>Open Gateway Checkout</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleServerVerify}
                        className="rounded-xl bg-[#C18B58] px-5 py-2 font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
                      >
                        {isProcessing
                          ? "Verifying..."
                          : checkoutResult.is_sandbox
                          ? "Verify Sandbox Payment Status"
                          : "Confirm & Verify Payment"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleGatewayCheckout} className="mt-6 space-y-4 text-xs">
                    {paymentMethod === "BANK_TRANSFER" ? (
                      <div className="space-y-3 rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-5">
                        <p className="font-semibold text-[#2B2B2B]">
                          Manual Bank Transfer Instructions
                        </p>
                        <p className="text-[#736B5E]">
                          Transfer <strong>{plan.price_etb} ETB</strong> to KinKeep Heritage PLC (CBE / Dashen / Awash) and enter your bank transaction reference below. An administrator will verify settlement before activating your plan.
                        </p>
                        <div>
                          <label className="block font-semibold mb-1">Bank Used *</label>
                          <select
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5"
                          >
                            <option value="Commercial Bank of Ethiopia (CBE)">Commercial Bank of Ethiopia (CBE)</option>
                            <option value="Dashen Bank">Dashen Bank</option>
                            <option value="Awash Bank">Awash Bank</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Bank Transfer Reference Number *</label>
                          <input
                            type="text"
                            required
                            minLength={4}
                            value={bankRef}
                            onChange={(e) => setBankRef(e.target.value)}
                            placeholder="e.g. FT2634890123"
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Transfer Date / Note (Optional)</label>
                          <input
                            type="text"
                            value={bankNote}
                            onChange={(e) => setBankNote(e.target.value)}
                            placeholder="Sender name or branch"
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-5 text-[#736B5E]">
                        Clicking below creates an official server-side transaction record and generates your {paymentMethod} checkout link.
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isProcessing}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C18B58] py-3 text-xs font-semibold text-white shadow-md hover:bg-[#A97544] disabled:opacity-50"
                    >
                      {isProcessing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Processing...</span>
                        </>
                      ) : paymentMethod === "BANK_TRANSFER" ? (
                        <span>Submit Bank Transfer for Verification</span>
                      ) : (
                        <span>Initiate {paymentMethod} Checkout</span>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm text-xs">
                <h4 className="font-serif text-base font-bold text-[#2B2B2B]">Order Summary</h4>
                <div className="mt-4 space-y-2 border-b border-[#F2ECE1] pb-4 text-[#736B5E]">
                  <div className="flex justify-between">
                    <span>Selected Plan:</span>
                    <span className="font-semibold text-[#2B2B2B]">{plan.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Interval:</span>
                    <span>{plan.billing_interval}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Storage Quota:</span>
                    <span>{plan.storage_limit_gb} GB</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Member Limit:</span>
                    <span>{plan.member_limit}</span>
                  </div>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <span className="font-serif text-base font-bold text-[#2B2B2B]">Total Due:</span>
                  <span className="font-serif text-xl font-bold text-[#C18B58]">{displayAmount}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
