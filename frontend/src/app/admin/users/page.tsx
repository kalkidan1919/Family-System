"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Loader2,
  AlertTriangle,
  Download,
  X,
  Check,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  phone_number?: string | null;
  status: string;
  is_verified: boolean;
  is_staff: boolean;
  is_superuser: boolean;
  family_count: number;
  last_login_at?: string | null;
  created_at: string;
}

interface UserSummary {
  total_users: number;
  active_users: number;
  suspended_users: number;
  pending_users: number;
  new_users_30d: number;
}

function shortUsrCode(id: string) {
  return `USR-${String(id).replace(/-/g, "").slice(0, 5).toUpperCase()}`;
}

export default function AdminUsersPage() {
  const { tr } = useLanguage();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [summary, setSummary] = useState<UserSummary>({
    total_users: 0,
    active_users: 0,
    suspended_users: 0,
    pending_users: 0,
    new_users_30d: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filter inputs + applied filters (matching Figma Page 2 "Apply filters" & "Reset")
  const [draftSearch, setDraftSearch] = useState("");
  const [draftStatus, setDraftStatus] = useState("ALL");
  const [draftRole, setDraftRole] = useState("ALL");
  const [draftDateFrom, setDraftDateFrom] = useState("");
  const [appliedFilters, setAppliedFilters] = useState({
    search: "",
    status: "ALL",
    role: "ALL",
    dateFrom: "",
  });

  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [pagination, setPagination] = useState<{ count: number; total_pages: number; current_page: number }>({
    count: 0,
    total_pages: 1,
    current_page: 1,
  });

  // Slide-over User Details Drawer (Figma Pages 3–4)
  const [drawerUser, setDrawerUser] = useState<any | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  // Confirm Modals (Figma Pages 8–13)
  const [suspendModalUser, setSuspendModalUser] = useState<AdminUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("Account security review");
  const [suspendBusy, setSuspendBusy] = useState(false);

  const [noticeModalUser, setNoticeModalUser] = useState<AdminUser | null>(null);
  const [noticeSubject, setNoticeSubject] = useState("Please review your account security");
  const [noticeBody, setNoticeBody] = useState("");
  const [noticeBusy, setNoticeBusy] = useState(false);
  const [noticeSentDone, setNoticeSentDone] = useState(false);

  const searchParams = useSearchParams();

  useEffect(() => {
    const q = searchParams.get("search");
    if (q !== null) {
      setDraftSearch(q);
      setAppliedFilters((prev) => ({ ...prev, search: q.trim() }));
      setPage(1);
    }
  }, [searchParams]);

  const buildParams = useCallback(
    (includePage = true) => {
      const params = new URLSearchParams({ page_size: "8" });
      if (includePage) params.set("page", String(page));
      if (appliedFilters.status !== "ALL") params.set("status", appliedFilters.status);
      if (appliedFilters.role !== "ALL") params.set("role", appliedFilters.role);
      if (appliedFilters.dateFrom) params.set("date_from", appliedFilters.dateFrom);
      if (appliedFilters.search) params.set("search", appliedFilters.search);
      return params;
    },
    [page, appliedFilters]
  );

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = buildParams(true);
    const res: any = await apiRequest(`/api/v1/platform-admin/users/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setUsers(res.data);
      if (res.pagination) setPagination(res.pagination);
      if (res.summary) setSummary(res.summary);
    } else {
      setUsers([]);
      setErrorMsg(tr(res.error?.message || "Failed to load platform users."));
    }
  }, [buildParams]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleApplyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPage(1);
    setAppliedFilters({
      search: draftSearch.trim(),
      status: draftStatus,
      role: draftRole,
      dateFrom: draftDateFrom,
    });
  };

  const handleResetFilters = () => {
    setPage(1);
    setDraftSearch("");
    setDraftStatus("ALL");
    setDraftRole("ALL");
    setDraftDateFrom("");
    setAppliedFilters({ search: "", status: "ALL", role: "ALL", dateFrom: "" });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = buildParams(false);
      params.set("export", "csv");
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(`/api/v1/platform-admin/users/?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg(tr("Failed to export user directory."));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "kinkeep-users.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg(tr("Network error exporting users CSV."));
    } finally {
      setExporting(false);
    }
  };

  const openUserDrawer = async (u: AdminUser) => {
    setDrawerUser(u);
    setDrawerLoading(true);
    const res = await apiRequest(`/api/v1/platform-admin/users/${u.id}/`);
    setDrawerLoading(false);
    if (res.success && res.data) {
      setDrawerUser(res.data);
    }
  };

  const openSuspendModal = (u: AdminUser) => {
    setSuspendModalUser(u);
    setSuspendReason(u.status === "SUSPENDED" ? "Security review completed" : "Account security review");
  };

  const confirmSuspendOrActivate = async () => {
    if (!suspendModalUser) return;
    setSuspendBusy(true);
    setErrorMsg(null);
    const isSusp = suspendModalUser.status === "SUSPENDED";
    const endpoint = isSusp
      ? `/api/v1/platform-admin/users/${suspendModalUser.id}/activate/`
      : `/api/v1/platform-admin/users/${suspendModalUser.id}/suspend/`;
    const res = await apiRequest(endpoint, {
      method: "POST",
      body: JSON.stringify({ reason: suspendReason.trim() || "Administrative review" }),
    });
    setSuspendBusy(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Operation failed."));
      return;
    }
    const label = suspendModalUser.full_name || suspendModalUser.email;
    setToastMsg(
      isSusp
        ? `${label} ${tr("has been reactivated. Account access is restored.")} · ${tr("Audit log updated")}`
        : `${label} ${tr("has been suspended. Account access is restricted.")} · ${tr("Audit log updated")}`
    );
    setSuspendModalUser(null);
    if (drawerUser?.id === suspendModalUser.id) {
      setDrawerUser((prev: any) =>
        prev ? { ...prev, status: isSusp ? "ACTIVE" : "SUSPENDED" } : null
      );
    }
    await loadUsers();
  };

  const openNoticeModal = (u: AdminUser) => {
    setNoticeModalUser(u);
    setNoticeSentDone(false);
    setNoticeSubject("Please review your account security");
    setNoticeBody(
      `Hi ${u.full_name || u.email},\nPlease review your recent sign-in activity and confirm that your account details are up to date.\n— The KinKeep team`
    );
  };

  const confirmSendNotice = async () => {
    if (!noticeModalUser) return;
    setNoticeBusy(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/users/${noticeModalUser.id}/notice/`, {
      method: "POST",
      body: JSON.stringify({ subject: noticeSubject, message: noticeBody }),
    });
    setNoticeBusy(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to send notice."));
      return;
    }
    setNoticeSentDone(true);
    setToastMsg(`${tr("Notice delivered to")} ${noticeModalUser.full_name || noticeModalUser.email}. · ${tr("Audit log updated")}`);
  };

  const hasFiltersActive =
    Boolean(appliedFilters.search) ||
    appliedFilters.status !== "ALL" ||
    appliedFilters.role !== "ALL" ||
    Boolean(appliedFilters.dateFrom);

  const activePct =
    summary.total_users > 0 ? ((summary.active_users / summary.total_users) * 100).toFixed(1) : "0.0";
  const suspPct =
    summary.total_users > 0 ? ((summary.suspended_users / summary.total_users) * 100).toFixed(1) : "0.0";

  const startRow = pagination.count === 0 ? 0 : (pagination.current_page - 1) * 8 + 1;
  const endRow = Math.min(pagination.count, pagination.current_page * 8);

  const statusBadge = (st: string) => {
    if (st === "ACTIVE") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#4A7C59]" />
          {tr("Active")}
        </span>
      );
    }
    if (st === "SUSPENDED") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF2F2] dark:bg-red-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#9A3B3B] dark:text-red-300">
          <span className="w-1.5 h-1.5 rounded-full bg-[#9A3B3B]" />
          {tr("Suspended")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
        {tr(st)}
      </span>
    );
  };

  return (
    <div className="p-5 sm:p-8 max-w-[1440px] mx-auto space-y-6">
      {/* Header matching ui_part3.pdf Page 2 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Platform Users")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Manage platform accounts, access and account communications.")}
          </p>
        </div>

        <div className="inline-flex self-start items-center rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          {tr("User directory")} / <strong className="ml-1 text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("All accounts")}</strong>
        </div>
      </div>

      {/* 4 Figma Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs">
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Total users")}</p>
          <p className="mt-2 font-sans text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {summary.total_users.toLocaleString()}
          </p>
          <p className="mt-1.5 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("All registered accounts")}</p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs">
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Active users")}</p>
          <p className="mt-2 font-sans text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {summary.active_users.toLocaleString()}
          </p>
          <p className="mt-1.5 text-[11px]">
            <span className="text-[#736B5E] dark:text-[#A1A1AA]">{activePct}% {tr("of all accounts")} · </span>
            <span className="font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">{tr("Access enabled")}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs">
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Suspended users")}</p>
          <p className="mt-2 font-sans text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {summary.suspended_users.toLocaleString()}
          </p>
          <p className="mt-1.5 text-[11px]">
            <span className="text-[#736B5E] dark:text-[#A1A1AA]">{suspPct}% {tr("of all accounts")} · </span>
            <span className="font-semibold text-[#9A3B3B] dark:text-red-300">{tr("Access restricted")}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs">
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Newly registered")}</p>
          <p className="mt-2 font-sans text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {summary.new_users_30d.toLocaleString()}
          </p>
          <p className="mt-1.5 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
            {tr("Registered in last 30 days")}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Directory Card */}
      <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-xs overflow-hidden">
        {/* Card Header */}
        <div className="px-6 py-4 border-b border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {hasFiltersActive ? tr("Filtered users") : tr("All users")}
            </h2>
            <span className="rounded-md bg-[#FAF5EE] dark:bg-[#242429] px-2.5 py-0.5 text-xs font-mono font-semibold text-[#736B5E] dark:text-[#D4D4DC]">
              {pagination.count.toLocaleString()}
            </span>
            <span className="text-[11px] text-[#A89F91] hidden sm:inline">
              {tr("Account metadata only")}
            </span>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#736B5E] dark:text-[#A1A1AA]" />
            <span>{exporting ? tr("Exporting...") : tr("Export users")}</span>
          </button>
        </div>

        {/* Filter Bar matching Figma Page 2 */}
        <form
          onSubmit={handleApplyFilters}
          className="px-6 py-4 border-b border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center gap-2.5 justify-between"
        >
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A89F91]" />
              <input
                type="text"
                value={draftSearch}
                onChange={(e) => setDraftSearch(e.target.value)}
                placeholder={tr("Search by name or email...")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#101013] py-2 pl-8 pr-3 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              />
            </div>

            <select
              value={draftStatus}
              onChange={(e) => setDraftStatus(e.target.value)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#101013] px-3 py-2 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
            >
              <option value="ALL">{tr("Status: All accounts")}</option>
              <option value="ACTIVE">{tr("Active")}</option>
              <option value="PENDING">{tr("Pending")}</option>
              <option value="SUSPENDED">{tr("Suspended")}</option>
              <option value="DEACTIVATED">{tr("Deactivated")}</option>
            </select>

            <select
              value={draftRole}
              onChange={(e) => setDraftRole(e.target.value)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#101013] px-3 py-2 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
            >
              <option value="ALL">{tr("Role: All accounts")}</option>
              <option value="SUPERUSER">{tr("Root Superusers")}</option>
              <option value="STAFF">{tr("Platform Staff")}</option>
              <option value="STANDARD">{tr("Standard Users")}</option>
            </select>

            <input
              type="date"
              value={draftDateFrom}
              onChange={(e) => setDraftDateFrom(e.target.value)}
              title={tr("Registered after date")}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#101013] px-3 py-1.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
            />

            <button
              type="submit"
              className="rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors"
            >
              {tr("Apply filters")}
            </button>

            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] px-3.5 py-2 text-xs font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
            >
              {tr("Reset")}
            </button>
          </div>

          <span className="text-[11px] text-[#A89F91] whitespace-nowrap">8 {tr("per page")}</span>
        </form>

        {/* Table or Figma Empty States (Pages 14 & 15) */}
        {loading ? (
          <div className="p-14 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
          </div>
        ) : users.length === 0 && hasFiltersActive ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Search className="w-7 h-7 text-[#A89F91] mx-auto" />
            <h3 className="font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("No users match your filters")}
            </h3>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Try a different name, email, status or registration date.")}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 inline-flex items-center rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-5 py-2 text-xs font-semibold text-white"
            >
              {tr("Clear all filters")}
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <h3 className="font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Your user directory starts here")}
            </h3>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("New accounts will appear here when people register for KinKeep.")}
            </p>
            <button
              type="button"
              onClick={loadUsers}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-5 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr("Refresh directory")}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] dark:bg-[#1A1A1F] border-b border-[#EAE3D6] dark:border-[#242429] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                <tr>
                  <th className="py-3 pl-6 pr-3">{tr("User name")}</th>
                  <th className="px-3 py-3">{tr("Email")}</th>
                  <th className="px-3 py-3">{tr("Registered")}</th>
                  <th className="px-3 py-3 text-center">{tr("Workspaces")}</th>
                  <th className="px-3 py-3">{tr("Account status")}</th>
                  <th className="px-3 py-3">{tr("Last activity")}</th>
                  <th className="py-3 pl-3 pr-6 text-right">{tr("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE1] dark:divide-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA]">
                {users.map((u) => {
                  const isSuspended = u.status === "SUSPENDED";
                  return (
                    <tr key={u.id} className="hover:bg-[#FAF8F5]/70 dark:hover:bg-[#1A1A1F]/70 transition-colors">
                      <td className="py-3.5 pl-6 pr-3">
                        <button
                          type="button"
                          onClick={() => openUserDrawer(u)}
                          className="text-left font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58]"
                        >
                          {u.full_name || u.email}
                        </button>
                        <p className="text-[10px] font-mono text-[#A89F91]">
                          {shortUsrCode(u.id)}
                          {u.is_superuser ? " · SUPERUSER" : u.is_staff ? " · STAFF" : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 text-[#5A5A5A] dark:text-[#D4D4DC]">
                        {u.email}
                      </td>
                      <td className="px-3 py-3.5 text-[#736B5E] dark:text-[#A1A1AA] whitespace-nowrap">
                        {new Date(u.created_at).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-3 py-3.5 text-center font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {u.family_count}
                      </td>
                      <td className="px-3 py-3.5">{statusBadge(u.status)}</td>
                      <td className="px-3 py-3.5 text-[#736B5E] dark:text-[#A1A1AA] whitespace-nowrap">
                        {u.last_login_at
                          ? new Date(u.last_login_at).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })
                          : tr("No login yet")}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openUserDrawer(u)}
                            className="rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] px-2.5 py-1 text-[11px] font-medium text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58]"
                          >
                            {tr("View")}
                          </button>
                          <button
                            type="button"
                            onClick={() => openSuspendModal(u)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              isSuspended
                                ? "border-[#4A7C59]/40 bg-white dark:bg-[#1A1A1F] text-[#4A7C59] dark:text-[#7BE0A3] hover:bg-[#EAF3EC]"
                                : "border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] text-[#9A3B3B] dark:text-red-300 hover:border-[#9A3B3B]"
                            }`}
                          >
                            {isSuspended ? tr("Reactivate") : tr("Suspend")}
                          </button>
                          <button
                            type="button"
                            onClick={() => openNoticeModal(u)}
                            className="rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] px-2.5 py-1 text-[11px] font-medium text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58]"
                          >
                            {tr("Send Notice")}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer matching Figma Page 2 */}
        <div className="px-6 py-4 border-t border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center justify-between gap-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          <span>
            {tr("Showing")} {startRow}–{endRow} {tr("of")} {pagination.count.toLocaleString()} {tr("users")}
          </span>
          {pagination.total_pages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] px-3 py-1.5 font-medium disabled:opacity-40"
              >
                &larr; {tr("Previous")}
              </button>
              {Array.from({ length: Math.min(5, pagination.total_pages) }, (_, i) => i + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setPage(pNum)}
                  className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${
                    page === pNum
                      ? "bg-[#C18B58] text-white"
                      : "border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] text-[#5A5A5A] dark:text-[#D4D4DC]"
                  }`}
                >
                  {pNum}
                </button>
              ))}
              <button
                type="button"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] px-3 py-1.5 font-medium disabled:opacity-40"
              >
                {tr("Next")} &rarr;
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Audit Toast Banner (matching Figma Pages 5–6) */}
      {toastMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#4A7C59]/40 bg-[#EAF3EC] dark:bg-[#1E3325] px-4 py-2.5 text-xs text-[#2B5338] dark:text-[#7BE0A3]">
          <span className="flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </span>
          <button type="button" onClick={() => setToastMsg(null)} aria-label={tr("Close")}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Figma Footer Trust Strip */}
      <div className="pt-2 border-t border-[#EAE3D6] dark:border-[#242429] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#4A7C59]" />
          <span>{tr("Platform-level data only. Private family trees and memories are never shown.")}</span>
        </span>
        <span>{tr("Live database metrics · All times UTC")}</span>
      </div>

      {/* Slide-Over User Details Drawer (matching Figma Pages 3–4) */}
      {drawerUser && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md h-full bg-white dark:bg-[#141417] border-l border-[#EAE3D6] dark:border-[#242429] shadow-2xl flex flex-col">
            <div className="p-6 border-b border-[#F2ECE1] dark:border-[#242429] flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C18B58]">
                  {tr("USER DETAILS")}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {drawerUser.full_name || drawerUser.email}
                </h2>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{drawerUser.email}</p>
                <div className="mt-3 flex items-center gap-2.5">
                  {statusBadge(drawerUser.status)}
                  <span className="text-xs font-mono text-[#736B5E] dark:text-[#A1A1AA]">
                    {shortUsrCode(drawerUser.id)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerUser(null)}
                aria-label={tr("Close")}
                className="w-8 h-8 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-center text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {drawerLoading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr("Account information")}
                      </h3>
                      <Link
                        href={`/admin/users/${drawerUser.id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C18B58] hover:underline"
                      >
                        <span>{tr("Full Page")}</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                    <div className="space-y-2.5 border-t border-[#F2ECE1] dark:border-[#242429] pt-3">
                      <div className="flex justify-between">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Registered")}</span>
                        <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {new Date(drawerUser.created_at).toUTCString().replace("GMT", "UTC")}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Last activity")}</span>
                        <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {drawerUser.last_login_at
                            ? new Date(drawerUser.last_login_at).toLocaleDateString()
                            : tr("Never signed in")}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Email verification")}</span>
                        <span className={`font-semibold ${drawerUser.is_verified ? "text-[#4A7C59]" : "text-amber-700"}`}>
                          {drawerUser.is_verified ? tr("Verified") : tr("Unverified")}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Family workspaces")}</span>
                        <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {Array.isArray(drawerUser.workspaces) ? drawerUser.workspaces.length : drawerUser.family_count} {tr("associated · metadata only")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Subscription associations */}
                  <div className="space-y-2.5 border-t border-[#F2ECE1] dark:border-[#242429] pt-4">
                    <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Subscription associations")}
                    </h3>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Billing links only — no workspace content.")}
                    </p>
                    {Array.isArray(drawerUser.workspaces) && drawerUser.workspaces.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        {drawerUser.workspaces.map((ws: any) => (
                          <div
                            key={ws.family_id}
                            className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{ws.plan_name || "Free Heritage"}</p>
                              <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                                {ws.family_name} · {ws.role_name}
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                              {ws.subscription_status || "ACTIVE"}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#A89F91] italic">{tr("No workspace memberships yet.")}</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 text-[11px]">
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Administrative information only")}</p>
                    <p className="mt-0.5 text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Family memories and tree data are never accessible here.")}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="p-5 border-t border-[#F2ECE1] dark:border-[#242429] bg-[#FAF8F5]/70 dark:bg-[#18181D] space-y-3">
              <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Changes require confirmation and are recorded in audit logs.")}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => openSuspendModal(drawerUser)}
                  className={`rounded-xl py-2.5 px-3 text-xs font-semibold transition-colors ${
                    drawerUser.status === "SUSPENDED"
                      ? "border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                      : "bg-[#B85447] hover:bg-[#9A3B3B] text-white"
                  }`}
                >
                  {drawerUser.status === "SUSPENDED" ? tr("Reactivate user") : tr("Suspend user")}
                </button>
                <button
                  type="button"
                  onClick={() => openNoticeModal(drawerUser)}
                  className="rounded-xl bg-[#C18B58] hover:bg-[#A97544] py-2.5 px-3 text-xs font-semibold text-white transition-colors"
                >
                  {tr("Send Notice")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Modal (Figma Pages 8 & 9) */}
      {suspendModalUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <p className={`text-[10px] font-bold uppercase tracking-[0.16em] ${suspendModalUser.status === "SUSPENDED" ? "text-[#C18B58]" : "text-[#9A3B3B]"}`}>
                {suspendModalUser.status === "SUSPENDED" ? tr("RESTORE ACCOUNT ACCESS") : tr("SUSPEND ACCOUNT ACCESS")}
              </p>
              <button
                type="button"
                onClick={() => setSuspendModalUser(null)}
                aria-label={tr("Close")}
                className="w-7 h-7 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {suspendModalUser.status === "SUSPENDED" ? tr("Reactivate") : tr("Suspend")}{" "}
              {suspendModalUser.full_name || suspendModalUser.email}?
            </h3>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
              {suspendModalUser.status === "SUSPENDED"
                ? tr("This user will be able to sign in and access associated workspaces again. Existing workspace permissions and subscriptions are unchanged.")
                : tr("This user will be signed out and will not be able to access KinKeep until reactivated. This does not cancel subscriptions or delete account data.")}
            </p>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                {tr("REASON FOR AUDIT LOG")}
              </label>
              <input
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#101013] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              />
            </div>

            <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("This administrative action is recorded in audit logs.")}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSuspendModalUser(null)}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                disabled={suspendBusy}
                onClick={confirmSuspendOrActivate}
                className={`rounded-xl py-2.5 text-xs font-semibold text-white disabled:opacity-60 ${
                  suspendModalUser.status === "SUSPENDED"
                    ? "bg-[#C18B58] hover:bg-[#A97544]"
                    : "bg-[#B85447] hover:bg-[#9A3B3B]"
                }`}
              >
                {suspendBusy
                  ? tr("Processing...")
                  : suspendModalUser.status === "SUSPENDED"
                  ? tr("Reactivate user")
                  : tr("Suspend user")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Notice Confirmation & Sent Modal (Figma Pages 10–13) */}
      {noticeModalUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 shadow-2xl space-y-4">
            {noticeSentDone ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-[#4A7C59] dark:text-[#7BE0A3]">
                  <Check className="w-5 h-5" />
                  <h3 className="font-serif text-xl font-bold">{tr("Notice sent")}</h3>
                </div>
                <p className="text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Your notice was sent to")} <strong>{noticeModalUser.full_name || noticeModalUser.email}</strong>.
                </p>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{noticeModalUser.email}</p>
                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Delivery request recorded in audit logs.")}
                </p>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setNoticeModalUser(null)}
                    className="rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-6 py-2 text-xs font-semibold text-white"
                  >
                    {tr("Done")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C18B58]">
                    {tr("CONFIRM ACCOUNT COMMUNICATION")}
                  </p>
                  <button
                    type="button"
                    onClick={() => setNoticeModalUser(null)}
                    aria-label={tr("Close")}
                    className="w-7 h-7 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Send notice to")} {noticeModalUser.full_name || noticeModalUser.email}?
                  </h3>
                  <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("To:")} {noticeModalUser.email}
                  </p>
                </div>

                <div className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#101013] p-4 space-y-2.5 text-xs">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("SUBJECT")}
                  </label>
                  <input
                    type="text"
                    value={noticeSubject}
                    onChange={(e) => setNoticeSubject(e.target.value)}
                    className="w-full rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                  <textarea
                    rows={4}
                    value={noticeBody}
                    onChange={(e) => setNoticeBody(e.target.value)}
                    className="w-full rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] resize-none"
                  />
                </div>

                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("This notice will be sent by email and recorded in audit logs. Account communications only.")}
                </p>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setNoticeModalUser(null)}
                    className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    {tr("Cancel")}
                  </button>
                  <button
                    type="button"
                    disabled={noticeBusy}
                    onClick={confirmSendNotice}
                    className="rounded-xl bg-[#C18B58] hover:bg-[#A97544] py-2.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {noticeBusy ? tr("Sending...") : tr("Send Notice")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
