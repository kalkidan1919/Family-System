"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ChevronRight, Loader2, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AdminSupportPage() {
  const { tr } = useLanguage();
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ count: 0, total_pages: 1, current_page: 1 });

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ page: String(page) });
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (categoryFilter !== "ALL") params.set("category", categoryFilter);
    if (searchQuery.trim()) params.set("search", searchQuery.trim());

    const res: any = await apiRequest(`/api/v1/platform-admin/support/?${params.toString()}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) {
      setTickets(res.data);
      if (res.pagination) setPagination(res.pagination);
    } else {
      setTickets([]);
      setErrorMsg(tr(res.error?.message || "Failed to load support tickets."));
    }
  }, [page, statusFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] md:text-3xl">
            {tr("Support Tickets & Inquiries")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Assist family workspace administrators with billing, storage, account verification, and technical issues.")}
          </p>
        </div>
        <div className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          {tr("Matching tickets:")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{pagination.count}</strong>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "OPEN", "IN_PROGRESS", "WAITING_USER", "RESOLVED", "CLOSED"].map((st) => (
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
                  : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#736B5E] dark:text-[#A1A1AA] hover:border-[#C18B58]"
              }`}
            >
              {st === "ALL" ? tr("All Statuses") : tr(st)}
            </button>
          ))}

          <select
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
          >
            <option value="ALL">{tr("All Categories")}</option>
            <option value="BILLING">{tr("Billing")}</option>
            <option value="STORAGE">{tr("Storage")}</option>
            <option value="ACCOUNT">{tr("Account")}</option>
            <option value="GENEALOGY">{tr("Genealogy")}</option>
            <option value="TECHNICAL">{tr("Technical")}</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setPage(1);
              setSearchQuery(e.target.value);
            }}
            placeholder={tr("Search ticket #, subject, email...")}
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

      {/* Tickets Table */}
      <div className="mt-6 overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm">
        {loading ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("No support tickets matched the selected filters.")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">{tr("Ticket #")}</th>
                  <th className="px-3 py-3.5">{tr("Subject & Category")}</th>
                  <th className="px-3 py-3.5">{tr("Submitter / Workspace")}</th>
                  <th className="px-3 py-3.5">{tr("Priority")}</th>
                  <th className="px-3 py-3.5">{tr("Status")}</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">{tr("Manage")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                {tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]">
                    <td className="py-4 pl-6 pr-3 font-mono font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {t.ticket_number}
                    </td>
                    <td className="px-3 py-4">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{t.subject}</p>
                      <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                        {tr(t.category)} · {t.messages_count ?? 0} {tr("messages")}
                      </p>
                    </td>
                    <td className="px-3 py-4">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{t.user_email || tr("System")}</p>
                      <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">{t.family_name || tr("General")}</p>
                    </td>
                    <td className="px-3 py-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          t.priority === "URGENT" || t.priority === "HIGH"
                            ? "bg-[#FDF2F2] dark:bg-red-950/50 text-[#9A3B3B] dark:text-red-300"
                            : "bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58]"
                        }`}
                      >
                        {tr(t.priority)}
                      </span>
                    </td>
                    <td className="px-3 py-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          t.status === "RESOLVED" || t.status === "CLOSED"
                            ? "bg-[#EAF3EC] dark:bg-emerald-950/50 text-[#4A7C59] dark:text-emerald-300"
                            : "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {tr(t.status)}
                      </span>
                    </td>
                    <td className="py-4 pl-3 pr-6 text-right">
                      <Link
                        href={`/admin/support/${t.id}`}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1.5 font-semibold text-[#C18B58] hover:bg-[#F3E9DC]"
                      >
                        <span>{tr("Respond")}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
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
            {tr("Page")} {pagination.current_page} {tr("of")} {pagination.total_pages}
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
