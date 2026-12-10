"use client";

import React, { useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { apiRequest } from "@/services/api";

type BillingTab = "payments" | "subscriptions" | "plans";

export default function AdminBillingPage() {
  const [activeTab, setActiveTab] = useState<BillingTab>("payments");

  // Payments state
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<any>({});
  const [paymentPagination, setPaymentPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL");
  const [paymentProviderFilter, setPaymentProviderFilter] = useState("ALL");
  const [paymentSearch, setPaymentSearch] = useState("");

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

  // Plans state
  const [plans, setPlans] = useState<any[]>([]);
  const [editingPlan, setEditingPlan] = useState<any>(null);
  const [showPlanModal, setShowPlanModal] = useState(false);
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

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "subscriptions" || tab === "plans" || tab === "payments") {
        setActiveTab(tab);
      }
    }
  }, []);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(paymentPage) });
    if (paymentStatusFilter !== "ALL") params.set("status", paymentStatusFilter);
    if (paymentProviderFilter !== "ALL") params.set("provider", paymentProviderFilter);
    if (paymentSearch.trim()) params.set("search", paymentSearch.trim());

    const res: any = await apiRequest(`/api/v1/platform-admin/payments/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setPayments(res.data);
      if (res.summary) setPaymentSummary(res.summary);
      if (res.pagination) setPaymentPagination(res.pagination);
    } else {
      setPayments([]);
      setErrorMsg(res.error?.message || "Failed to load payment records.");
    }
  }, [paymentPage, paymentStatusFilter, paymentProviderFilter, paymentSearch]);

  const loadSubscriptions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(subPage) });
    if (subStatusFilter !== "ALL") params.set("status", subStatusFilter);
    if (subSearch.trim()) params.set("search", subSearch.trim());

    const res: any = await apiRequest(`/api/v1/platform-admin/subscriptions/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setSubscriptions(res.data);
      if (res.summary) setSubSummary(res.summary);
      if (res.pagination) setSubPagination(res.pagination);
    } else {
      setSubscriptions([]);
      setErrorMsg(res.error?.message || "Failed to load subscriptions.");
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
      setErrorMsg(res.error?.message || "Failed to load plans.");
    }
  }, []);

  useEffect(() => {
    if (activeTab === "payments") loadPayments();
    if (activeTab === "subscriptions") loadSubscriptions();
    if (activeTab === "plans") loadPlans();
  }, [activeTab, loadPayments, loadSubscriptions, loadPlans]);

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTx) return;
    if (
      !window.confirm(
        `Confirm reconciling transaction ${reconcileTx.reference} from ${reconcileTx.status} to ${targetStatus}?`
      )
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
      setErrorMsg(res.error?.message || "Reconciliation rejected.");
      return;
    }
    setSuccessMsg(res.message || "Payment transaction reconciled safely.");
    setReconcileTx(null);
    setVerificationRef("");
    setReconcileReason("");
    loadPayments();
  };

  const openPlanEditor = (plan?: any) => {
    if (plan) {
      setEditingPlan(plan);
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
    setSavingPlan(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const storageBytes = Math.round(Number(planForm.storage_limit_gb || 1) * 1024 * 1024 * 1024);
    const payload = {
      name: planForm.name.trim(),
      slug: planForm.slug.trim(),
      tagline: planForm.tagline.trim(),
      price_etb: planForm.price_etb,
      price_usd: planForm.price_usd,
      billing_interval: planForm.billing_interval,
      storage_limit_bytes: storageBytes,
      member_limit: Number(planForm.member_limit || 1),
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
      setErrorMsg(res.error?.message || "Failed to save plan.");
      return;
    }
    setSuccessMsg(res.message || "Subscription plan saved.");
    setShowPlanModal(false);
    loadPlans();
  };

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] md:text-3xl">
            Subscriptions, Plans &amp; Payments
          </h1>
          <p className="mt-1 text-xs text-[#736B5E]">
            Monitor Family Space subscriptions, configure pricing tiers, and safely reconcile gateway transactions.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#EAE3D6] bg-white p-1">
          {[
            { id: "payments", label: "Payments", icon: CreditCard },
            { id: "subscriptions", label: "Subscriptions", icon: CheckCircle2 },
            { id: "plans", label: "Plans", icon: Layers },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setActiveTab(t.id as BillingTab);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === t.id
                    ? "bg-[#C18B58] text-white"
                    : "text-[#736B5E] hover:text-[#2B2B2B]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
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
            <div className="rounded-3xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
              <span className="text-xs text-[#736B5E]">Completed Revenue (ETB)</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#2B2B2B]">
                {Number(paymentSummary.completed_etb || 0).toLocaleString()} ETB
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
              <span className="text-xs text-[#736B5E]">Completed Revenue (USD)</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#2B2B2B]">
                ${Number(paymentSummary.completed_usd || 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
              <span className="text-xs text-[#736B5E]">Pending / Initiated</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-amber-700">
                {paymentSummary.pending_count ?? 0}
              </p>
            </div>
            <div className="rounded-3xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
              <span className="text-xs text-[#736B5E]">Failed Transactions</span>
              <p className="mt-1.5 font-serif text-2xl font-bold text-[#9A3B3B]">
                {paymentSummary.failed_count ?? 0}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
                      ? "bg-[#C18B58] text-white"
                      : "border border-[#EAE3D6] bg-white text-[#736B5E]"
                  }`}
                >
                  {st}
                </button>
              ))}
              <select
                value={paymentProviderFilter}
                onChange={(e) => {
                  setPaymentPage(1);
                  setPaymentProviderFilter(e.target.value);
                }}
                className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 text-xs font-semibold text-[#736B5E]"
              >
                <option value="ALL">All Gateways</option>
                <option value="TELEBIRR">Telebirr</option>
                <option value="CHAPA">Chapa</option>
                <option value="STRIPE">Stripe</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
            <div className="relative w-full lg:w-72">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
              <input
                type="text"
                value={paymentSearch}
                onChange={(e) => {
                  setPaymentPage(1);
                  setPaymentSearch(e.target.value);
                }}
                placeholder="Search reference, tx ID, family..."
                className="w-full rounded-xl border border-[#EAE3D6] bg-white py-2 pl-8 pr-4 text-xs"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] bg-white shadow-sm">
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
              </div>
            ) : payments.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#736B5E]">
                No payment transactions matched the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE3D6] bg-[#FAF8F5] font-medium text-[#736B5E]">
                    <tr>
                      <th className="py-3.5 pl-6 pr-3">Reference</th>
                      <th className="px-3 py-3.5">Family Workspace</th>
                      <th className="px-3 py-3.5">Amount</th>
                      <th className="px-3 py-3.5">Gateway</th>
                      <th className="px-3 py-3.5">Status</th>
                      <th className="px-3 py-3.5">Created</th>
                      <th className="py-3.5 pl-3 pr-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3D6]">
                    {payments.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FAF8F5]">
                        <td className="py-4 pl-6 pr-3">
                          <p className="font-mono font-semibold text-[#2B2B2B]">{tx.reference}</p>
                          {tx.provider_tx_id && (
                            <p className="font-mono text-[10px] text-[#736B5E]">
                              Gateway ID: {tx.provider_tx_id}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-4">
                          <p className="font-semibold text-[#2B2B2B]">{tx.family_name}</p>
                          <p className="text-[11px] text-[#736B5E]">{tx.user_email || tx.family_slug}</p>
                        </td>
                        <td className="px-3 py-4 font-serif font-bold">
                          {tx.amount} {tx.currency}
                        </td>
                        <td className="px-3 py-4">
                          <span className="rounded-full bg-[#FAF5EE] border border-[#EAE3D6] px-2.5 py-0.5 text-[11px] font-semibold text-[#C18B58]">
                            {tx.provider}
                          </span>
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              tx.status === "COMPLETED"
                                ? "bg-[#EAF3EC] text-[#4A7C59]"
                                : tx.status === "FAILED"
                                ? "bg-[#FDF2F2] text-[#9A3B3B]"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-[#736B5E]">
                          {new Date(tx.created_at).toLocaleString()}
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          {tx.status !== "COMPLETED" && tx.status !== "REFUNDED" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReconcileTx(tx);
                                setTargetStatus("COMPLETED");
                                setVerificationRef("");
                                setReconcileReason("");
                              }}
                              className="rounded-xl border border-[#C18B58] bg-[#FAF5EE] px-3 py-1.5 text-[11px] font-semibold text-[#9C6635] hover:bg-[#F3E9DC]"
                            >
                              Reconcile
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#A89F91]">Settled</span>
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
            <div className="flex items-center justify-between text-xs text-[#736B5E]">
              <span>
                Page {paymentPagination.current_page} of {paymentPagination.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={paymentPage <= 1}
                  onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                  className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={paymentPage >= paymentPagination.total_pages}
                  onClick={() => setPaymentPage((p) => p + 1)}
                  className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next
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
                      ? "bg-[#C18B58] text-white"
                      : "border border-[#EAE3D6] bg-white text-[#736B5E]"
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
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => {
                  setSubPage(1);
                  setSubSearch(e.target.value);
                }}
                placeholder="Search workspace or owner..."
                className="w-full rounded-xl border border-[#EAE3D6] bg-white py-2 pl-8 pr-4 text-xs"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] bg-white shadow-sm">
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#736B5E]">
                No subscriptions found for the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE3D6] bg-[#FAF8F5] font-medium text-[#736B5E]">
                    <tr>
                      <th className="py-3.5 pl-6 pr-3">Workspace</th>
                      <th className="px-3 py-3.5">Plan Tier</th>
                      <th className="px-3 py-3.5">Status</th>
                      <th className="px-3 py-3.5">Currency</th>
                      <th className="px-3 py-3.5">Period Ends</th>
                      <th className="py-3.5 pl-3 pr-6 text-right">Days Left</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3D6]">
                    {subscriptions.map((s) => (
                      <tr key={s.id} className="hover:bg-[#FAF8F5]">
                        <td className="py-4 pl-6 pr-3">
                          <p className="font-semibold text-[#2B2B2B]">{s.family_name}</p>
                          <p className="text-[11px] text-[#736B5E]">{s.owner_email || s.family_slug}</p>
                        </td>
                        <td className="px-3 py-4 font-semibold">{s.plan_name}</td>
                        <td className="px-3 py-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              s.status === "ACTIVE" || s.status === "TRIALING"
                                ? "bg-[#EAF3EC] text-[#4A7C59]"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-3 py-4">{s.currency}</td>
                        <td className="px-3 py-4 text-[#736B5E]">
                          {new Date(s.current_period_end).toLocaleDateString()}
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right font-semibold">{s.days_remaining}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {subPagination.total_pages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#736B5E]">
              <span>
                Page {subPagination.current_page} of {subPagination.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={subPage <= 1}
                  onClick={() => setSubPage((p) => Math.max(1, p - 1))}
                  className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={subPage >= subPagination.total_pages}
                  onClick={() => setSubPage((p) => p + 1)}
                  className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              <Plus className="h-4 w-4" />
              <span>Create New Plan</span>
            </button>
          </div>

          {loading ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
            </div>
          ) : plans.length === 0 ? (
            <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center text-xs text-[#736B5E]">
              No subscription plans configured in PostgreSQL yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">{p.name}</h3>
                        <p className="font-mono text-[11px] text-[#736B5E]">slug: {p.slug}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          p.is_active ? "bg-[#EAF3EC] text-[#4A7C59]" : "bg-[#FAF8F5] text-[#736B5E]"
                        }`}
                      >
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#736B5E]">{p.tagline}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <span className="text-[#736B5E]">Price:</span>
                        <p className="font-bold text-[#2B2B2B] mt-0.5">
                          {p.price_etb} ETB / ${p.price_usd} USD
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FAF8F5] p-3">
                        <span className="text-[#736B5E]">Quotas:</span>
                        <p className="font-bold text-[#2B2B2B] mt-0.5">
                          {p.storage_limit_gb} GB · {p.member_limit} members
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[#F2ECE1] pt-3 text-xs">
                    <span className="text-[#736B5E]">
                      Active subscribers: <strong>{p.active_subscriptions_count ?? 0}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => openPlanEditor(p)}
                      className="inline-flex items-center gap-1 font-semibold text-[#C18B58] hover:underline"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit Plan</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reconciliation Modal */}
      {reconcileTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2ECE1] pb-3">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
                Safe Payment Reconciliation
              </h3>
              <button
                type="button"
                onClick={() => setReconcileTx(null)}
                className="text-[#736B5E] hover:text-[#2B2B2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReconcileSubmit} className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl bg-[#FAF8F5] p-3">
                <p className="font-mono font-bold text-[#2B2B2B]">{reconcileTx.reference}</p>
                <p className="text-[#736B5E]">
                  {reconcileTx.family_name} · {reconcileTx.amount} {reconcileTx.currency} ({reconcileTx.provider})
                </p>
              </div>
              <div>
                <label className="block font-semibold mb-1">Target Status</label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as any)}
                  className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5 text-xs"
                >
                  <option value="COMPLETED">COMPLETED (Verified Paid)</option>
                  <option value="FAILED">FAILED (Declined / Invalid)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Gateway / Bank Verification Reference *
                </label>
                <input
                  type="text"
                  required={targetStatus === "COMPLETED"}
                  value={verificationRef}
                  onChange={(e) => setVerificationRef(e.target.value)}
                  placeholder="e.g. Telebirr receipt / bank ref ID"
                  className="w-full rounded-xl border border-[#EAE3D6] p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Audit Reason *</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reconcileReason}
                  onChange={(e) => setReconcileReason(e.target.value)}
                  placeholder="Explain verified evidence before altering ledger status..."
                  className="w-full rounded-xl border border-[#EAE3D6] p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReconcileTx(null)}
                  className="rounded-xl border border-[#EAE3D6] px-4 py-2 font-semibold text-[#736B5E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reconciling}
                  className="rounded-xl bg-[#C18B58] px-4 py-2 font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
                >
                  {reconciling ? "Reconciling..." : "Confirm Reconciliation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Create / Edit Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-w-lg w-full rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2ECE1] pb-3">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
                {editingPlan ? `Edit Plan: ${editingPlan.name}` : "Create Subscription Plan"}
              </h3>
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="text-[#736B5E] hover:text-[#2B2B2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Slug *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingPlan)}
                    value={planForm.slug}
                    onChange={(e) => setPlanForm({ ...planForm, slug: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2 disabled:bg-[#FAF8F5]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Tagline</label>
                <input
                  type="text"
                  value={planForm.tagline}
                  onChange={(e) => setPlanForm({ ...planForm, tagline: e.target.value })}
                  className="w-full rounded-xl border border-[#EAE3D6] p-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Price (ETB)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={planForm.price_etb}
                    onChange={(e) => setPlanForm({ ...planForm, price_etb: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={planForm.price_usd}
                    onChange={(e) => setPlanForm({ ...planForm, price_usd: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Interval</label>
                  <select
                    value={planForm.billing_interval}
                    onChange={(e) => setPlanForm({ ...planForm, billing_interval: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Storage (GB)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={planForm.storage_limit_gb}
                    onChange={(e) => setPlanForm({ ...planForm, storage_limit_gb: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Member Limit</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={planForm.member_limit}
                    onChange={(e) => setPlanForm({ ...planForm, member_limit: e.target.value })}
                    className="w-full rounded-xl border border-[#EAE3D6] p-2"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={planForm.is_active}
                  onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D5C9B8]"
                />
                <span className="font-semibold">Plan is Active and Available for Checkout</span>
              </label>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="rounded-xl border border-[#EAE3D6] px-4 py-2 font-semibold text-[#736B5E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="rounded-xl bg-[#C18B58] px-4 py-2 font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
                >
                  {savingPlan ? "Saving..." : "Save Plan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
