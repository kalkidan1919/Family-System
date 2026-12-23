"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Receipt,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

const LAST_VERIFIED_TX_STORAGE_KEY = "kinkeep_last_verified_tx";

interface TransactionRecord {
  id: string;
  reference: string;
  provider: string;
  provider_tx_id: string;
  amount: string;
  currency: string;
  status: string;
  payment_method_type?: string;
  plan_name?: string;
  plan_slug?: string;
  invoice_id?: string | null;
  invoice_number?: string;
  invoice_pdf_url?: string;
  chapa_receipt_url?: string;
  completed_at?: string | null;
  created_at?: string;
}

function readCachedVerifiedTx(refParam: string): TransactionRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(LAST_VERIFIED_TX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TransactionRecord;
    if (!parsed?.reference) return null;
    if (!refParam || parsed.reference === refParam) {
      return parsed;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

function BillingSuccessContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "family";
  const refParam = (
    searchParams.get("ref") ||
    searchParams.get("tx_ref") ||
    searchParams.get("trx_ref") ||
    ""
  ).trim();
  const { t, tr } = useLanguage();
  const { refreshAccess } = useWorkspaceAccess();

  const [tx, setTx] = useState<TransactionRecord | null>(() => readCachedVerifiedTx(refParam));
  const [loading, setLoading] = useState(() => !readCachedVerifiedTx(refParam));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const loadedKeyRef = useRef<string>("");
  const hasCachedTxRef = useRef(Boolean(tx));
  const refreshAccessRef = useRef(refreshAccess);
  refreshAccessRef.current = refreshAccess;

  useEffect(() => {
    const cacheKey = `${slug}::${refParam}`;
    if (hasCachedTxRef.current) {
      hasCachedTxRef.current = false;
      loadedKeyRef.current = cacheKey;
      setLoading(false);
      return;
    }
    if (loadedKeyRef.current === cacheKey) return;
    loadedKeyRef.current = cacheKey;

    let cancelled = false;
    async function loadSuccessTransaction() {
      setLoading(true);
      setErrorMsg(null);

      // 1. Check recorded family payment transactions first (no redundant gateway call if already COMPLETED)
      const listRes = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/transactions/`);
      if (cancelled) return;

      if (listRes.success && Array.isArray(listRes.data)) {
        const matched = refParam
          ? listRes.data.find((item: TransactionRecord) => item.reference === refParam)
          : listRes.data.find((item: TransactionRecord) => item.status === "COMPLETED");

        if (matched && matched.status === "COMPLETED") {
          setTx(matched);
          setLoading(false);
          return;
        }
      }

      // 2. Only invoke server verification if a reference was provided and not yet COMPLETED
      if (refParam) {
        const verifyRes = await apiRequest(`/api/v1/families/by-slug/${slug}/payments/verify/`, {
          method: "POST",
          body: JSON.stringify({ reference: refParam }),
        });
        if (cancelled) return;
        if (verifyRes.success && verifyRes.data) {
          setTx(verifyRes.data);
          refreshAccessRef.current();
          setLoading(false);
          return;
        }
      }

      setErrorMsg(tr("We could not find a completed payment record yet. Check Billing Hub for your latest status."));
      setLoading(false);
    }

    loadSuccessTransaction();
    return () => {
      cancelled = true;
    };
  }, [slug, refParam]);

  const handleDownloadPdf = async () => {
    if (!tx?.invoice_pdf_url) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(resolveMediaUrl(tx.invoice_pdf_url), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg(tr("Unable to download invoice PDF receipt right now."));
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `KinKeep-${tx.invoice_number || tx.reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      setErrorMsg(tr("Network error while downloading PDF receipt."));
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="min-h-[80vh] bg-[#F6F1E9] px-4 py-10 text-[#2B2B2B] dark:bg-[#14110E] dark:text-[#F4EDE2]">
      <div className="mx-auto max-w-2xl">
        {loading ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-12 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#C18B58]" />
            <p className="mt-4 font-serif text-lg font-bold">
              {t("checkout.verifyingReturn", "Confirming your payment and generating your receipt...")}
            </p>
          </div>
        ) : tx ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-8 shadow-lg dark:border-[#342B22] dark:bg-[#1D1814] md:p-10">
            <div className="text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#4A7C59] dark:bg-[#1E3324] dark:text-[#7BBF8E]">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <p className="mt-4 font-serif text-xs font-semibold uppercase tracking-widest text-[#4A7C59] dark:text-[#7BBF8E]">
                {t("checkout.verifiedTitle", "Payment Successful & Subscription Activated")}
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {tx.plan_name || tr("Paid Plan Active")}
              </h1>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#736B5E] dark:text-[#B9AA95]">
                {tr("Your payment has been verified by the server and your family workspace quota has been upgraded.")}
              </p>
            </div>

            {errorMsg && (
              <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                {tr(errorMsg)}
              </div>
            )}

            <div className="mt-8 rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-5 text-xs dark:border-[#342B22] dark:bg-[#221C17]">
              <div className="mb-3 flex items-center gap-2 font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                <Receipt className="h-4 w-4 text-[#C18B58]" />
                <span>{tr("Payment & Receipt Summary")}</span>
              </div>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("Amount Paid")}</dt>
                  <dd className="mt-0.5 font-serif text-base font-bold">
                    {tx.amount} {tx.currency}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("Payment Gateway")}</dt>
                  <dd className="mt-0.5 font-semibold">
                    {tx.provider}
                    {tx.payment_method_type ? ` (${tx.payment_method_type})` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("KinKeep Reference")}</dt>
                  <dd className="mt-0.5 font-mono font-semibold">{tx.reference}</dd>
                </div>
                {tx.provider_tx_id && tx.provider_tx_id !== tx.reference && (
                  <div>
                    <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("Chapa Reference ID")}</dt>
                    <dd className="mt-0.5 font-mono font-semibold">{tx.provider_tx_id}</dd>
                  </div>
                )}
                {tx.invoice_number && (
                  <div>
                    <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("Invoice Number")}</dt>
                    <dd className="mt-0.5 font-mono font-semibold">{tx.invoice_number}</dd>
                  </div>
                )}
                {tx.completed_at && (
                  <div>
                    <dt className="text-[11px] text-[#736B5E] dark:text-[#B9AA95]">{tr("Verified At")}</dt>
                    <dd className="mt-0.5">{new Date(tx.completed_at).toLocaleString()}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
              {tx.provider === "CHAPA" && !tx.chapa_receipt_url && (
                <p className="w-full text-center text-[11px] text-[#736B5E] dark:text-[#B9AA95]">
                  {tr("Chapa Test Mode payments do not generate a public chapa.link page; download your official KinKeep PDF receipt below.")}
                </p>
              )}

              {tx.chapa_receipt_url && (
                <a
                  href={tx.chapa_receipt_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#4A7C59]/40 bg-[#EAF3EC] px-5 py-3 text-xs font-semibold text-[#4A7C59] transition hover:bg-[#DCEDE0] dark:bg-[#1E3324] dark:text-[#7BBF8E]"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>{tr("View / Download Chapa Receipt")}</span>
                </a>
              )}

              {tx.invoice_pdf_url && (
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAE3D6] bg-white px-5 py-3 text-xs font-semibold text-[#2B2B2B] transition hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50 dark:border-[#342B22] dark:bg-[#221C17] dark:text-[#F4EDE2]"
                >
                  {downloadingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#C18B58]" />
                  ) : (
                    <Download className="h-4 w-4 text-[#C18B58]" />
                  )}
                  <span>
                    {downloadingPdf ? tr("Preparing PDF...") : tr("Download Official Receipt (PDF)")}
                  </span>
                </button>
              )}

              <Link
                href={`/${slug}/billing`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C18B58] px-6 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-[#A97544]"
              >
                <FileText className="h-4 w-4" />
                <span>{t("checkout.goBilling", "Go to Subscription & Billing")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <AlertCircle className="mx-auto h-9 w-9 text-[#C18B58]" />
            <h1 className="mt-4 font-serif text-xl font-bold">{tr("Payment Status Not Confirmed Yet")}</h1>
            <p className="mt-2 text-xs text-[#736B5E] dark:text-[#B9AA95]">
              {errorMsg ? tr(errorMsg) : tr("Please check your Billing Hub for transaction details.")}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href={`/${slug}/billing`}
                className="rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                {tr("Go to Billing Hub")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BillingSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[80vh] bg-[#F6F1E9] px-4 py-10 dark:bg-[#14110E]">
          <div className="mx-auto max-w-2xl rounded-3xl border border-[#EAE3D6] bg-white p-12 text-center shadow-lg dark:border-[#342B22] dark:bg-[#1D1814]">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#C18B58]" />
          </div>
        </div>
      }
    >
      <BillingSuccessContent />
    </Suspense>
  );
}
