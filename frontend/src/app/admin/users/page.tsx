"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Download,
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

export default function AdminUsersPage() {
  const { tr } = useLanguage();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [staffFilter, setStaffFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [pagination, setPagination] = useState<{ count: number; total_pages: number; current_page: number }>({
    count: 0,
    total_pages: 1,
    current_page: 1,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("search");
      if (q) {
        setSearchQuery(q);
        setDebouncedSearch(q);
      }
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams({ page: String(page) });
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (staffFilter !== "ALL") params.set("role", staffFilter);
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    if (debouncedSearch) params.set("search", debouncedSearch);
    return params;
  }, [page, statusFilter, staffFilter, dateFrom, dateTo, debouncedSearch]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = buildParams();
    const res: any = await apiRequest(`/api/v1/platform-admin/users/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setUsers(res.data);
      if (res.pagination) setPagination(res.pagination);
    } else {
      setUsers([]);
      setErrorMsg(tr(res.error?.message || "Failed to load platform users."));
    }
  }, [buildParams]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = buildParams();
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

  const statusBadge = (st: string) => {
    if (st === "ACTIVE") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A7C59]">
          <CheckCircle2 className="h-3 w-3" />
          Active
        </span>
      );
    }
    if (st === "SUSPENDED") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FDF2F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A3B3B]">
          <XCircle className="h-3 w-3" />
          Suspended
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        {st}
      </span>
    );
  };

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] md:text-3xl">
            {tr("Platform Users")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E]">
            {tr("Search registered KinKeep accounts")} ({pagination.count} {tr("matching records")}).
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-4 py-2 text-xs font-semibold text-[#2B2B2B] hover:bg-[#FAF8F5] disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-[#C18B58]" />
          <span>{exporting ? tr("Exporting...") : tr("Export CSV")}</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="mt-8 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "ACTIVE", "PENDING", "SUSPENDED", "DEACTIVATED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(st);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === st
                  ? "bg-[#C18B58] text-white shadow-sm"
                  : "border border-[#EAE3D6] bg-white text-[#736B5E] hover:border-[#C18B58]"
              }`}
            >
              {st === "ALL" ? "All Statuses" : st}
            </button>
          ))}

          <select
            value={staffFilter}
            onChange={(e) => {
              setPage(1);
              setStaffFilter(e.target.value);
            }}
            className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 text-xs font-semibold text-[#736B5E]"
          >
            <option value="ALL">All Platform Roles</option>
            <option value="SUPERUSER">Root Superusers</option>
            <option value="STAFF">Platform Staff</option>
            <option value="STANDARD">Standard Users Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#736B5E]">Registered:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPage(1);
                setDateFrom(e.target.value);
              }}
              className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 text-xs"
            />
            <span className="text-[#736B5E]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPage(1);
                setDateTo(e.target.value);
              }}
              className="rounded-xl border border-[#EAE3D6] bg-white px-3 py-1.5 text-xs"
            />
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("Search name, email, or phone...")}
              className="w-full rounded-xl border border-[#EAE3D6] bg-white py-2 pl-8 pr-4 text-xs text-[#2B2B2B]"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Users Table */}
      <div className="mt-6 overflow-hidden rounded-3xl border border-[#EAE3D6] bg-white shadow-sm">
        {loading ? (
          <div className="p-10 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
          </div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#736B5E]">
            No users matched the current filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE3D6] bg-[#FAF8F5] font-medium text-[#736B5E]">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Account</th>
                  <th className="px-3 py-3.5">Status</th>
                  <th className="px-3 py-3.5">Platform Privilege</th>
                  <th className="px-3 py-3.5">Workspaces</th>
                  <th className="px-3 py-3.5">Last Login / Registered</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D6] text-[#2B2B2B]">
                {users.map((u) => (
                  <tr key={u.id} className="transition hover:bg-[#FAF8F5]">
                    <td className="py-4 pl-6 pr-3">
                      <Link
                        href={`/admin/users/${u.id}`}
                        className="font-serif font-bold text-sm text-[#2B2B2B] hover:text-[#C18B58]"
                      >
                        {u.full_name || u.email}
                      </Link>
                      <p className="text-[11px] text-[#736B5E]">
                        {u.email} {u.is_verified ? "· Verified" : "· Unverified"}
                      </p>
                    </td>
                    <td className="px-3 py-4">{statusBadge(u.status)}</td>
                    <td className="px-3 py-4">
                      {u.is_superuser ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] border border-[#C18B58]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#9C6635]">
                          <ShieldCheck className="h-3 w-3" />
                          Root Superuser
                        </span>
                      ) : u.is_staff ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#C18B58]">
                          Platform Staff
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#736B5E]">Standard User</span>
                      )}
                    </td>
                    <td className="px-3 py-4 text-[#736B5E]">{u.family_count}</td>
                    <td className="px-3 py-4 text-[#736B5E]">
                      <p>{u.last_login_at ? `Login: ${new Date(u.last_login_at).toLocaleDateString()}` : "No login yet"}</p>
                      <p className="text-[10px] text-[#A89F91]">Joined: {new Date(u.created_at).toLocaleDateString()}</p>
                    </td>
                    <td className="py-4 pl-3 pr-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/admin/users/${u.id}/notice`}
                          title={tr("Send notice")}
                          className="rounded-lg border border-[#EAE3D6] p-1.5 text-[#736B5E] hover:border-[#C18B58] hover:text-[#C18B58]"
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          href={`/admin/users/${u.id}/suspend`}
                          title={u.status === "SUSPENDED" ? tr("Activate account") : tr("Suspend account")}
                          className="rounded-lg border border-[#EAE3D6] p-1.5 text-[#736B5E] hover:border-[#9A3B3B] hover:text-[#9A3B3B]"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5EE] px-2.5 py-1.5 font-semibold text-[#C18B58] hover:bg-[#F3E9DC]"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pagination.total_pages > 1 && (
        <div className="mt-5 flex items-center justify-between text-xs text-[#736B5E]">
          <span>
            Page {pagination.current_page} of {pagination.total_pages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-[#EAE3D6] bg-white px-3.5 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-xl border border-[#EAE3D6] bg-white px-3.5 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
