"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Search,
  Layers,
  Plus,
  Edit3,
  X,
  HardDrive,
  Download,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

type BillingTab = "payments" | "subscriptions" | "plans" | "storage";

export default function AdminBillingPage() {
  const { tr } = useLanguage();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<BillingTab>("payments");

  // Payments state
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<any>({});
  const [paymentPagination, setPaymentPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL");
  const [paymentProviderFilter, setPaymentProviderFilter] = useState("ALL");
  const [paymentCurrencyFilter, setPaymentCurrencyFilter] = useState("ALL");
  const [paymentDateFrom, setPaymentDateFrom] = useState("");
  const [paymentDateTo, setPaymentDateTo] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [exportingPayments, setExportingPayments] = useState(false);

  // Reconciliation modal
  const [reconcileTx, setReconcileTx] = useState<any>(null);
  const [targetStatus, setTargetStatus] = useState<"COMPLETED" | "FAILED">("COMPLETED");
  const [verificationRef, setVerificationRef] = useState("");
  const [reconcileReason, setReconcileReason] = useState("");
  const [reconciling, setReconciling] = useState(false);

  // Subscriptions state
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [subSummary, setSubSummary] = useState<any>({});
  const [subPagination, setSubPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });
  const [subPage, setSubPage] = useState(1);
  const [subStatusFilter, setSubStatusFilter] = useState("ALL");
  const [subSearch, setSubSearch] = useState("");

  // Manage subscription modal
  const [manageSub, setManageSub] = useState<any>(null);
  const [subAction, setSubAction] = useState("RENEW");
  const [subPlanSlug, setSubPlanSlug] = useState("");
  const [subExtendDays, setSubExtendDays] = useState("30");
  const [subReason, setSubReason] = useState("");
  const [managingSub, setManagingSub] = useState(false);

  // Plans state
  const [plans, setPlans] = useState<any[]>([]);
  const [editingPlan, setEditingPlan] = useState<any>(null);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [planModalError, setPlanModalError] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    name: "",
    slug: "",
    tagline: "",
    price_etb: "0.00",
    price_usd: "0.00",
    billing_interval: "MONTHLY",
    storage_limit_gb: "25",
    member_limit: "25",
    is_active: true,
  });
  const [savingPlan, setSavingPlan] = useState(false);

  const slugifyPlanName = (raw: string) =>
    raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");

  const formatApiError = (res: any, fallback: string) => {
    const details = res?.error?.details;
    if (details && typeof details === "object") {
      const lines = Object.entries(details)
        .map(([field, msgs]) => {
          const text = Array.isArray(msgs) ? msgs.join(" ") : String(msgs);
          return field === "non_field_errors" ? text : `${field.replace(/_/g, " ")}: ${text}`;
        })
        .filter(Boolean);
      if (lines.length > 0) return lines.join(" • ");
    }
    return res?.error?.message || fallback;
  };

  // Storage state
  const [storageOverview, setStorageOverview] = useState<any>(null);
  const [reconcilingStorage, setReconcilingStorage] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "subscriptions" || tab === "plans" || tab === "payments" || tab === "storage") {
      setActiveTab(tab);
    }
    const q = searchParams.get("search");
    if (q !== null) {
      setPaymentSearch(q);
      setPaymentPage(1);
    }
    const st = searchParams.get("status");
    if (st) {
      setPaymentStatusFilter(st.toUpperCase());
      setPaymentPage(1);
    }
  }, [searchParams]);

  const buildPaymentParams = useCallback(() => {
    const params = new URLSearchParams({ page: String(paymentPage) });
    if (paymentStatusFilter !== "ALL") params.set("status", paymentStatusFilter);
    if (paymentProviderFilter !== "ALL") params.set("provider", paymentProviderFilter);
    if (paymentCurrencyFilter !== "ALL") params.set("currency", paymentCurrencyFilter);
    if (paymentDateFrom) params.set("date_from", paymentDateFrom);
    if (paymentDateTo) params.set("date_to", paymentDateTo);
    if (paymentSearch.trim()) params.set("search", paymentSearch.trim());
    return params;
  }, [paymentPage, paymentStatusFilter, paymentProviderFilter, paymentCurrencyFilter, paymentDateFrom, paymentDateTo, paymentSearch]);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = buildPaymentParams();
    const res: any = await apiRequest(`/api/v1/platform-admin/payments/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setPayments(res.data);
      if (res.summary) setPaymentSummary(res.summary);
      if (res.pagination) setPaymentPagination(res.pagination);
    } else {
      setPayments([]);
      setErrorMsg(tr(res.error?.message || "Failed to load payment records."));
    }
  }, [buildPaymentParams]);

  const loadSubscriptions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(subPage) });
    if (subStatusFilter !== "ALL") params.set("status", subStatusFilter);
    if (subSearch.trim()) params.set("search", subSearch.trim());

    const [res, planRes]: any = await Promise.all([
      apiRequest(`/api/v1/platform-admin/subscriptions/?${params.toString()}`),
      apiRequest(`/api/v1/platform-admin/plans/`),
    ]);
    setLoading(false);
    if (planRes.success && Array.isArray(planRes.data)) setPlans(planRes.data);
    if (res.success && Array.isArray(res.data)) {
      setSubscriptions(res.data);
      if (res.summary) setSubSummary(res.summary);
      if (res.pagination) setSubPagination(res.pagination);
    } else {
      setSubscriptions([]);
      setErrorMsg(tr(res.error?.message || "Failed to load subscriptions."));
    }
  }, [subPage, subStatusFilter, subSearch]);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/plans/`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setPlans(res.data);
    } else {
      setPlans([]);
      setErrorMsg(tr(res.error?.message || "Failed to load plans."));
    }
  }, []);

  const loadStorage = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/storage/`);
    setLoading(false);
    if (res.success && res.data) {
      setStorageOverview(res.data);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to load platform storage overview."));
    }
  }, []);

  useEffect(() => {
    if (activeTab === "payments") loadPayments();
    if (activeTab === "subscriptions") loadSubscriptions();
    if (activeTab === "plans") loadPlans();
    if (activeTab === "storage") loadStorage();
  }, [activeTab, loadPayments, loadSubscriptions, loadPlans, loadStorage]);

  const handleExportPayments = async () => {
    setExportingPayments(true);
    try {
      const params = buildPaymentParams();
      params.set("export", "csv");
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(`/api/v1/platform-admin/payments/?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg(tr("Failed to export payments CSV."));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "adera-payments.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg(tr("Network error exporting payments CSV."));
    } finally {
      setExportingPayments(false);
    }
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTx) return;
    if (
      !(await confirm(`${tr("Confirm reconciling transaction")} ${reconcileTx.reference} (${reconcileTx.status} -> ${targetStatus})?`))
    ) {
      return;
    }
    setReconciling(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/payments/${reconcileTx.id}/reconcile/`, {
      method: "POST",
      body: JSON.stringify({
        target_status: targetStatus,
        verification_reference: verificationRef.trim(),
        reason: reconcileReason.trim(),
      }),
    });
    setReconciling(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Reconciliation rejected."));
      return;
    }
    setSuccessMsg(tr(res.message || "Payment transaction reconciled safely."));
    setReconcileTx(null);
    setVerificationRef("");
    setReconcileReason("");
    loadPayments();
  };

  const handleManageSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageSub) return;
    if (!(await confirm(`${tr("Confirm action")} (${tr(subAction)}) — ${manageSub.family_name}?`))) return;
    setManagingSub(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/subscriptions/${manageSub.id}/manage/`, {
      method: "POST",
      body: JSON.stringify({
        action: subAction,
        plan_slug: subPlanSlug,
        extend_days: Number(subExtendDays || 30),
        reason: subReason.trim(),
      }),
    });
    setManagingSub(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to update subscription."));
      return;
    }
    setSuccessMsg(tr(res.message || "Subscription updated."));
    setManageSub(null);
    setSubReason("");
    loadSubscriptions();
  };

  const handleReconcileStorage = async () => {
    if (!(await confirm(tr("Reconcile all local MediaAsset records against physical disk files?")))) return;
    setReconcilingStorage(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/storage/`, { method: "POST" });
    setReconcilingStorage(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Storage reconciliation failed."));
      return;
    }
    const r = res.data?.reconciliation || {};
    setSuccessMsg(
      `Storage reconciled: ${r.verified_local_files ?? 0} verified, ${r.size_corrected ?? 0} sizes updated, ${r.missing_marked_failed ?? 0} missing marked failed.`
    );
    if (res.data?.overview) setStorageOverview(res.data.overview);
  };

  const openPlanEditor = (plan?: any) => {
    setPlanModalError(null);
    setErrorMsg(null);
    if (plan) {
      setEditingPlan(plan);
      setSlugManuallyEdited(true);
      setPlanForm({
        name: plan.name,
        slug: plan.slug,
        tagline: plan.tagline || "",
        price_etb: String(plan.price_etb),
        price_usd: String(plan.price_usd),
        billing_interval: plan.billing_interval,
        storage_limit_gb: String(plan.storage_limit_gb),
        member_limit: String(plan.member_limit),
        is_active: Boolean(plan.is_active),
      });
    } else {
      setEditingPlan(null);
      setSlugManuallyEdited(false);
      setPlanForm({
        name: "",
        slug: "",
        tagline: "",
        price_etb: "0.00",
        price_usd: "0.00",
        billing_interval: "MONTHLY",
        storage_limit_gb: "25",
        member_limit: "25",
        is_active: true,
      });
    }
    setShowPlanModal(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanModalError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    const normalizedSlug = slugifyPlanName(planForm.slug || planForm.name);
    if (!normalizedSlug) {
      setPlanModalError("Please enter a valid slug (lowercase letters, numbers, and hyphens only).");
      return;
    }

    const storageGb = Number(planForm.storage_limit_gb);
    if (!Number.isFinite(storageGb) || storageGb <= 0) {
      setPlanModalError("Storage (GB) must be greater than 0.");
      return;
    }

    const etbNum = Number(planForm.price_etb);
    const usdNum = Number(planForm.price_usd);
    if (!Number.isFinite(etbNum) || etbNum < 0 || !Number.isFinite(usdNum) || usdNum < 0) {
      setPlanModalError("Prices in ETB and USD must be valid non-negative numbers.");
      return;
    }

    const memberLimit = Math.floor(Number(planForm.member_limit));
    if (!Number.isFinite(memberLimit) || memberLimit < 1) {
      setPlanModalError("Member Limit must be at least 1.");
      return;
    }

    setSavingPlan(true);
    const storageBytes = Math.round(storageGb * 1024 * 1024 * 1024);
    const payload = {
      name: planForm.name.trim(),
      slug: normalizedSlug,
      tagline: planForm.tagline.trim(),
      price_etb: etbNum.toFixed(2),
      price_usd: usdNum.toFixed(2),
      billing_interval: planForm.billing_interval,
      storage_limit_bytes: storageBytes,
      member_limit: memberLimit,
      is_active: planForm.is_active,
    };

    const res = editingPlan
      ? await apiRequest(`/api/v1/platform-admin/plans/${editingPlan.id}/`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        })
      : await apiRequest(`/api/v1/platform-admin/plans/`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
    setSavingPlan(false);
    if (!res.success) {
      const msg = formatApiError(res, "Failed to save plan.");
      setPlanModalError(msg);
      setErrorMsg(msg);
      return;
    }
    setSuccessMsg(res.message || tr("Subscription plan saved."));
    setShowPlanModal(false);
    loadPlans();
  };

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] md:text-3xl">
            {tr("Subscriptions, Plans, Payments & Storage")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Monitor Family Space subscriptions, manage pricing tiers, reconcile payments, and verify storage usage.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-1">
          {[
            { id: "payments", label: "Payments", icon: CreditCard },
            { id: "subscriptions", label: "Subscriptions", icon: CheckCircle2 },
            { id: "plans", label: "Plans", icon: Layers },
            { id: "storage", label: "Storage Ledger", icon: HardDrive },
          ].map((tabItem) => {
            const Icon = tabItem.icon;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setActiveTab(tabItem.id as BillingTab);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === tabItem.id
                    ? "bg-brand text-white"
                    : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tr(tabItem.label)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="mt-6 rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-4 text-xs text-[#2B5338] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TAB 1: PAYMENTS */}
      {activeTab === "payments" && (
        <div className="mt-8 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
              <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Completed Revenue (ETB)")}</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {Number(paymentSummary.completed_etb || 0).toLocaleString()} ETB
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
              <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Completed Revenue (USD)")}</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                ${Number(paymentSummary.completed_usd || 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
              <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Pending / Initiated")}</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-amber-700">
                {paymentSummary.pending_count ?? 0}
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
              <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Failed Transactions")}</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#9A3B3B]">
                {paymentSummary.failed_count ?? 0}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {["ALL", "COMPLETED", "PENDING", "INITIATED", "FAILED", "REFUNDED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setPaymentPage(1);
                    setPaymentStatusFilter(st);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    paymentStatusFilter === st
                      ? "bg-brand text-white"
                      : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#736B5E] dark:text-[#A1A1AA]"
                  }`}
                >
                  {tr(st)}
                </button>
              ))}
              <select
                value={paymentProviderFilter}
                onChange={(e) => {
                  setPaymentPage(1);
                  setPaymentProviderFilter(e.target.value);
                }}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
              >
                <option value="ALL">{tr("All Gateways")}</option>
                <option value="TELEBIRR">Telebirr</option>
                <option value="CHAPA">Chapa</option>
                <option value="STRIPE">Stripe</option>
                <option value="BANK_TRANSFER">{tr("Bank Transfer")}</option>
              </select>
              <select
                value={paymentCurrencyFilter}
                onChange={(e) => {
                  setPaymentPage(1);
                  setPaymentCurrencyFilter(e.target.value);
                }}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
              >
                <option value="ALL">{tr("All Currencies")}</option>
                <option value="ETB">ETB</option>
                <option value="USD">USD</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={paymentDateFrom}
                  onChange={(e) => {
                    setPaymentPage(1);
                    setPaymentDateFrom(e.target.value);
                  }}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5"
                />
                <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("to")}</span>
                <input
                  type="date"
                  value={paymentDateTo}
                  onChange={(e) => {
                    setPaymentPage(1);
                    setPaymentDateTo(e.target.value);
                  }}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-faint" />
                  <input
                    type="text"
                    value={paymentSearch}
                    onChange={(e) => {
                      setPaymentPage(1);
                      setPaymentSearch(e.target.value);
                    }}
                    placeholder={tr("Search reference, tx ID, family...")}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-8 pr-4 text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={exportingPayments}
                  onClick={handleExportPayments}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5 text-brand-ink" />
                  <span>{exportingPayments ? "..." : "CSV"}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm">
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
              </div>
            ) : payments.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No payment transactions matched the selected filters.")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                    <tr>
                      <th className="py-3.5 pl-6 pr-3">{tr("Reference")}</th>
                      <th className="px-3 py-3.5">{tr("Family Workspace & Plan")}</th>
                      <th className="px-3 py-3.5">{tr("Amount")}</th>
                      <th className="px-3 py-3.5">{tr("Gateway")}</th>
                      <th className="px-3 py-3.5">{tr("Status")}</th>
                      <th className="px-3 py-3.5">{tr("Created")}</th>
                      <th className="py-3.5 pl-3 pr-6 text-right">{tr("Action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                    {payments.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                        <td className="py-4 pl-6 pr-3">
                          <p className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tx.reference}</p>
                          {tx.provider_tx_id && (
                            <p className="font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                              {tr("Gateway Ref:")} {tx.provider_tx_id}
                            </p>
                          )}
                          {tx.bank_submission && (
                            <p className="text-[11px] text-[#9C6635] dark:text-[#E4BD88]">
                              {tr("Bank:")} {tx.bank_submission.bank_name} ({tx.bank_submission.submitted_reference})
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-4">
                          <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tx.family_name}</p>
                          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                            {tx.plan_name || "Subscription"} · {tx.user_email || tx.family_slug}
                          </p>
                        </td>
                        <td className="px-3 py-4 font-serif font-bold">
                          {tx.amount} {tx.currency}
                        </td>
                        <td className="px-3 py-4">
                          <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] px-2.5 py-0.5 text-[12px] font-semibold text-brand-ink">
                            {tx.provider}
                          </span>
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                              tx.status === "COMPLETED"
                                ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]"
                                : tx.status === "FAILED"
                                ? "bg-[#FDF2F2] text-[#9A3B3B]"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {tr(tx.status)}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-[#736B5E] dark:text-[#A1A1AA]">
                          {new Date(tx.created_at).toLocaleString()}
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          {tx.status !== "COMPLETED" && tx.status !== "REFUNDED" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReconcileTx(tx);
                                setTargetStatus("COMPLETED");
                                setVerificationRef(tx.bank_submission?.submitted_reference || "");
                                setReconcileReason("");
                              }}
                              className="rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1.5 text-[12px] font-semibold text-[#9C6635] dark:text-[#E4BD88] hover:bg-[#F3E9DC]"
                            >
                              {tr("Verify / Reconcile")}
                            </button>
                          ) : (
                            <span className="text-[12px] text-faint">{tr("Settled")}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {paymentPagination.total_pages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <span>
                {tr("Page")} {paymentPagination.current_page} of {paymentPagination.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={paymentPage <= 1}
                  onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  {tr("Previous")}
                </button>
                <button
                  type="button"
                  disabled={paymentPage >= paymentPagination.total_pages}
                  onClick={() => setPaymentPage((p) => p + 1)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  {tr("Next")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SUBSCRIPTIONS */}
      {activeTab === "subscriptions" && (
        <div className="mt-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {["ALL", "ACTIVE", "TRIALING", "PAST_DUE", "EXPIRED", "CANCELED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setSubPage(1);
                    setSubStatusFilter(st);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    subStatusFilter === st
                      ? "bg-brand text-white"
                      : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#736B5E] dark:text-[#A1A1AA]"
                  }`}
                >
                  {st}
                  {st !== "ALL" && subSummary[st.toLowerCase()] != null
                    ? ` (${subSummary[st.toLowerCase()]})`
                    : ""}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-faint" />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => {
                  setSubPage(1);
                  setSubSearch(e.target.value);
                }}
                placeholder={tr("Search workspace or owner...")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-8 pr-4 text-xs"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm">
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No subscriptions found for the selected filter.")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                    <tr>
                      <th className="py-3.5 pl-6 pr-3">{tr("Workspace")}</th>
                      <th className="px-3 py-3.5">{tr("Plan Tier")}</th>
                      <th className="px-3 py-3.5">{tr("Status")}</th>
                      <th className="px-3 py-3.5">{tr("Currency")}</th>
                      <th className="px-3 py-3.5">{tr("Period Ends")}</th>
                      <th className="py-3.5 pl-3 pr-6 text-right">{tr("Action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                    {subscriptions.map((s) => (
                      <tr key={s.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                        <td className="py-4 pl-6 pr-3">
                          <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{s.family_name}</p>
                          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{s.owner_email || s.family_slug}</p>
                        </td>
                        <td className="px-3 py-4 font-semibold">{s.plan_name}</td>
                        <td className="px-3 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                              s.status === "ACTIVE" || s.status === "TRIALING"
                                ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {tr(s.status)}
                          </span>
                        </td>
                        <td className="px-3 py-4">{s.currency}</td>
                        <td className="px-3 py-4 text-[#736B5E] dark:text-[#A1A1AA]">
                          {new Date(s.current_period_end).toLocaleDateString()} ({s.days_remaining}d {tr("left")})
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setManageSub(s);
                              setSubAction("RENEW");
                              setSubPlanSlug(s.plan_slug || plans[0]?.slug || "");
                              setSubExtendDays("30");
                              setSubReason("");
                            }}
                            className="rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1.5 text-[12px] font-semibold text-[#9C6635] dark:text-[#E4BD88] hover:bg-[#F3E9DC]"
                          >
                            {tr("Manage")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {subPagination.total_pages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <span>
                {tr("Page")} {subPagination.current_page} {tr("of")} {subPagination.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={subPage <= 1}
                  onClick={() => setSubPage((p) => Math.max(1, p - 1))}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  {tr("Previous")}
                </button>
                <button
                  type="button"
                  disabled={subPage >= subPagination.total_pages}
                  onClick={() => setSubPage((p) => p + 1)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  {tr("Next")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PLANS */}
      {activeTab === "plans" && (
        <div className="mt-8 space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openPlanEditor()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{tr("Create New Plan")}</span>
            </button>
          </div>

          {loading ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : plans.length === 0 ? (
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("No subscription plans set up yet.")}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{p.name}</h3>
                        <p className="font-mono text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">slug: {p.slug}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                          p.is_active ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]" : "bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#736B5E] dark:text-[#A1A1AA]"
                        }`}
                      >
                        {p.is_active ? tr("Active") : tr("Inactive")}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{p.tagline}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Price:")}</span>
                        <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">
                          {p.price_etb} ETB / ${p.price_usd} USD
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Quotas:")}</span>
                        <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">
                          {p.storage_limit_gb} GB · {p.member_limit} {tr("members")}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-3 text-xs">
                    <span className="text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Active subscribers:")} <strong>{p.active_subscriptions_count ?? 0}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => openPlanEditor(p)}
                      className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{tr("Edit Plan")}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: STORAGE LEDGER */}
      {activeTab === "storage" && (
        <div className="mt-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Real media usage tracked from MediaAsset records (shared source of truth with Family Workspaces).")}
            </div>
            <button
              type="button"
              disabled={reconcilingStorage}
              onClick={handleReconcileStorage}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B2B2B] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reconcilingStorage ? "animate-spin" : ""}`} />
              <span>{reconcilingStorage ? tr("Reconciling...") : tr("Reconcile Disk Storage")}</span>
            </button>
          </div>

          {loading || !storageOverview ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                  <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Total Used")}</span>
                  <p className="mt-1 font-serif text-xl font-bold">{storageOverview.total_mb} MB</p>
                  <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                    {storageOverview.total_gb} GB · {storageOverview.total_files} {tr("files")}
                  </p>
                </div>
                {(["IMAGE", "VIDEO", "AUDIO", "DOCUMENT"] as const).map((cat) => (
                  <div key={cat} className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                    <span className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr(cat)}</span>
                    <p className="mt-1 font-serif text-xl font-bold">
                      {storageOverview.by_type?.[cat]?.size_mb ?? 0} MB
                    </p>
                    <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {storageOverview.by_type?.[cat]?.count ?? 0} {tr("files")}
                    </p>
                  </div>
                ))}
              </div>

              <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                      <tr>
                        <th className="py-3.5 pl-6 pr-3">{tr("Workspace")}</th>
                        <th className="px-3 py-3.5">{tr("Files")}</th>
                        <th className="px-3 py-3.5">{tr("Used")}</th>
                        <th className="px-3 py-3.5">{tr("Plan Quota")}</th>
                        <th className="py-3.5 pl-3 pr-6 text-right">{tr("Utilization")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                      {(storageOverview.workspaces || []).map((w: any) => (
                        <tr key={w.family_id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                          <td className="py-4 pl-6 pr-3">
                            <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{w.family_name}</p>
                            <p className="font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">{w.family_slug}</p>
                          </td>
                          <td className="px-3 py-4">{w.file_count}</td>
                          <td className="px-3 py-4 font-semibold">{w.used_mb} MB ({w.used_gb} GB)</td>
                          <td className="px-3 py-4">{w.limit_gb} GB</td>
                          <td className="py-4 pl-3 pr-6 text-right">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                                w.near_limit ? "bg-[#FDF2F2] text-[#9A3B3B]" : "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]"
                              }`}
                            >
                              {w.usage_percentage}% {w.near_limit ? "(Near Limit)" : ""}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Reconciliation Modal */}
      {reconcileTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2ECE1] dark:border-[#242429] pb-3">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Safe Payment Reconciliation")}
              </h3>
              <button aria-label={tr("Close")}
                type="button"
                onClick={() => setReconcileTx(null)}
                className="text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReconcileSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 space-y-1">
                <p className="font-mono font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{reconcileTx.reference}</p>
                <p className="text-[#736B5E] dark:text-[#A1A1AA]">
                  {reconcileTx.family_name} · {reconcileTx.amount} {reconcileTx.currency} ({reconcileTx.provider})
                </p>
                {reconcileTx.bank_submission && (
                  <p className="text-[#9C6635] dark:text-[#E4BD88]">
                    {tr("Submitted Bank Ref:")} <strong>{reconcileTx.bank_submission.submitted_reference}</strong>{" "}
                    ({reconcileTx.bank_submission.bank_name}) — {reconcileTx.bank_submission.evidence_note || "No note"}
                  </p>
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr("Target Status")}</label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as any)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-2.5 text-xs"
                >
                  <option value="COMPLETED">{tr("COMPLETED (Verified Paid)")}</option>
                  <option value="FAILED">{tr("FAILED (Declined / Invalid)")}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr("Gateway / Bank Verification Reference")} *
                </label>
                <input
                  type="text"
                  required={targetStatus === "COMPLETED"}
                  value={verificationRef}
                  onChange={(e) => setVerificationRef(e.target.value)}
                  placeholder={tr("e.g. Telebirr receipt / bank ref ID")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr("Audit Reason")} *</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reconcileReason}
                  onChange={(e) => setReconcileReason(e.target.value)}
                  placeholder={tr("Explain verified evidence before altering ledger status...")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReconcileTx(null)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={reconciling}
                  className="rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {reconciling ? tr("Reconciling...") : tr("Confirm Reconciliation")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Subscription Modal */}
      {manageSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2ECE1] dark:border-[#242429] pb-3">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Manage Subscription:")} {manageSub.family_name}
              </h3>
              <button aria-label={tr("Close")} type="button" onClick={() => setManageSub(null)} className="text-[#736B5E] dark:text-[#A1A1AA]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleManageSubscription} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{tr("Action")}</label>
                <select
                  value={subAction}
                  onChange={(e) => {
                    const nextAction = e.target.value;
                    setSubAction(nextAction);
                    if (nextAction === "CHANGE_PLAN" && !subPlanSlug && plans.length > 0) {
                      setSubPlanSlug(plans[0].slug);
                    }
                  }}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-2.5"
                >
                  <option value="RENEW">{tr("RENEW / Extend Period")}</option>
                  <option value="CHANGE_PLAN">{tr("CHANGE_PLAN")}</option>
                  <option value="ACTIVATE">{tr("ACTIVATE")}</option>
                  <option value="CANCEL">{tr("CANCEL")}</option>
                  <option value="EXPIRE">{tr("EXPIRE")}</option>
                </select>
              </div>
              {subAction === "CHANGE_PLAN" && (
                <div>
                  <label className="block font-semibold mb-1">{tr("Target Plan")}</label>
                  <select
                    value={subPlanSlug}
                    onChange={(e) => setSubPlanSlug(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-2.5"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.slug}>
                        {p.name} ({p.price_etb} ETB / ${p.price_usd} USD)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {subAction === "RENEW" && (
                <div>
                  <label className="block font-semibold mb-1">{tr("Extend Days")}</label>
                  <input
                    type="number"
                    min={1}
                    value={subExtendDays}
                    onChange={(e) => setSubExtendDays(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">{tr("Audit Reason")} *</label>
                <textarea
                  rows={2}
                  required
                  minLength={5}
                  value={subReason}
                  onChange={(e) => setSubReason(e.target.value)}
                  placeholder={tr("Justification logged in audit trail...")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setManageSub(null)} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Cancel")}
                </button>
                <button type="submit" disabled={managingSub} className="rounded-xl bg-brand px-4 py-2 font-semibold text-white">
                  {managingSub ? tr("Applying...") : tr("Confirm Action")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Create / Edit Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-lg w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2ECE1] dark:border-[#242429] pb-3">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {editingPlan ? `${tr("Edit Plan:")} ${editingPlan.name}` : tr("Create Subscription Plan")}
              </h3>
              <button aria-label={tr("Close")}
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="mt-4 space-y-3 text-xs">
              {planModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{planModalError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{tr("Plan Name")} *</label>
                  <input
                    type="text"
                    required
                    placeholder={tr("e.g. Diaspora Silver")}
                    value={planForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setPlanForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: !editingPlan && !slugManuallyEdited ? slugifyPlanName(nextName) : prev.slug,
                      }));
                    }}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{tr("Slug")} *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingPlan)}
                    placeholder={tr("e.g. diaspora-silver")}
                    value={planForm.slug}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setPlanForm({
                        ...planForm,
                        slug: e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, ""),
                      });
                    }}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2 disabled:bg-[#FAF8F5]"
                  />
                  {!editingPlan && (
                    <p className="mt-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Auto-generated from name; lowercase letters, numbers, and hyphens only.")}
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr("Tagline")}</label>
                <input
                  type="text"
                  value={planForm.tagline}
                  onChange={(e) => setPlanForm({ ...planForm, tagline: e.target.value })}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{tr("Price (ETB)")}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={planForm.price_etb}
                    onChange={(e) => setPlanForm({ ...planForm, price_etb: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{tr("Price (USD)")}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={planForm.price_usd}
                    onChange={(e) => setPlanForm({ ...planForm, price_usd: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{tr("Interval")}</label>
                  <select
                    value={planForm.billing_interval}
                    onChange={(e) => setPlanForm({ ...planForm, billing_interval: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  >
                    <option value="MONTHLY">{tr("MONTHLY")}</option>
                    <option value="ANNUAL">{tr("ANNUAL")}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">{tr("Storage (GB)")}</label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    required
                    value={planForm.storage_limit_gb}
                    onChange={(e) => setPlanForm({ ...planForm, storage_limit_gb: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{tr("Member Limit")}</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={planForm.member_limit}
                    onChange={(e) => setPlanForm({ ...planForm, member_limit: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={planForm.is_active}
                  onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D5C9B8] dark:border-[#34343C]"
                />
                <span className="font-semibold">{tr("Plan is Active and Available for Checkout")}</span>
              </label>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {savingPlan ? tr("Saving...") : tr("Save Plan")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
