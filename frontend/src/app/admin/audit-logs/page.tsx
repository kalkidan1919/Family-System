"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Download, AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AdminAuditLogsPage() {
  const { tr } = useLanguage();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [targetTypeFilter, setTargetTypeFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });
  const [exporting, setExporting] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(page) });
    if (actionFilter !== "ALL") params.set("action", actionFilter);
    if (targetTypeFilter !== "ALL") params.set("target_type", targetTypeFilter);
    if (searchQuery.trim()) params.set("search", searchQuery.trim());

    const res: any = await apiRequest(`/api/v1/platform-admin/audit-logs/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setLogs(res.data);
      if (res.pagination) setPagination(res.pagination);
    } else {
      setLogs([]);
      setErrorMsg(tr(res.error?.message || "Failed to load audit logs."));
    }
  }, [page, actionFilter, targetTypeFilter, searchQuery]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ export: "csv" });
      if (actionFilter !== "ALL") params.set("action", actionFilter);
      if (targetTypeFilter !== "ALL") params.set("target_type", targetTypeFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(`/api/v1/platform-admin/audit-logs/?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg(tr("Failed to export audit CSV."));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "adera-audit-logs.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg(tr("Network error exporting audit logs."));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] md:text-3xl">
            {tr("Platform Security Audit Logs")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Immutable accountability trail")} ({pagination.count} {tr("matching records")}).
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-brand-ink" />
          <span>{exporting ? tr("Exporting...") : tr("Export CSV")}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="mt-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => {
              setPage(1);
              setActionFilter(e.target.value);
            }}
            className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
          >
            <option value="ALL">{tr("All Actions")}</option>
            <option value="USER_SUSPEND">USER_SUSPEND</option>
            <option value="USER_ACTIVATE">USER_ACTIVATE</option>
            <option value="USER_NOTICE">USER_NOTICE</option>
            <option value="WORKSPACE_STATUS_CHANGE">WORKSPACE_STATUS_CHANGE</option>
            <option value="PLAN_CREATE">PLAN_CREATE</option>
            <option value="PLAN_UPDATE">PLAN_UPDATE</option>
            <option value="PAYMENT_RECONCILED">PAYMENT_RECONCILED</option>
            <option value="SUPPORT_RESOLVED">SUPPORT_RESOLVED</option>
            <option value="SETTINGS_UPDATE">SETTINGS_UPDATE</option>
          </select>

          <select
            value={targetTypeFilter}
            onChange={(e) => {
              setPage(1);
              setTargetTypeFilter(e.target.value);
            }}
            className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
          >
            <option value="ALL">{tr("All Targets")}</option>
            <option value="User">{tr("User")}</option>
            <option value="UserRole">{tr("UserRole")}</option>
            <option value="Family">{tr("Family")}</option>
            <option value="Plan">{tr("Plan")}</option>
            <option value="PaymentTransaction">{tr("PaymentTransaction")}</option>
            <option value="PlatformNotice">{tr("PlatformNotice")}</option>
            <option value="PlatformSetting">{tr("PlatformSetting")}</option>
            <option value="SupportTicket">{tr("SupportTicket")}</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-faint" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setPage(1);
              setSearchQuery(e.target.value);
            }}
            placeholder={tr("Search actor email, target, ID...")}
            className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-8 pr-4 text-xs"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Logs Table */}
      <div className="mt-6 overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm">
        {loading ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("No audit log entries matched your filters.")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">{tr("Timestamp")}</th>
                  <th className="px-3 py-3.5">{tr("Actor")}</th>
                  <th className="px-3 py-3.5">{tr("Action")}</th>
                  <th className="px-3 py-3.5">{tr("Target")}</th>
                  <th className="py-3.5 pl-3 pr-6">{tr("IP / Details")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                    <td className="py-4 pl-6 pr-3 text-[#736B5E] dark:text-[#A1A1AA] whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-4 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {l.actor_email || "System"}
                    </td>
                    <td className="px-3 py-4">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[12px] font-semibold text-[#9C6635] dark:text-[#E4BD88]">
                        <ShieldCheck className="h-3 w-3" />
                        {tr(l.action)}
                      </span>
                    </td>
                    <td className="px-3 py-4">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {l.target_type}: {l.target_label || l.target_id}
                      </p>
                      <p className="font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">{l.target_id}</p>
                    </td>
                    <td className="py-4 pl-3 pr-6 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      <p>{l.ip_address || "Internal"}</p>
                      {l.details && Object.keys(l.details).length > 0 && (
                        <p className="font-mono text-[11px] truncate max-w-xs">
                          {JSON.stringify(l.details)}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pagination.total_pages > 1 && (
        <div className="mt-5 flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          <span>
            {tr("Page")} {pagination.current_page} of {pagination.total_pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              {tr("Previous")}
            </button>
            <button
              type="button"
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              {tr("Next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
