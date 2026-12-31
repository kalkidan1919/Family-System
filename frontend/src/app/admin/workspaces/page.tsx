"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Search,
  HardDrive,
  Users,
  ChevronRight,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

interface AdminWorkspace {
  id: string;
  name: string;
  slug: string;
  origin_city: string;
  origin_country: string;
  status: string;
  owner_email: string;
  owner_name: string;
  member_count: number;
  storage_used_gb: number;
  storage_limit_gb: number;
  plan_name: string;
  plan_slug: string;
  subscription_status: string;
  created_at: string;
}

export default function AdminWorkspacesPage() {
  const { tr } = useLanguage();
  const confirm = useConfirm();
  const [workspaces, setWorkspaces] = useState<AdminWorkspace[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [planFilter, setPlanFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });

  const [pendingSuccessions, setPendingSuccessions] = useState<any[]>([]);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadSuccessions = useCallback(async () => {
    const sRes = await apiRequest(`/api/v1/platform-admin/succession-requests/?status=PENDING_VERIFICATION`);
    if (sRes.success && Array.isArray(sRes.data)) {
      setPendingSuccessions(sRes.data);
    }
  }, []);

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(page) });
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (planFilter !== "all") params.set("plan", planFilter);
    if (debouncedSearch) params.set("search", debouncedSearch);

    const res: any = await apiRequest(`/api/v1/platform-admin/workspaces/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setWorkspaces(res.data);
      if (res.pagination) setPagination(res.pagination);
    } else {
      setWorkspaces([]);
      setErrorMsg(tr(res.error?.message || "Failed to load family workspaces."));
    }
  }, [page, statusFilter, planFilter, debouncedSearch]);

  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    loadSuccessions();
    apiRequest(`/api/v1/platform-admin/plans/`).then((r) => {
      if (r.success && Array.isArray(r.data)) setPlans(r.data);
    });
  }, [loadSuccessions]);

  const handleReviewSuccession = async (requestId: string, approve: boolean) => {
    const confirmMsg = approve
      ? tr("Are you sure you want to approve and activate this continuity succession claim?")
      : tr("Are you sure you want to decline this continuity succession claim?");
    if (!(await confirm(confirmMsg))) {
      return;
    }
    setReviewingId(requestId);
    const res = await apiRequest(`/api/v1/platform-admin/succession-requests/${requestId}/review/`, {
      method: "POST",
      body: JSON.stringify({
        approve,
        review_note: approve ? "Verified supporting evidence via Super Admin Console." : "Declined after administrative review.",
      }),
    });
    setReviewingId(null);
    if (res.success) {
      setReviewFeedback(tr(res.message || "Succession review recorded."));
      loadSuccessions();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to process succession review."));
    }
  };

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] md:text-3xl">
            {tr("Family Workspaces")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Monitor registered Family Spaces, active plans, member counts, and storage utilization.")}
          </p>
        </div>
        <div className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          {tr("Total workspaces:")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{pagination.count}</strong>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "ACTIVE", "SUSPENDED", "LOCKED_STORAGE_FULL", "ARCHIVED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(st);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === st
                  ? "bg-brand text-white shadow-sm"
                  : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#736B5E] dark:text-[#A1A1AA] hover:border-[#C18B58]"
              }`}
            >
              {st === "ALL" ? tr("All Statuses") : tr(st)}
            </button>
          ))}

          <select
            value={planFilter}
            onChange={(e) => {
              setPage(1);
              setPlanFilter(e.target.value);
            }}
            className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] focus:border-[#C18B58] focus:outline-none"
          >
            <option value="all">{tr("All Subscription Plans")}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-faint" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Search family name, slug, or owner...")}
            className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-8 pr-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] focus:border-[#C18B58] focus:outline-none"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {reviewFeedback && (
        <div className="mt-6 rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-3.5 text-xs text-[#2B5338]">
          {reviewFeedback}
        </div>
      )}

      {/* Succession Requests Oversight */}
      {pendingSuccessions.length > 0 && (
        <div className="mt-6 rounded-3xl border border-amber-200 bg-amber-50/70 p-5 space-y-3">
          <h3 className="font-serif text-base font-bold text-amber-900">
            {tr("Continuity Succession Requests Pending Platform Review")} ({pendingSuccessions.length})
          </h3>
          <div className="space-y-3">
            {pendingSuccessions.map((sr) => (
              <div
                key={sr.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-white dark:bg-[#141417] p-4 text-xs"
              >
                <div>
                  <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {sr.family_name} · Generation {sr.generation_number} ({sr.reason_display})
                  </p>
                  <p className="text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                    {tr("Requested by:")} {sr.requested_by?.full_name} ({sr.requested_by?.email}) → Nominee:{" "}
                    {sr.nominee?.full_name || "Pending"}
                  </p>
                  {sr.verification_note && (
                    <p className="text-[#5A5A5A] dark:text-[#A1A1AA] mt-1">{tr("Note:")} {sr.verification_note}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={reviewingId === sr.id}
                    onClick={() => handleReviewSuccession(sr.id, true)}
                    className="rounded-xl bg-[#4A7C59] px-3.5 py-1.5 font-semibold text-white hover:bg-[#3B6448] disabled:opacity-50"
                  >
                    Approve &amp; Activate
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === sr.id}
                    onClick={() => handleReviewSuccession(sr.id, false)}
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    {tr("Decline")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workspaces Grid */}
      {loading ? (
        <div className="mt-10 flex items-center justify-center p-10">
          <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
        </div>
      ) : workspaces.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          {tr("No Family Workspaces matched the current filters.")}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className="flex flex-col justify-between rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm transition hover:border-[#C18B58]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{ws.name}</h3>
                      <p className="font-mono text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">slug: {ws.slug}</p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] px-2.5 py-0.5 text-[12px] font-semibold text-brand-ink">
                      {ws.plan_name} ({ws.subscription_status})
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        ws.status === "ACTIVE"
                          ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]"
                          : "bg-[#FDF2F2] text-[#9A3B3B]"
                      }`}
                    >
                      {tr(ws.status)}
                    </span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3">
                    <div className="flex items-center gap-1.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      <Users className="h-3.5 w-3.5 text-brand-ink" />
                      <span>{tr("Active Members")}</span>
                    </div>
                    <p className="mt-1 font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {ws.member_count}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3">
                    <div className="flex items-center gap-1.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      <HardDrive className="h-3.5 w-3.5 text-brand-ink" />
                      <span>{tr("Vault Storage")}</span>
                    </div>
                    <p className="mt-1 font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {Number(ws.storage_used_gb).toFixed(2)} GB / {ws.storage_limit_gb} GB
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-4 text-xs">
                <span className="text-[#736B5E] dark:text-[#A1A1AA] truncate max-w-[65%]">
                  {tr("Owner:")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{ws.owner_email || tr("Unrecorded")}</strong>
                </span>
                <Link
                  href={`/admin/workspaces/${ws.id}`}
                  className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:text-[#A97544]"
                >
                  <span>{tr("Manage")}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {pagination.total_pages > 1 && (
        <div className="mt-6 flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          <span>
            {tr("Page")} {pagination.current_page} of {pagination.total_pages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-1.5 font-semibold disabled:opacity-40"
            >
              {tr("Previous")}
            </button>
            <button
              type="button"
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-1.5 font-semibold disabled:opacity-40"
            >
              {tr("Next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
