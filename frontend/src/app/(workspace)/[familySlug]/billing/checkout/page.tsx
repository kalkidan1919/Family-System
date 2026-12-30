"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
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
  FileText,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

const PENDING_TX_STORAGE_KEY = "kinkeep_pending_tx_ref";
const PENDING_TX_META_PREFIX = "kinkeep_pending_tx_";
const LAST_VERIFIED_TX_STORAGE_KEY = "kinkeep_last_verified_tx";

function readPendingTxRef(slug: string): string {
  if (typeof window === "undefined") return "";
  const sessionRef = (sessionStorage.getItem(PENDING_TX_STORAGE_KEY) || "").trim();
  if (sessionRef) return sessionRef;
  try {
    const raw = localStorage.getItem(`${PENDING_TX_META_PREFIX}${slug}`);
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    if (parsed?.ref && parsed?.ts && Date.now() - Number(parsed.ts) < 2 * 60 * 60 * 1000) {
      return String(parsed.ref).trim();
    }
    localStorage.removeItem(`${PENDING_TX_META_PREFIX}${slug}`);
  } catch {
    localStorage.removeItem(`${PENDING_TX_META_PREFIX}${slug}`);
  }
  return "";
}

function savePendingTxRef(slug: string, ref: string) {
  if (typeof window === "undefined" || !ref) return;
  sessionStorage.setItem(PENDING_TX_STORAGE_KEY, ref);
  localStorage.setItem(
    `${PENDING_TX_META_PREFIX}${slug}`,
    JSON.stringify({ ref, ts: Date.now() })
  );
}

function clearPendingTxRef(slug: string) {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(PENDING_TX_STORAGE_KEY);
  localStorage.removeItem(`${PENDING_TX_META_PREFIX}${slug}`);
}

function BillingCheckoutContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "family";
  const { t, tr } = useLanguage();
  const { refreshAccess } = useWorkspaceAccess();

  const selectedPlanSlug = searchParams.get("plan") || "family-roots";
  const initialCur = (searchParams.get("cur") || "ETB").toUpperCase() === "USD" ? "USD" : "ETB";
  const returnedTxRef =
    searchParams.get("tx_ref") ||
    searchParams.get("trx_ref") ||
    searchParams.get("ref") ||
    "";

  const [plan, setPlan] = useState<any>(null);
  const [gatewayStatus, setGatewayStatus] = useState<any>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<"CHAPA" | "TELEBIRR" | "STRIPE" | "BANK_TRANSFER">(
    initialCur === "USD" ? "STRIPE" : "CHAPA"
  );

  const [bankName, setBankName] = useState("Commercial Bank of Ethiopia (CBE)");
  const [bankRef, setBankRef] = useState("");
  const [bankNote, setBankNote] = useState("");

  const [isProcessing, setIsProcessing] = useState(false);
  const [isAutoVerifying, setIsAutoVerifying] = useState(false);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<any>(null);
  const [verifiedTx, setVerifiedTx] = useState<any>(null);
  const [bankSubmittedTx, setBankSubmittedTx] = useState<any>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const autoVerifiedRef = useRef<string | null>(null);

  const verifyReference = useCallback(
    async (reference: string, isAuto = false) => {
      if (!reference) return;
      if (isAuto) {
        setIsAutoVerifying(true);
      } else {
        setIsProcessing(true);
      }
      setCheckoutError(null);

      const verifyRes = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/verify/`, {
        method: "POST",
        body: JSON.stringify({ reference }),
      });

      if (isAuto) {
        setIsAutoVerifying(false);
      } else {
        setIsProcessing(false);
      }

      if (!verifyRes.success) {
        if (isAuto) {
          clearPendingTxRef(slug);
        }
        setCheckoutError(verifyRes.error?.message || "Server payment verification failed.");
        return;
      }

      clearPendingTxRef(slug);
      if (typeof window !== "undefined" && verifyRes.data) {
        try {
          sessionStorage.setItem(LAST_VERIFIED_TX_STORAGE_KEY, JSON.stringify(verifyRes.data));
        } catch {
          // Ignore storage quota errors
        }
      }
      refreshAccess();
      setVerifiedTx(verifyRes.data);
      const refParam = encodeURIComponent(verifyRes.data?.reference || reference);
      router.replace(`/${slug}/billing/success?ref=${refParam}`);
    },
    [slug, refreshAccess, router]
  );

  useEffect(() => {
    async function loadPlan() {
      setLoadingPlan(true);
      const [res, gwRes] = await Promise.all([
        apiRequest(`/api/v1/subscriptions/plans/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/payments/gateway-status/`),
      ]);
      setLoadingPlan(false);
      if (res.success && Array.isArray(res.data)) {
        const match = res.data.find((p: any) => p.slug === selectedPlanSlug) || res.data[0];
        setPlan(match || null);
      }
      if (gwRes.success && gwRes.data) {
        setGatewayStatus(gwRes.data);
      }
    }
    loadPlan();
  }, [selectedPlanSlug, slug]);

  // Automatically verify when redirected back from Chapa / hosted gateway
  // (checks URL tx_ref OR stored pending checkout ref in case gateway strips query params)
  useEffect(() => {
    const targetRef = (returnedTxRef || readPendingTxRef(slug)).trim();
    if (!targetRef || autoVerifiedRef.current === targetRef) return;

    autoVerifiedRef.current = targetRef;
    verifyReference(targetRef, true);
  }, [returnedTxRef, slug, verifyReference]);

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

    const cleanReturnBase =
      typeof window !== "undefined"
        ? `${window.location.origin}/${slug}/billing/checkout?plan=${encodeURIComponent(plan.slug)}&cur=${
            paymentMethod === "STRIPE" ? "USD" : "ETB"
          }`
        : "";

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/checkout/`, {
      method: "POST",
      body: JSON.stringify({
        plan_slug: plan.slug,
        provider: paymentMethod,
        return_url: cleanReturnBase,
      }),
    });
    setIsProcessing(false);

    if (!res.success || !res.data) {
      setCheckoutError(res.error?.message || "Unable to initiate payment checkout.");
      return;
    }

    setCheckoutResult(res.data);
    if (res.data.reference) {
      savePendingTxRef(slug, res.data.reference);
    }

    // Redirect automatically to hosted Chapa / gateway page when checkout_url is returned
    if (res.data.checkout_url && typeof window !== "undefined") {
      window.location.href = res.data.checkout_url;
    }
  };

  const handleDownloadInvoicePdf = async (pdfUrl: string, invoiceNumber?: string) => {
    if (!pdfUrl) return;
    setDownloadingReceipt(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(resolveMediaUrl(pdfUrl), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setCheckoutError("Unable to download receipt PDF.");
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `Adera-${invoiceNumber || "Receipt"}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } finally {
      setDownloadingReceipt(false);
    }
  };

  const handleServerVerify = async () => {
    const ref = checkoutResult?.reference || returnedTxRef;
    if (!ref) return;
    await verifyReference(ref, false);
  };

  const displayAmount =
    paymentMethod === "STRIPE"
      ? `$${plan?.price_usd ?? "0.00"} USD`
      : `${plan?.price_etb ?? "0.00"} ETB`;

  const isFreePlan =
    plan &&
    ((paymentMethod === "STRIPE" && Number(plan.price_usd) <= 0) ||
      (paymentMethod !== "STRIPE" && Number(plan.price_etb) <= 0));

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B] dark:bg-[#14110E] dark:text-[#F4EDE2]">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 dark:border-[#342B22] dark:bg-[#1D1814] md:px-10">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/billing/plans`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B] dark:text-[#B9AA95] dark:hover:bg-[#2A221B] dark:hover:text-[#F4EDE2]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("checkout.title", "Secure Checkout")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#B9AA95]">
                {t("checkout.subtitle", "Chapa, Telebirr, Stripe, or verified Ethiopian Bank Transfer")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4A7C59] dark:text-[#7BBF8E]">
            <Lock className="h-4 w-4" />
            <span>{t("checkout.serverVerified", "Server-Verified Billing")}</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-6 py-8 md:px-10">
        {checkoutError && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {checkoutError}
          </div>
        )}

        {isAutoVerifying ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-12 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#C18B58]" />
            <p className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {t("checkout.verifyingReturn", "Confirming your payment with the gateway...")}
            </p>
            <p className="mt-1 font-mono text-xs text-[#736B5E] dark:text-[#B9AA95]">
              {returnedTxRef}
            </p>
          </div>
        ) : loadingPlan ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          </div>
        ) : !plan ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-8 text-center text-xs text-[#736B5E] dark:border-[#342B22] dark:bg-[#1D1814] dark:text-[#B9AA95]">
            Selected subscription plan was not found.
          </div>
        ) : verifiedTx ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#4A7C59] dark:bg-[#1E3324] dark:text-[#7BBF8E]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <p className="mt-4 font-serif text-xs font-semibold uppercase tracking-wider text-[#C18B58]">
              {t("checkout.verifiedTitle", "Payment Verified & Activated")}
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {plan.name}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#736B5E] dark:text-[#B9AA95]">
              Reference <strong className="font-mono">{verifiedTx.reference}</strong> ({verifiedTx.amount}{" "}
              {verifiedTx.currency}) was verified by the backend. Your workspace storage quota is updated.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {verifiedTx.chapa_receipt_url && (
                <a
                  href={verifiedTx.chapa_receipt_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#4A7C59]/40 bg-[#EAF3EC] px-5 py-2.5 text-xs font-semibold text-[#4A7C59] hover:bg-[#DCEDE0]"
                >
                  <span>{t("checkout.chapaReceipt", "Open Official Chapa Receipt")}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {verifiedTx.invoice_pdf_url && (
                <button
                  type="button"
                  disabled={downloadingReceipt}
                  onClick={() => handleDownloadInvoicePdf(verifiedTx.invoice_pdf_url, verifiedTx.invoice_number)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50 dark:border-[#342B22] dark:bg-[#221C17] dark:text-[#F4EDE2]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#C18B58]" />
                  <span>{downloadingReceipt ? "Preparing PDF..." : "Download Invoice PDF"}</span>
                </button>
              )}
              <Link
                href={`/${slug}/billing`}
                className="rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                {t("checkout.goBilling", "Go to Billing Hub")}
              </Link>
            </div>
          </div>
        ) : bankSubmittedTx ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              <Clock className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {tr("Bank Transfer Submitted for Verification")}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#736B5E] dark:text-[#B9AA95]">
              {tr("Reference")} <strong className="font-mono">{bankSubmittedTx.reference}</strong>{" "}
              {tr("is currently")} <strong>{tr("PENDING")}</strong>.{" "}
              {tr("Your subscription will activate once a Platform Administrator verifies the bank settlement reference.")}
            </p>
            <Link
              href={`/${slug}/billing`}
              className="mt-6 inline-block rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white"
            >
              {t("checkout.goBilling", "Return to Billing")}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="space-y-6 md:col-span-2">
              <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {t("checkout.selectMethod", "Select Payment Method")}
                </h3>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      id: "CHAPA",
                      label: "Chapa Checkout (Telebirr, CBEBirr, Awash & Cards)",
                      icon: CreditCard,
                    },
                    ...(gatewayStatus?.telebirr?.configured
                      ? [{ id: "TELEBIRR", label: "Telebirr Direct (ETB)", icon: Phone }]
                      : []),
                    ...(gatewayStatus?.stripe?.configured
                      ? [{ id: "STRIPE", label: "Stripe Card (USD)", icon: CreditCard }]
                      : []),
                    { id: "BANK_TRANSFER", label: "Manual Bank Transfer (ETB)", icon: Landmark },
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
                            ? "border-[#C18B58] bg-[#FAF5EE] text-[#C18B58] dark:bg-[#2B2118]"
                            : "border-[#EAE3D6] bg-white text-[#736B5E] dark:border-[#342B22] dark:bg-[#221C17] dark:text-[#B9AA95]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{g.label}</span>
                      </button>
                    );
                  })}
                </div>

                {checkoutResult ? (
                  <div className="mt-6 space-y-4 rounded-2xl border border-[#C18B58]/40 bg-[#FAF5EE] p-5 text-xs dark:bg-[#2B2118]">
                    <div>
                      <p className="font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                        Transaction Initiated: <span className="font-mono">{checkoutResult.reference}</span>
                      </p>
                      <p className="mt-1 text-[#736B5E] dark:text-[#B9AA95]">
                        Gateway: <strong>{checkoutResult.provider}</strong> · Amount:{" "}
                        <strong>
                          {checkoutResult.amount} {checkoutResult.currency}
                        </strong>
                        {checkoutResult.is_sandbox ? " · Sandbox Test Mode" : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {checkoutResult.checkout_url && (
                        <a
                          href={checkoutResult.checkout_url}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-4 py-2 font-semibold text-[#2B2B2B] dark:border-[#342B22] dark:bg-[#1D1814] dark:text-[#F4EDE2]"
                        >
                          <span>{t("checkout.openGateway", "Proceed to Hosted Checkout")}</span>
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
                          ? t("checkout.verifying", "Verifying...")
                          : t("checkout.confirmVerify", "Verify Payment with Server")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleGatewayCheckout} className="mt-6 space-y-4 text-xs">
                    {paymentMethod === "BANK_TRANSFER" ? (
                      <div className="space-y-3 rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-5 dark:border-[#342B22] dark:bg-[#221C17]">
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
                          Manual Bank Transfer Instructions
                        </p>
                        <p className="text-[#736B5E] dark:text-[#B9AA95]">
                          {tr("Transfer")} <strong>{plan.price_etb} ETB</strong>{" "}
                          {tr("to Adera (አደራ) Heritage PLC (CBE / Dashen / Awash) and enter your bank transaction reference below. An administrator will verify settlement before activating your plan.")}
                        </p>
                        <div>
                          <label className="mb-1 block font-semibold">{tr("Bank Used")} *</label>
                          <select
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5 dark:border-[#342B22] dark:bg-[#1D1814]"
                          >
                            <option value="Commercial Bank of Ethiopia (CBE)">
                              {tr("Commercial Bank of Ethiopia (CBE)")}
                            </option>
                            <option value="Dashen Bank">{tr("Dashen Bank")}</option>
                            <option value="Awash Bank">{tr("Awash Bank")}</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block font-semibold">{tr("Bank Transfer Reference Number")} *</label>
                          <input
                            type="text"
                            data-keyboard-mode="latin"
                            required
                            minLength={4}
                            value={bankRef}
                            onChange={(e) => setBankRef(e.target.value)}
                            placeholder={tr("e.g. FT2634890123")}
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5 dark:border-[#342B22] dark:bg-[#1D1814]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block font-semibold">{tr("Transfer Date / Note (Optional)")}</label>
                          <input
                            type="text"
                            value={bankNote}
                            onChange={(e) => setBankNote(e.target.value)}
                            placeholder={tr("Sender name or branch")}
                            className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5 dark:border-[#342B22] dark:bg-[#1D1814]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {paymentMethod === "CHAPA" && gatewayStatus?.chapa && (
                          <div
                            className={`rounded-2xl border p-4 text-xs ${
                              gatewayStatus.chapa.configured
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                          >
                            {gatewayStatus.chapa.configured ? (
                              <span>
                                <strong>{tr("Real Chapa Hosted Checkout Active")}</strong> (
                                {gatewayStatus.chapa.mode === "chapa_live_api"
                                  ? tr("Live Production Key")
                                  : tr("Chapa Test API Key")}
                                ) — {tr("You will be redirected directly to checkout.chapa.co to pay with Telebirr, CBEBirr, Awash, or Cards.")}
                              </span>
                            ) : (
                              <span>
                                <strong>{tr("Chapa API Key Not Configured:")}</strong>{" "}
                                {tr("Chapa checkout requires a real Chapa Test or Live key (")}
                                <code>CHAPA_SECRET_KEY=CHASECK_TEST-...</code>
                                {tr(") in backend environment variables so users redirect to")}{" "}
                                <code>checkout.chapa.co</code> {tr("and payments verify with Chapa. Use")}{" "}
                                <strong>{tr("Manual Bank Transfer")}</strong> {tr("until configured.")}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-5 text-[#736B5E] dark:border-[#342B22] dark:bg-[#221C17] dark:text-[#B9AA95]">
                          {isFreePlan ? (
                            <span>
                              {tr("This plan is currently priced at 0.00. Choose a paid subscription tier on the Plans page to run a Chapa checkout.")}
                            </span>
                          ) : (
                            <span>
                              {tr("Clicking below creates an official server-side transaction record and prepares your")}{" "}
                              <strong>{paymentMethod}</strong>{" "}
                              {tr("checkout session (supports CBEBirr, Telebirr, Awash, and Cards via Chapa).")}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        isProcessing ||
                        Boolean(isFreePlan) ||
                        (paymentMethod === "CHAPA" && Boolean(gatewayStatus?.chapa) && !gatewayStatus.chapa.configured)
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C18B58] py-3 text-xs font-semibold text-white shadow-md hover:bg-[#A97544] disabled:opacity-50"
                    >
                      {isProcessing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{t("checkout.verifying", "Processing...")}</span>
                        </>
                      ) : paymentMethod === "BANK_TRANSFER" ? (
                        <span>{tr("Submit Bank Transfer for Verification")}</span>
                      ) : (
                        <span>{tr("Initiate Checkout")} ({paymentMethod})</span>
                      )}
                    </button>

                    <p className="text-center text-[11px] text-[#736B5E] dark:text-[#B9AA95]">
                      {tr("By completing checkout, you agree to our")}{" "}
                      <Link href="/terms" className="font-semibold text-[#C18B58] hover:underline">
                        {t("pub.terms", "Terms of Service")}
                      </Link>{" "}
                      {tr("and")}{" "}
                      <Link href="/privacy" className="font-semibold text-[#C18B58] hover:underline">
                        {t("pub.privacy", "Privacy Policy")}
                      </Link>.
                    </p>
                  </form>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 text-xs shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
                <h4 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {t("checkout.orderSummary", "Order Summary")}
                </h4>
                <div className="mt-4 space-y-2 border-b border-[#F2ECE1] pb-4 text-[#736B5E] dark:border-[#342B22] dark:text-[#B9AA95]">
                  <div className="flex justify-between">
                    <span>{t("checkout.selectedPlan", "Selected Plan")}:</span>
                    <span className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">{plan.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("checkout.interval", "Interval")}:</span>
                    <span>{plan.billing_interval}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("checkout.storageQuota", "Storage Quota")}:</span>
                    <span>{plan.storage_limit_gb} GB</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("checkout.memberLimit", "Member Limit")}:</span>
                    <span>{plan.member_limit}</span>
                  </div>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <span className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                    {t("checkout.totalDue", "Total Due")}:
                  </span>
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

export default function BillingCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F1E9] dark:bg-[#14110E]">
          <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
        </div>
      }
    >
      <BillingCheckoutContent />
    </Suspense>
  );
}
