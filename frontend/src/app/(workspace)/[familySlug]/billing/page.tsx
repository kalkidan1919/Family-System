"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  CreditCard,
  HardDrive,
  Users,
  Download,
  CheckCircle2,
  Sparkles,
  Receipt,
  FileText,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { StorageQuotaBanner } from "@/components/billing/StorageQuotaBanner";

interface LiveInvoice {
  rawId: string;
  invoiceNumber: string;
  date: string;
  plan: string;
  amount: string;
  status: string;
  pdfUrl: string;
}

export default function SubscriptionBillingPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [subData, setSubData] = useState<any>(null);
  const [storageData, setStorageData] = useState<any>(null);
  const [invoices, setInvoices] = useState<LiveInvoice[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [billingError, setBillingError] = useState<string | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setBillingError(null);
    const [subRes, storRes, invRes, txRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${slug}/subscription/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/storage/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/invoices/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/payments/transactions/`),
    ]);

    if (subRes.success && subRes.data) setSubData(subRes.data);
    if (storRes.success && storRes.data) setStorageData(storRes.data);
    if (!subRes.success) {
      setBillingError(tr(subRes.error?.message || "Unable to load billing information."));
    }

    if (invRes.success && Array.isArray(invRes.data)) {
      setInvoices(
        invRes.data.map((inv: any) => ({
          rawId: inv.id,
          invoiceNumber: inv.invoice_number,
          date: inv.created_at
            ? new Date(inv.created_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "",
          plan: inv.line_items?.[0]?.description || "Subscription Plan",
          amount: `${inv.amount} ${inv.currency}`,
          status: inv.status || "PAID",
          pdfUrl: inv.pdf_url || `/api/v1/families/by-slug/${slug}/invoices/${inv.id}/receipt/`,
        }))
      );
    } else {
      setInvoices([]);
    }

    if (txRes.success && Array.isArray(txRes.data)) {
      setTransactions(txRes.data);
    } else {
      setTransactions([]);
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handleDownloadInvoice = async (inv: LiveInvoice) => {
    setDownloadingId(inv.rawId);
    setBillingError(null);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(resolveMediaUrl(inv.pdfUrl), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setBillingError(tr("Unable to download invoice PDF receipt."));
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `Adera-${inv.invoiceNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      setBillingError(tr("Network error while downloading PDF receipt."));
    } finally {
      setDownloadingId(null);
    }
  };

  const currentPlan = subData?.plan;
  const currentPlanName = currentPlan?.name || "Free Heritage";
  const currentPlanSlug = currentPlan?.slug || "free-heritage";
  const isPaidPlan =
    Number(currentPlan?.price_etb || 0) > 0;
  const intervalLabel =
    currentPlan?.billing_interval === "ANNUAL" ? "Annual billing" : "Monthly billing";
  const periodEndFormatted = subData?.current_period_end
    ? new Date(subData.current_period_end).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;
  const renewalPrice = `${Number(currentPlan?.price_etb || 0).toLocaleString()} ETB`;

  // Only a recent checkout can still be paid; older ones were abandoned
  const pendingChapaTx = transactions.find(
    (tx) =>
      tx.status === "PENDING" &&
      tx.provider === "CHAPA" &&
      Date.now() - new Date(tx.created_at).getTime() < 24 * 60 * 60 * 1000
  );

  const usedMb = storageData?.storage_used_mb ?? 0;
  const usedGb = storageData?.storage_used_gb ?? 0;
  const limitGb = storageData?.storage_limit_gb ?? 1;
  const usagePercent = storageData?.usage_percentage ?? 0;
  const isNearLimit = Boolean(storageData?.is_near_limit);
  const membersCount = storageData?.active_members_count ?? 0;
  const memberLimit = storageData?.member_limit ?? currentPlan?.member_limit ?? 5;

  const latestCompletedTx =
    transactions.find((tx) => tx.status === "COMPLETED") || transactions[0] || null;

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-6 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
              <Receipt className="h-4 w-4" />
              <span>{t("nav.billing", "Subscription")}</span>
            </div>
            <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#F4EDE2] md:text-3xl">
              {t("billing.title", "Subscription & Billing Hub")}
            </h1>
            <p className="mt-1 text-sm text-[#736B5E] dark:text-[#B9AA95]">
              {t("billing.subtitle", "Manage your family subscription tier, real-time storage quota, Chapa/bank payments, and receipts.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/${slug}/billing/export`}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#EAE3D6] dark:hover:bg-[#2D241C]"
            >
              <Download className="h-4 w-4 text-brand-ink" />
              <span>{t("billing.exportTitle", "Offline Archive")}</span>
            </Link>
            <Link
              href={`/${slug}/billing/plans`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Sparkles className="h-4 w-4" />
              <span>{t("billing.changePlan", isPaidPlan ? "Change Plan" : "Upgrade Plan")}</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        {billingError && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {billingError}
          </div>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-14">
            <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
          </div>
        ) : (
          <>
            {(isNearLimit || Boolean(storageData?.is_storage_full)) && (
              <StorageQuotaBanner
                slug={slug}
                storageData={storageData}
                className="mb-6"
              />
            )}
            {/* Active Plan Card */}
            <div className="rounded-3xl border border-[#C18B58]/30 bg-gradient-to-r from-white via-[#FAF5EE] to-white dark:from-[#1D1814] dark:via-[#231D17] dark:to-[#1D1814] p-6 shadow-sm md:p-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brand px-3 py-0.5 text-[12px] font-semibold text-white">
                      {tr(subData?.status || "ACTIVE")}
                    </span>
                    <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr(intervalLabel)}</span>
                  </div>
                  <h2 className="mt-2 font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {currentPlanName}
                  </h2>
                  <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {isPaidPlan && periodEndFormatted ? (
                      <>
                        {subData?.is_active_subscription === false ? tr("Ended on") : tr("Active until")} <strong>{periodEndFormatted}</strong> &bull; <strong>{renewalPrice}</strong>
                        <br />
                        {tr("Plans do not renew by themselves. Renew early and your remaining days are kept.")}
                      </>
                    ) : (
                      <>{tr("Upgrade via Chapa or bank transfer for more storage and QR guest uploads.")}</>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/${slug}/billing/plans`}
                    className="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
                  >
                    {currentPlanSlug === "free-heritage" ? tr("Upgrade Plan") : tr("Change Plan")}
                  </Link>
                  {isPaidPlan && (
                    <Link
                      href={`/${slug}/billing/checkout?plan=${encodeURIComponent(currentPlanSlug)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#C18B58] bg-white px-5 py-2.5 text-xs font-semibold text-[#8E5C36] hover:bg-[#FAF5EE] dark:bg-[#141417] dark:text-[#D9A878]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{tr("Renew plan")}</span>
                    </Link>
                  )}
                </div>
              </div>

              {/* Quick Live Metrics */}
              <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[#EAE3D6] dark:border-[#242429] pt-6 sm:grid-cols-3">
                <Link
                  href={`/${slug}/billing/storage`}
                  className="flex items-center justify-between rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-4 transition hover:border-[#C18B58]"
                >
                  <div>
                    <span className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Vault Storage")}</span>
                    <p className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {usedMb} MB ({usedGb} GB) / {limitGb} GB
                    </p>
                    <div className="mt-1.5 h-1.5 w-32 rounded-full bg-[#EAE3D6]">
                      <div
                        className="h-full rounded-full bg-[#C18B58]"
                        style={{ width: `${Math.min(usagePercent, 100)}%` }}
                      />
                    </div>
                  </div>
                  <HardDrive className="h-5 w-5 text-brand-ink" />
                </Link>

                <div className="flex items-center justify-between rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-4">
                  <div>
                    <span className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Family Relatives")}</span>
                    <p className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {membersCount} / {memberLimit} {tr("Members")}
                    </p>
                  </div>
                  <Users className="h-5 w-5 text-brand-ink" />
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-4">
                  <div>
                    <span className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Latest Payment")}</span>
                    <p className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {latestCompletedTx
                        ? `${tr(latestCompletedTx.provider)} (${latestCompletedTx.currency} ${latestCompletedTx.amount})`
                        : tr("Free Tier Active")}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {latestCompletedTx
                        ? `${tr(latestCompletedTx.status)} · ${latestCompletedTx.reference}`
                        : tr("Pay seamlessly via Chapa or Bank Transfer")}
                    </p>
                    {latestCompletedTx?.chapa_receipt_url && (
                      <a
                        href={latestCompletedTx.chapa_receipt_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-block text-[11px] font-semibold text-[#3F6B4C] dark:text-[#7BC894] hover:underline"
                      >
                        {tr("View Chapa Receipt")} &rarr;
                      </a>
                    )}
                  </div>
                  <CreditCard className="h-5 w-5 text-brand-ink" />
                </div>
              </div>
            </div>

            {/* Payment Transactions & Invoices History */}
            <div className="mt-10 rounded-3xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] shadow-sm overflow-hidden">
              <div className="border-b border-[#EAE3D6] dark:border-[#242429] px-6 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {t("billing.invoicesTitle", "Invoices & Receipts")} ({invoices.length})
                  </h3>
                  <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Official PDF receipts generated for every verified payment")}
                  </p>
                </div>
                {pendingChapaTx && (
                  <Link
                    href={`/${slug}/billing/checkout?ref=${encodeURIComponent(pendingChapaTx.reference)}`}
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    {tr("Unfinished payment: check status")} &rarr;
                  </Link>
                )}
              </div>

              {invoices.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("No paid invoices yet. When you subscribe to a plan with Chapa, receipts appear here automatically.")}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                      <tr>
                        <th className="py-3.5 pl-6 pr-3">{tr("Invoice Number")}</th>
                        <th className="px-3 py-3.5">{tr("Date")}</th>
                        <th className="px-3 py-3.5">{tr("Plan Description")}</th>
                        <th className="px-3 py-3.5">{tr("Amount Paid")}</th>
                        <th className="px-3 py-3.5">{tr("Status")}</th>
                        <th className="py-3.5 pl-3 pr-6 text-right">{tr("Download Receipt")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {invoices.map((inv) => (
                        <tr key={inv.rawId} className="transition hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                          <td className="py-4 pl-6 pr-3 font-mono font-semibold">
                            {inv.invoiceNumber}
                          </td>
                          <td className="px-3 py-4 text-[#736B5E] dark:text-[#A1A1AA]">{inv.date}</td>
                          <td className="px-3 py-4 font-medium">{inv.plan}</td>
                          <td className="px-3 py-4 font-serif font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {inv.amount}
                          </td>
                          <td className="px-3 py-4">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3EC] px-2.5 py-0.5 text-[12px] font-semibold text-[#3F6B4C] dark:text-[#7BC894]">
                              <CheckCircle2 className="h-3 w-3" />
                              {tr(inv.status)}
                            </span>
                          </td>
                          <td className="py-4 pl-3 pr-6 text-right">
                            <button
                              type="button"
                              disabled={downloadingId === inv.rawId}
                              onClick={() => handleDownloadInvoice(inv)}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50"
                            >
                              <FileText className="h-3.5 w-3.5 text-brand-ink" />
                              <span>
                                {downloadingId === inv.rawId ? tr("Preparing...") : tr("PDF Receipt")}
                              </span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

    </div>
  );
}
