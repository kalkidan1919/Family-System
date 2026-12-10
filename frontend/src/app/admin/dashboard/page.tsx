"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Building2,
  CreditCard,
  HardDrive,
  TrendingUp,
  Activity,
  Download,
  Loader2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/services/api";

export default function AdminDashboardPage() {
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadStats = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/dashboard/`);
    setLoading(false);
    if (res.success && res.data) {
      setDashboardData(res.data);
    } else {
      setErrorMsg(res.error?.message || "Failed to load platform analytics.");
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const handleExportAuditCsv = async () => {
    setExporting(true);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(`/api/v1/platform-admin/audit-logs/?export=csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg("Failed to export audit report.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "kinkeep-platform-audit-logs.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Network error while exporting CSV.");
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
      </div>
    );
  }

  if (errorMsg && !dashboardData) {
    return (
      <div className="p-6 md:p-10">
        <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-xs text-red-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="rounded-xl bg-white border border-red-200 px-3 py-1.5 font-semibold hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const metrics = dashboardData?.metrics || {};
  const health = dashboardData?.system_health || {};
  const monthlyRevenue: any[] = Array.isArray(dashboardData?.monthly_revenue)
    ? dashboardData.monthly_revenue
    : [];
  const recentAuditLogs: any[] = Array.isArray(dashboardData?.recent_audit_logs)
    ? dashboardData.recent_audit_logs
    : [];

  const maxEtb = Math.max(
    1,
    ...monthlyRevenue.map((m) => Number(m.etb || 0) + Number(m.usd || 0) * 120)
  );

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] md:text-3xl">
            Platform Dashboard
          </h1>
          <p className="mt-1 text-xs text-[#736B5E]">
            Live operational analytics across all KinKeep users, Family Workspaces, subscriptions, and payments.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-3.5 py-2 text-xs font-semibold text-[#736B5E] hover:bg-[#FAF8F5]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportAuditCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] hover:bg-[#FAF8F5] disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-[#C18B58]" />
            <span>{exporting ? "Exporting..." : "Export Audit CSV"}</span>
          </button>
        </div>
      </div>

      {/* KPI 4-Metric Grid (100% Real Database Metrics) */}
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#736B5E]">
            <span>Total Registered Users</span>
            <Users className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-3 font-serif text-3xl font-bold text-[#2B2B2B]">
            {(metrics.total_users ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-[#736B5E]">
            <span className="font-semibold text-[#4A7C59]">+{metrics.new_users_30d ?? 0}</span> new in last 30d ·{" "}
            {metrics.suspended_users ?? 0} suspended
          </p>
        </div>

        <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#736B5E]">
            <span>Family Workspaces</span>
            <Building2 className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-3 font-serif text-3xl font-bold text-[#2B2B2B]">
            {(metrics.total_families ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-[#736B5E]">
            <span className="font-semibold text-[#4A7C59]">{metrics.active_families ?? 0}</span> active ·{" "}
            {metrics.suspended_families ?? 0} suspended
          </p>
        </div>

        <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#736B5E]">
            <span>Active Subscriptions</span>
            <CreditCard className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-3 font-serif text-3xl font-bold text-[#2B2B2B]">
            {(metrics.active_subscriptions ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-[#736B5E]">
            {metrics.trialing_subscriptions ?? 0} trialing · {metrics.past_due_subscriptions ?? 0} past due ·{" "}
            {(metrics.expired_subscriptions ?? 0) + (metrics.canceled_subscriptions ?? 0)} inactive
          </p>
        </div>

        <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#736B5E]">
            <span>Completed Revenue</span>
            <TrendingUp className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-3 font-serif text-2xl font-bold text-[#2B2B2B]">
            {Number(metrics.revenue_etb || 0).toLocaleString()} ETB
          </p>
          <p className="mt-1 text-xs font-semibold text-[#4A7C59]">
            +${Number(metrics.revenue_usd || 0).toLocaleString()} USD
          </p>
          <p className="mt-1 text-[11px] text-[#736B5E]">
            {metrics.pending_payments_count ?? 0} pending · {metrics.failed_payments_count ?? 0} failed
          </p>
        </div>
      </div>

      {/* Revenue Overview & Storage/Health */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm lg:col-span-2 md:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
                Monthly Completed Revenue (Last 6 Months)
              </h3>
              <p className="text-xs text-[#736B5E]">
                Aggregated directly from verified PaymentTransaction ledger records
              </p>
            </div>
            <Link
              href="/admin/billing"
              className="text-xs font-semibold text-[#C18B58] hover:underline"
            >
              View Payments &rarr;
            </Link>
          </div>

          {monthlyRevenue.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-[#EAE3D6] bg-[#FAF8F5] p-8 text-center text-xs text-[#736B5E]">
              No completed payment transactions recorded in the last 6 months yet.
            </div>
          ) : (
            <div className="mt-8 flex h-48 items-end gap-4 border-b border-[#EAE3D6] pb-2">
              {monthlyRevenue.map((m) => {
                const weighted = Number(m.etb || 0) + Number(m.usd || 0) * 120;
                const heightPct = Math.max(12, Math.round((weighted / maxEtb) * 100));
                return (
                  <div key={m.month_key} className="flex flex-1 flex-col items-center gap-2">
                    <div
                      title={`${m.month}: ${Number(m.etb).toLocaleString()} ETB / $${Number(m.usd).toLocaleString()} USD (${m.tx_count} txns)`}
                      className="w-full max-w-[56px] rounded-t-xl bg-[#C18B58] transition"
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="text-[11px] font-medium text-[#736B5E]">{m.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between text-xs text-[#736B5E]">
              <span>Platform Storage Used</span>
              <HardDrive className="h-4 w-4 text-[#C18B58]" />
            </div>
            <div className="mt-3">
              <span className="font-serif text-3xl font-bold text-[#2B2B2B]">
                {Number(metrics.total_storage_gb ?? 0).toFixed(2)} GB
              </span>
              <span className="text-xs text-[#736B5E]">
                {" "}
                ({((metrics.total_storage_bytes ?? 0) / (1024 * 1024)).toFixed(1)} MB ready assets)
              </span>
            </div>
            <p className="mt-3 text-[11px] text-[#736B5E]">
              Default free workspace quota:{" "}
              <strong className="text-[#2B2B2B]">{metrics.default_storage_quota_gb ?? 5} GB</strong>
            </p>
          </div>

          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm">
            <h4 className="font-serif text-base font-bold text-[#2B2B2B]">System Status & Queues</h4>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#736B5E]">PostgreSQL Database:</span>
                <span className={`font-semibold ${health.database_connected ? "text-[#4A7C59]" : "text-red-700"}`}>
                  {health.database_connected ? "✓ Connected" : "✕ Disconnected"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#736B5E]">Maintenance Mode:</span>
                <span className={`font-semibold ${health.maintenance_mode ? "text-amber-700" : "text-[#4A7C59]"}`}>
                  {health.maintenance_mode ? "Enabled" : "Operational"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#736B5E]">Public Registrations:</span>
                <span className={`font-semibold ${health.allow_registrations ? "text-[#4A7C59]" : "text-amber-700"}`}>
                  {health.allow_registrations ? "Open" : "Paused"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#736B5E]">Open Support Tickets:</span>
                <Link href="/admin/support" className="font-semibold text-[#C18B58] hover:underline">
                  {metrics.open_tickets ?? 0}
                </Link>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#736B5E]">Pending Succession Claims:</span>
                <Link href="/admin/workspaces" className="font-semibold text-[#C18B58] hover:underline">
                  {metrics.pending_successions ?? 0}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Platform Operational Events */}
      <div className="mt-10 rounded-3xl border border-[#EAE3D6] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-[#EAE3D6] px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-[#2B2B2B]">
              Recent Platform Operational Events
            </h3>
            <p className="text-xs text-[#736B5E]">
              Immutable audit log stream. Private family content is never logged here.
            </p>
          </div>
          <Link
            href="/admin/audit-logs"
            className="text-xs font-semibold text-[#C18B58] hover:text-[#A97544]"
          >
            View Full Audit Trail &rarr;
          </Link>
        </div>

        {recentAuditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#736B5E]">
            No administrative audit events recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#EAE3D6]">
            {recentAuditLogs.map((log: any) => (
              <div
                key={log.id}
                className="flex items-center justify-between p-4 px-6 text-xs hover:bg-[#FAF8F5]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FAF5EE] text-[#C18B58]">
                    <Activity className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-[#2B2B2B]">{log.action.replace(/_/g, " ")}</p>
                    <p className="text-[11px] text-[#736B5E]">
                      {log.target_type}: {log.target_label || log.target_id} · by {log.actor_email || "System"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="rounded bg-[#FAF8F5] border border-[#EAE3D6] px-2 py-0.5 font-mono text-[10px] text-[#736B5E]">
                    {String(log.id).slice(0, 8)}
                  </span>
                  <span className="text-[11px] text-[#A89F91]">
                    {new Date(log.created_at).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
