"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2, AlertTriangle, Lock, CheckCircle2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

export default function AdminWorkspaceDetailPage() {
  const { tr } = useLanguage();
  const confirm = useConfirm();
  const params = useParams();
  const familyId = params?.familyId as string;

  const [workspace, setWorkspace] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState("ACTIVE");
  const [statusReason, setStatusReason] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/workspaces/${familyId}/`);
    setLoading(false);
    if (res.success && res.data) {
      setWorkspace(res.data);
      setSelectedStatus(res.data.status || "ACTIVE");
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to load workspace details."));
    }
  }, [familyId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    if (
      selectedStatus !== workspace.status &&
      !(await confirm({ message: `${tr("Confirm status change")} "${workspace.name}" (${workspace.status} -> ${selectedStatus})?`, title: tr("Change workspace status?"), confirmLabel: tr("Change status"), danger: true }))
    ) {
      return;
    }
    setUpdatingStatus(true);
    setFeedback(null);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/workspaces/${workspace.id}/status/`, {
      method: "POST",
      body: JSON.stringify({ status: selectedStatus, reason: statusReason.trim() || "Administrative status change" }),
    });
    setUpdatingStatus(false);
    if (res.success) {
      setFeedback(tr(res.message || "Workspace status updated."));
      setStatusReason("");
      loadWorkspace();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to update workspace status."));
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center min-h-[45vh]">
        <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
      </div>
    );
  }

  if (errorMsg && !workspace) {
    return (
      <div className="p-6 md:p-10 space-y-4">
        <Link href="/admin/workspaces" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
          <ArrowLeft className="h-4 w-4" />
          <span>{tr("Back to Workspaces")}</span>
        </Link>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">{errorMsg}</div>
      </div>
    );
  }

  const sub = workspace.subscription;
  const stewards: any[] = Array.isArray(workspace.stewards) ? workspace.stewards : [];
  const recentPayments: any[] = Array.isArray(workspace.recent_payments) ? workspace.recent_payments : [];
  const recentAuditLogs: any[] = Array.isArray(workspace.recent_audit_logs) ? workspace.recent_audit_logs : [];
  const storagePct = Math.min(
    100,
    Math.round(((Number(workspace.storage_used_gb) || 0) / Math.max(0.1, Number(workspace.storage_limit_gb) || 5)) * 100)
  );

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Link aria-label={tr("Go back")}
          href="/admin/workspaces"
          className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
            <span>{tr("Platform")}</span>
            <span>/</span>
            <span>{tr("Workspaces")}</span>
            <span>/</span>
            <span>{workspace.slug}</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{workspace.name}</h1>
        </div>
      </div>

      {feedback && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-4 text-xs text-[#2B5338] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="mt-8 max-w-4xl space-y-8">
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F2ECE1] dark:border-[#242429] pb-5">
            <div>
              <p className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{workspace.name}</p>
              <p className="font-mono text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                ID: {workspace.id} · slug: {workspace.slug}
              </p>
              <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Founder:")} <strong>{workspace.owner_name || "Unknown"}</strong> ({workspace.owner_email || "Unrecorded"}) · Created {new Date(workspace.created_at).toLocaleDateString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] px-3 py-1 text-xs font-semibold text-brand-ink">
                {workspace.plan_name} ({workspace.subscription_status})
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  workspace.status === "ACTIVE" ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]" : "bg-[#FDF2F2] text-[#9A3B3B]"
                }`}
              >
                {tr(workspace.status)}
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-3 text-xs">
            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Storage Utilization:")}</span>
              <p className="mt-0.5 font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {Number(workspace.storage_used_mb ?? 0).toFixed(2)} MB ({Number(workspace.storage_used_gb).toFixed(3)} GB) / {workspace.storage_limit_gb} GB
              </p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#EAE3D6]">
                <div className="h-full bg-[#C18B58] rounded-full" style={{ width: `${storagePct}%` }} />
              </div>
            </div>

            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Members & Support:")}</span>
              <p className="mt-0.5 font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {workspace.member_count} / {workspace.member_limit} {tr("Active")}
              </p>
              <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Tickets:")} {workspace.support_tickets_count ?? 0} {tr("total")} ({workspace.open_support_tickets_count ?? 0} {tr("open")})
              </p>
            </div>

            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Subscription Period:")}</span>
              <p className="mt-0.5 font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {sub?.current_period_end ? new Date(sub.current_period_end).toLocaleDateString() : tr("Free Tier")}
              </p>
              <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                {sub ? `${sub.currency} · ${sub.days_remaining} ${tr("days left")}` : tr("No paid subscription")}
              </p>
            </div>
          </div>

          {stewards.length > 0 && (
            <div className="mt-6 border-t border-[#F2ECE1] dark:border-[#242429] pt-4 text-xs">
              <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-2">{tr("Current Owners & Legacy Stewards")}</p>
              <div className="flex flex-wrap gap-2">
                {stewards.map((st, idx) => (
                  <span key={idx} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5">
                    <strong>{st.full_name}</strong> ({st.email}) · {st.role}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Workspace Status Control */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Platform Workspace Status Control")}
          </h3>
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Suspending a workspace blocks its members right away. All family data is kept.")}
          </p>

          <form onSubmit={handleUpdateStatus} className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Status")}</label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                <option value="ACTIVE">{tr("ACTIVE")}</option>
                <option value="SUSPENDED">{tr("SUSPENDED")}</option>
                <option value="LOCKED_STORAGE_FULL">{tr("LOCKED_STORAGE_FULL")}</option>
                <option value="ARCHIVED">{tr("ARCHIVED")}</option>
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Audit Reason")}</label>
              <input
                type="text"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder={tr("Reason for administrative change...")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={updatingStatus}
                className="w-full rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {updatingStatus ? tr("Updating...") : tr("Apply Status")}
              </button>
            </div>
          </form>
        </div>

        {/* Billing Summary */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Recent Payment Records")}</h3>
          {recentPayments.length === 0 ? (
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No payment transactions recorded for this workspace.")}</p>
          ) : (
            <div className="mt-4 divide-y divide-[#EAE3D6] dark:divide-[#242429] text-xs">
              {recentPayments.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tx.reference}</span>
                    <span className="ml-2 text-[#736B5E] dark:text-[#A1A1AA]">{tx.provider}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold">
                      {tx.amount} {tx.currency}
                    </span>
                    <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[12px] font-semibold text-brand-ink">
                      {tr(tx.status)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Operational Audit History */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Workspace Operational Audit History")}</h3>
          {recentAuditLogs.length === 0 ? (
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No platform audit actions recorded for this workspace.")}</p>
          ) : (
            <div className="mt-4 divide-y divide-[#EAE3D6] dark:divide-[#242429] text-xs">
              {recentAuditLogs.map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(l.action)}</p>
                    <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">by {l.actor_email || "System"}</p>
                  </div>
                  <span className="text-[12px] text-faint">{new Date(l.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 flex items-center gap-2.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          <Lock className="h-4 w-4 text-[#3F6B4C] dark:text-[#7BC894] shrink-0" />
          <span>
            Strict tenant isolation active: Private genealogy trees, stories, photos, and memories inside{" "}
            <strong>{workspace.name}</strong> are intentionally excluded from Super Admin endpoints.
          </span>
        </div>
      </div>
    </div>
  );
}
