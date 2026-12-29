"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Building2,
  CreditCard,
  HardDrive,
  TrendingUp,
  Download,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Plus,
  ShieldCheck,
  Repeat,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Activity,
  Layers,
  Bot,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { AnalyticsAiAssistant } from "@/components/analytics/AnalyticsAiAssistant";
import { openKinKeepAiAssistant } from "@/components/analytics/FloatingAiAssistant";

const RANGE_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "1y", label: "12M" },
  { id: "all", label: "All Time" },
  { id: "custom", label: "Custom" },
] as const;

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
}

export default function AdminDashboardPage() {
  const { tr } = useLanguage();
  const [range, setRange] = useState<string>("30d");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [hoverRevIdx, setHoverRevIdx] = useState<number | null>(null);
  const [hoverGrowIdx, setHoverGrowIdx] = useState<number | null>(null);

  const loadStats = useCallback(async () => {
    if (range === "custom" && (!customFrom || !customTo)) {
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const params = new URLSearchParams({ range });
    if (range === "custom") {
      params.set("date_from", customFrom);
      params.set("date_to", customTo);
    }
    const res = await apiRequest(`/api/v1/platform-admin/analytics/?${params.toString()}`);
    setLoading(false);
    if (res.success && res.data) {
      setDashboardData(res.data);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to load platform analytics."));
    }
  }, [range, customFrom, customTo]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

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
        setErrorMsg(tr("Failed to export audit report."));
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
      setErrorMsg(tr("Network error while exporting CSV."));
    } finally {
      setExporting(false);
    }
  };

  if (loading && !dashboardData) {
    return (
      <div className="p-10 flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
      </div>
    );
  }

  if (errorMsg && !dashboardData) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-6 text-xs text-red-800 dark:text-red-300 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="rounded-xl bg-white dark:bg-[#141417] border border-red-200 dark:border-red-900/50 px-3 py-1.5 font-semibold"
          >
            {tr("Retry")}
          </button>
        </div>
      </div>
    );
  }

  const metrics = dashboardData?.metrics || {};
  const health = dashboardData?.system_health || {};
  const storageByType = dashboardData?.storage_by_type || {};
  const monthlyRevenue: any[] = Array.isArray(dashboardData?.monthly_revenue)
    ? dashboardData.monthly_revenue
    : [];
  const monthlyGrowth: any[] = Array.isArray(dashboardData?.monthly_growth)
    ? dashboardData.monthly_growth
    : [];
  const failedPayments: any[] = Array.isArray(dashboardData?.failed_payments)
    ? dashboardData.failed_payments
    : [];
  const recentAuditLogs: any[] = Array.isArray(dashboardData?.recent_audit_logs)
    ? dashboardData.recent_audit_logs
    : [];
  const planDistribution: any[] = Array.isArray(dashboardData?.plan_distribution)
    ? dashboardData.plan_distribution
    : [];
  const providerBreakdown: any[] = Array.isArray(dashboardData?.provider_breakdown)
    ? dashboardData.provider_breakdown
    : [];
  const activityDaily: any[] = Array.isArray(dashboardData?.activity_daily)
    ? dashboardData.activity_daily
    : [];
  const alerts: any[] = Array.isArray(dashboardData?.alerts) ? dashboardData.alerts : [];

  // Revenue SVG Chart Coordinates
  const revW = 540;
  const revH = 190;
  const revPadX = 36;
  const revPadTop = 26;
  const revPadBottom = 26;
  const revValues = monthlyRevenue.map((m) => Number(m.etb || 0) + Number(m.usd || 0) * 120);
  const maxRevVal = Math.max(1, ...revValues);
  const revPoints = monthlyRevenue.map((m, idx) => {
    const x =
      monthlyRevenue.length <= 1
        ? revW / 2
        : revPadX + (idx / (monthlyRevenue.length - 1)) * (revW - revPadX * 2);
    const ratio = revValues[idx] / maxRevVal;
    const y = revH - revPadBottom - ratio * (revH - revPadTop - revPadBottom);
    return { x, y, raw: m, val: revValues[idx] };
  });
  const revLinePath = buildSmoothPath(revPoints);
  const revAreaPath =
    revPoints.length > 0
      ? `${revLinePath} L ${revPoints[revPoints.length - 1].x} ${revH - revPadBottom} L ${revPoints[0].x} ${revH - revPadBottom} Z`
      : "";
  const activeRevIdx =
    hoverRevIdx !== null && revPoints[hoverRevIdx] ? hoverRevIdx : Math.max(0, revPoints.length - 1);

  // Growth Two-Series SVG Coordinates
  const growW = 420;
  const growH = 180;
  const growPadX = 28;
  const growPadTop = 18;
  const growPadBottom = 26;
  const maxGrow = Math.max(1, ...monthlyGrowth.map((g) => Math.max(Number(g.users || 0), Number(g.workspaces || 0))));
  const userGrowPts = monthlyGrowth.map((g, i) => ({
    x: monthlyGrowth.length <= 1 ? growW / 2 : growPadX + (i / (monthlyGrowth.length - 1)) * (growW - growPadX * 2),
    y: growH - growPadBottom - (Number(g.users || 0) / maxGrow) * (growH - growPadTop - growPadBottom),
    label: g.month,
    val: g.users,
  }));
  const wsGrowPts = monthlyGrowth.map((g, i) => ({
    x: monthlyGrowth.length <= 1 ? growW / 2 : growPadX + (i / (monthlyGrowth.length - 1)) * (growW - growPadX * 2),
    y: growH - growPadBottom - (Number(g.workspaces || 0) / maxGrow) * (growH - growPadTop - growPadBottom),
    label: g.month,
    val: g.workspaces,
  }));
  const activeGrowIdx =
    hoverGrowIdx !== null && userGrowPts[hoverGrowIdx]
      ? hoverGrowIdx
      : Math.max(0, userGrowPts.length - 1);

  // Subscription Donut Slices
  const subSegments = [
    { key: "Active", count: Number(metrics.active_subscriptions ?? 0), color: "#4A7C59" },
    { key: "Trialing", count: Number(metrics.trialing_subscriptions ?? 0), color: "#C18B58" },
    { key: "Past due", count: Number(metrics.past_due_subscriptions ?? 0), color: "#D99B26" },
    {
      key: "Canceled",
      count: Number(metrics.canceled_subscriptions ?? 0) + Number(metrics.expired_subscriptions ?? 0),
      color: "#C45B4D",
    },
  ];
  const subTotal = subSegments.reduce((sum, s) => sum + s.count, 0);
  const standingPct =
    subTotal > 0
      ? (((subSegments[0].count + subSegments[1].count) / subTotal) * 100).toFixed(1)
      : "100.0";

  // Storage Breakdown
  const totalStorageMb = Math.max(0.01, Number(metrics.total_storage_mb ?? 0));
  const imgMb = Number(storageByType.IMAGE?.size_mb ?? 0);
  const vidMb = Number(storageByType.VIDEO?.size_mb ?? 0);
  const audMb = Number(storageByType.AUDIO?.size_mb ?? 0);
  const docMb = Number(storageByType.DOCUMENT?.size_mb ?? 0);
  const capGb = Math.max(1, Number(metrics.total_families || 1) * Number(metrics.default_storage_quota_gb || 5));
  const capUsedPct = Math.min(100, ((Number(metrics.total_storage_gb || 0) / capGb) * 100)).toFixed(1);

  return (
    <div className="p-5 sm:p-8 max-w-[1440px] mx-auto space-y-6">
      {/* Page Title & Action Strip matching ui_part3.pdf Page 1 */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Dashboard")}
          </h1>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("A clear view of your platform, all in one place.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-1 shadow-xs">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                  range === opt.id
                    ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88]"
                    : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                }`}
              >
                {tr(opt.label)}
              </button>
            ))}
          </div>

          {range === "custom" && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-2.5 py-1 text-xs">
              <input
                type="date"
                aria-label={tr("Start date")}
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
              />
              <span className="text-[#736B5E]">→</span>
              <input
                type="date"
                aria-label={tr("End date")}
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#736B5E] dark:text-[#A1A1AA] ${loading ? "animate-spin" : ""}`} />
            <span>{tr("Refresh")}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportAuditCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50 shadow-xs"
          >
            <Download className="h-3.5 w-3.5 text-[#736B5E] dark:text-[#A1A1AA]" />
            <span>{exporting ? tr("Exporting...") : tr("Export report")}</span>
          </button>

          <button
            type="button"
            onClick={() => openKinKeepAiAssistant({ range })}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#241B12] dark:bg-[#C18B58] hover:bg-[#C18B58] dark:hover:bg-[#AA7345] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors"
          >
            <Bot className="h-3.5 w-3.5 text-[#E4BD88] dark:text-white" />
            <span>{tr("Ask AI")}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tr("Quick actions")}</span>
            </button>
            {quickOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-xl z-40 py-1.5 text-xs">
                <Link
                  href="/admin/settings#notices"
                  onClick={() => setQuickOpen(false)}
                  className="block px-4 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Send announcement")}
                </Link>
                <Link
                  href="/admin/billing?tab=plans"
                  onClick={() => setQuickOpen(false)}
                  className="block px-4 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Manage plans")}
                </Link>
                <Link
                  href="/admin/billing?tab=payments"
                  onClick={() => setQuickOpen(false)}
                  className="block px-4 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Review payments")}
                </Link>
                <Link
                  href="/admin/support"
                  onClick={() => setQuickOpen(false)}
                  className="block px-4 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Support Queue")} ({metrics.open_tickets ?? 0})
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-800 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* 5 Figma KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs hover:border-[#C18B58]/50 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <span>{tr("Total users")}</span>
            <Users className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-2.5 font-sans text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {(metrics.total_users ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            <span className="font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
              ↗ +{metrics.new_users_period ?? 0}
            </span>{" "}
            {tr("in period")} · {metrics.active_users ?? 0} {tr("active")} · {metrics.inactive_users ?? 0} {tr("inactive")}
            {typeof metrics.users_growth_pct === "number" && (
              <span className="ml-1 text-[#C18B58] font-semibold">
                ({metrics.users_growth_pct >= 0 ? "+" : ""}
                {metrics.users_growth_pct}%)
              </span>
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs hover:border-[#C18B58]/50 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <span>{tr("Family workspaces")}</span>
            <Building2 className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-2.5 font-sans text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {(metrics.total_families ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            <span className="font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
              ↗ +{metrics.new_families_period ?? 0}
            </span>{" "}
            {tr("in period")} · {metrics.active_families ?? 0} {tr("active")} · {metrics.inactive_families ?? 0} {tr("inactive")}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs hover:border-[#C18B58]/50 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <span>{tr("Active subscriptions")}</span>
            <Repeat className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-2.5 font-sans text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {(metrics.active_subscriptions ?? 0).toLocaleString()}
          </p>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {metrics.trialing_subscriptions ?? 0} {tr("trialing")} · {metrics.past_due_subscriptions ?? 0} {tr("past due")}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs hover:border-[#C18B58]/50 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <span>{tr("Verified revenue")}</span>
            <CreditCard className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-2.5 font-sans text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {Number(metrics.revenue_etb || 0).toLocaleString()} ETB
          </p>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            <span className="font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
              +${Number(metrics.revenue_usd || 0).toLocaleString()} USD
            </span>{" "}
            · {tr("Period")}: {Number(metrics.revenue_period_etb || 0).toLocaleString()} ETB
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-xs hover:border-[#C18B58]/50 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <span>{tr("Total storage")}</span>
            <HardDrive className="h-4 w-4 text-[#C18B58]" />
          </div>
          <p className="mt-2.5 font-sans text-3xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
            {Number(metrics.total_storage_gb ?? 0).toFixed(2)} GB
          </p>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {Number(metrics.total_storage_mb ?? 0).toFixed(1)} MB · {metrics.total_files ?? 0} {tr("files")}
          </p>
        </div>
      </div>

      {/* Charts Row: Revenue Overview (7) + Platform Growth (5) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Revenue overview */}
        <div className="lg:col-span-7 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Revenue overview")}
              </h2>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Recurring revenue from verified transactions")}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <span className="text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {Number(metrics.revenue_period_etb || 0).toLocaleString()} ETB
                </span>
                {Number(metrics.revenue_period_usd || 0) > 0 && (
                  <span className="rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                    +${Number(metrics.revenue_period_usd || 0).toLocaleString()} USD
                  </span>
                )}
              </div>
            </div>
            <Link href="/admin/billing?tab=payments" className="text-xs font-semibold text-[#C18B58] hover:underline inline-flex items-center gap-1">
              <span>{tr("View Payments")}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {monthlyRevenue.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("No completed payment transactions recorded in the selected window yet.")}
            </div>
          ) : (
            <div className="mt-5 relative">
              <svg viewBox={`0 0 ${revW} ${revH}`} className="w-full h-48 overflow-visible">
                <defs>
                  <linearGradient id="kkRevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C18B58" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#C18B58" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75, 1].map((tStep) => {
                  const yPos = revH - revPadBottom - tStep * (revH - revPadTop - revPadBottom);
                  return (
                    <line
                      key={tStep}
                      x1={revPadX}
                      x2={revW - revPadX}
                      y1={yPos}
                      y2={yPos}
                      stroke="currentColor"
                      className="text-[#EFEAE0] dark:text-[#242429]"
                      strokeDasharray="3 3"
                    />
                  );
                })}
                {revAreaPath && <path d={revAreaPath} fill="url(#kkRevFill)" />}
                {revLinePath && (
                  <path
                    d={revLinePath}
                    fill="none"
                    stroke="#C18B58"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {revPoints.map((pt, idx) => {
                  const isActivePt = idx === activeRevIdx;
                  return (
                    <g
                      key={pt.raw.month_key}
                      onMouseEnter={() => setHoverRevIdx(idx)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActivePt ? 5.5 : 3.5}
                        fill="#FFFFFF"
                        stroke="#C18B58"
                        strokeWidth={isActivePt ? 3 : 2}
                      />
                      <text
                        x={pt.x}
                        y={revH - 6}
                        textAnchor="middle"
                        className="fill-[#736B5E] dark:fill-[#A1A1AA] text-[10px]"
                      >
                        {pt.raw.month}
                      </text>
                    </g>
                  );
                })}
              </svg>
              {revPoints[activeRevIdx] && (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#181716] dark:bg-[#242429] text-white px-3 py-1 text-[11px] font-medium">
                  <span>{revPoints[activeRevIdx].raw.month}:</span>
                  <strong>{Number(revPoints[activeRevIdx].raw.etb || 0).toLocaleString()} ETB</strong>
                  {Number(revPoints[activeRevIdx].raw.usd || 0) > 0 && (
                    <span>· ${Number(revPoints[activeRevIdx].raw.usd).toLocaleString()} USD</span>
                  )}
                  <span className="text-white/60">({revPoints[activeRevIdx].raw.tx_count} txns)</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Platform growth */}
        <div className="lg:col-span-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Platform growth")}
                </h2>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Total users & workspaces · last 6 months")}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#C18B58]" />
                  {tr("Users")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#4A7C59]" />
                  {tr("Workspaces")}
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {(metrics.total_users ?? 0).toLocaleString()}
              </span>
              <span className="text-xs text-[#4A7C59] dark:text-[#7BE0A3] font-semibold">
                +{metrics.new_users_30d ?? 0} {tr("last 30 days")}
              </span>
            </div>
          </div>

          <div className="mt-4">
            <svg viewBox={`0 0 ${growW} ${growH}`} className="w-full h-44 overflow-visible">
              {[0.25, 0.5, 0.75, 1].map((tStep) => {
                const yPos = growH - growPadBottom - tStep * (growH - growPadTop - growPadBottom);
                return (
                  <line
                    key={tStep}
                    x1={growPadX}
                    x2={growW - growPadX}
                    y1={yPos}
                    y2={yPos}
                    stroke="currentColor"
                    className="text-[#EFEAE0] dark:text-[#242429]"
                    strokeDasharray="3 3"
                  />
                );
              })}
              <path
                d={buildSmoothPath(userGrowPts)}
                fill="none"
                stroke="#C18B58"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d={buildSmoothPath(wsGrowPts)}
                fill="none"
                stroke="#4A7C59"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {userGrowPts.map((pt, idx) => {
                const isActivePt = idx === activeGrowIdx;
                return (
                  <g
                    key={pt.label}
                    onMouseEnter={() => setHoverGrowIdx(idx)}
                    onClick={() => setHoverGrowIdx(idx)}
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r="12" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActivePt ? "5" : "3"}
                      fill="#FFFFFF"
                      stroke="#C18B58"
                      strokeWidth={isActivePt ? "2.5" : "2"}
                    />
                    <text
                      x={pt.x}
                      y={growH - 6}
                      textAnchor="middle"
                      className={`text-[10px] ${
                        isActivePt
                          ? "fill-[#C18B58] font-bold"
                          : "fill-[#736B5E] dark:fill-[#A1A1AA]"
                      }`}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
              {wsGrowPts.map((pt, idx) => (
                <circle
                  key={`ws-${pt.label}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === activeGrowIdx ? "4.5" : "2.8"}
                  fill="#4A7C59"
                />
              ))}
            </svg>
            {userGrowPts[activeGrowIdx] && wsGrowPts[activeGrowIdx] && (
              <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#181716] dark:bg-[#242429] text-white px-3 py-1 text-[11px] font-medium">
                <span>{userGrowPts[activeGrowIdx].label}:</span>
                <strong className="text-[#E4BD88]">{userGrowPts[activeGrowIdx].val} {tr("Users")}</strong>
                <span>·</span>
                <strong className="text-[#7BE0A3]">{wsGrowPts[activeGrowIdx].val} {tr("Workspaces")}</strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Middle Row: Recent Platform Activity (7) + Subscription Status Donut (5) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-[#F2ECE1] dark:border-[#242429] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Recent platform activity")}
              </h2>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Operational events only. No private family content.")}
              </p>
            </div>
            <Link href="/admin/audit-logs" className="text-xs font-semibold text-[#C18B58] hover:underline">
              {tr("View audit logs")} →
            </Link>
          </div>

          {recentAuditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("No administrative audit events recorded yet.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#736B5E] dark:text-[#A1A1AA] border-b border-[#F2ECE1] dark:border-[#242429]">
                  <tr>
                    <th className="py-2.5 pl-6 pr-3 font-medium">{tr("Event")}</th>
                    <th className="px-3 py-2.5 font-medium">{tr("Reference")}</th>
                    <th className="px-3 py-2.5 font-medium">{tr("Status")}</th>
                    <th className="py-2.5 pl-3 pr-6 text-right font-medium">{tr("Time")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE1] dark:divide-[#242429]">
                  {recentAuditLogs.slice(0, 6).map((log: any) => (
                    <tr key={log.id} className="hover:bg-[#FAF8F5]/70 dark:hover:bg-[#1A1A1F]/70 transition-colors">
                      <td className="py-3 pl-6 pr-3 font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {String(log.action || "").replace(/_/g, " ")}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA] truncate max-w-[160px]">
                        {log.target_label || String(log.target_id || log.id).slice(0, 12)}
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[10px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                          {tr("Recorded")}
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-6 text-right text-[11px] text-[#A89F91] dark:text-[#71717A] whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Subscription Status Donut */}
        <div className="lg:col-span-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Subscription status")}
              </h2>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Paid & trial subscription records")}
              </p>
            </div>
            <Link href="/admin/billing?tab=subscriptions" className="text-xs font-semibold text-[#C18B58] hover:underline">
              {tr("View all")} →
            </Link>
          </div>

          <div className="my-5 flex flex-col sm:flex-row items-center gap-6">
            {/* SVG Donut */}
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="currentColor"
                  className="text-[#F2ECE1] dark:text-[#242429]"
                  strokeWidth="14"
                />
                {(() => {
                  const circumference = 2 * Math.PI * 46;
                  let offsetAcc = 0;
                  return subSegments.map((seg) => {
                    if (subTotal === 0 || seg.count === 0) return null;
                    const len = (seg.count / subTotal) * circumference;
                    const el = (
                      <circle
                        key={seg.key}
                        cx="60"
                        cy="60"
                        r="46"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${len} ${circumference}`}
                        strokeDashoffset={-offsetAcc}
                      />
                    );
                    offsetAcc += len;
                    return el;
                  });
                })()}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-sans text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {subTotal}
                </span>
                <span className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("subscriptions")}
                </span>
              </div>
            </div>

            {/* Breakdown Legend */}
            <div className="flex-1 w-full space-y-2.5 text-xs">
              {subSegments.map((seg) => {
                const pct = subTotal > 0 ? ((seg.count / subTotal) * 100).toFixed(1) : "0.0";
                return (
                  <div key={seg.key} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[#5A5A5A] dark:text-[#D4D4DC]">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                      <span>{tr(seg.key)}</span>
                    </span>
                    <span className="flex items-center gap-3 font-mono">
                      <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{seg.count}</strong>
                      <span className="w-11 text-right text-[#736B5E] dark:text-[#A1A1AA]">{pct}%</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] border-t border-[#F2ECE1] dark:border-[#242429] pt-3">
            <span className="inline-block w-2 h-2 rounded-full bg-[#4A7C59] mr-1.5" />
            {standingPct}% {tr("of recorded subscriptions are in good standing")}
          </p>
        </div>
      </div>

      {/* Bottom Row: Failed Payment Alerts (7) + Storage & System Monitoring (5) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#C45B4D]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Failed payment alerts")}
              </h2>
              {(metrics.failed_payments_count ?? 0) > 0 && (
                <span className="rounded-full bg-[#FDF2F2] dark:bg-red-950/40 px-2.5 py-0.5 text-[10px] font-semibold text-[#9A3B3B] dark:text-red-300">
                  {metrics.failed_payments_count} {tr("require attention")}
                </span>
              )}
            </div>
            <Link href="/admin/billing?tab=payments&status=FAILED" className="text-xs font-semibold text-[#C18B58] hover:underline">
              {tr("Review payments")} →
            </Link>
          </div>

          {failedPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA] flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#4A7C59]" />
              <span>{tr("No failed payments right now. Pending transactions:")} {metrics.pending_payments_count ?? 0}</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#736B5E] dark:text-[#A1A1AA] border-b border-[#F2ECE1] dark:border-[#242429]">
                  <tr>
                    <th className="py-2.5 pl-6 pr-3 font-medium">{tr("Transaction / Workspace")}</th>
                    <th className="px-3 py-2.5 font-medium">{tr("Amount")}</th>
                    <th className="px-3 py-2.5 font-medium">{tr("Reason")}</th>
                    <th className="py-2.5 pl-3 pr-6 text-right font-medium">{tr("Provider")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE1] dark:divide-[#242429]">
                  {failedPayments.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#FAF8F5]/70 dark:hover:bg-[#1A1A1F]/70">
                      <td className="py-3 pl-6 pr-3">
                        <p className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tx.reference}</p>
                        <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">{tx.family_name || "Workspace"}</p>
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tx.amount} {tx.currency}
                      </td>
                      <td className="px-3 py-3 text-[#9A3B3B] dark:text-red-300 truncate max-w-[180px]">
                        {tx.failure_reason}
                      </td>
                      <td className="py-3 pl-3 pr-6 text-right font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                        {tx.provider}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Storage & System Monitoring */}
        <div className="lg:col-span-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Storage monitoring")}
              </h2>
              <Link href="/admin/billing?tab=storage" className="text-xs font-semibold text-[#C18B58] hover:underline">
                {tr("Manage storage")} →
              </Link>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <div>
                <span className="text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {Number(metrics.total_storage_gb ?? 0).toFixed(2)} GB
                </span>
                <span className="ml-1.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  / {capGb} GB {tr("allocated")}
                </span>
              </div>
              <span className="rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                {capUsedPct}% {tr("used")}
              </span>
            </div>

            {/* Segmented Storage Bar */}
            <div className="mt-3 h-2.5 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden flex">
              <div style={{ width: `${(imgMb / totalStorageMb) * 100}%` }} className="bg-[#C18B58] h-full" />
              <div style={{ width: `${(vidMb / totalStorageMb) * 100}%` }} className="bg-[#4A7C59] h-full" />
              <div style={{ width: `${(audMb / totalStorageMb) * 100}%` }} className="bg-[#736B5E] h-full" />
              <div style={{ width: `${(docMb / totalStorageMb) * 100}%` }} className="bg-[#D99B26] h-full" />
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div>
                <p className="text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#C18B58]" />
                  {tr("Photos")}
                </p>
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">{imgMb} MB</p>
              </div>
              <div>
                <p className="text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#4A7C59]" />
                  {tr("Videos")}
                </p>
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">{vidMb} MB</p>
              </div>
              <div>
                <p className="text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#736B5E]" />
                  {tr("Audio")}
                </p>
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">{audMb} MB</p>
              </div>
              <div>
                <p className="text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#D99B26]" />
                  {tr("Documents")}
                </p>
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">{docMb} MB</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2 text-[#5A5A5A] dark:text-[#D4D4DC]">
              <AlertCircle className="w-3.5 h-3.5 text-[#D99B26] shrink-0" />
              <span>
                <strong>{metrics.near_limit_workspaces ?? 0}</strong> {tr("workspaces above 90% quota")} · DB:{" "}
                <strong className={health.database_connected ? "text-[#4A7C59]" : "text-red-600"}>
                  {health.database_connected ? tr("OK") : tr("ERR")}
                </strong>
              </span>
            </div>
            <Link href="/admin/workspaces" className="font-semibold text-[#C18B58] hover:underline">
              {tr("Review")}
            </Link>
          </div>
        </div>
      </div>

      {/* Plan Distribution, Payment Conversion & Operational Activity Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Subscription Plans Distribution */}
        <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C18B58]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Subscription plans")}
              </h2>
            </div>
            <Link href="/admin/billing?tab=plans" className="text-xs font-semibold text-[#C18B58] hover:underline">
              {tr("Manage")} →
            </Link>
          </div>
          {planDistribution.length === 0 ? (
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No subscription plans found.")}</p>
          ) : (
            <div className="space-y-3 text-xs">
              {(() => {
                const maxPlanSubs = Math.max(1, ...planDistribution.map((p) => Number(p.total_subscriptions || 0)));
                return planDistribution.map((p) => {
                  const pct = Math.round((Number(p.total_subscriptions || 0) / maxPlanSubs) * 100);
                  return (
                    <div key={p.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                          {p.name}{" "}
                          <span className="text-[10px] font-normal text-[#736B5E]">
                            ({Number(p.price_etb || 0).toLocaleString()} ETB)
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-[#5A5A5A] dark:text-[#D4D4DC] shrink-0">
                          {p.active_subscriptions} {tr("active")} / {p.total_subscriptions}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden">
                        <div className="h-full bg-[#C18B58] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>

        {/* Successful vs Failed Payments & Providers */}
        <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#4A7C59]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Payment health (period)")}
              </h2>
            </div>
            <span className="rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
              {metrics.payment_success_rate_pct ?? 100}% {tr("success")}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
              <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Completed")}</p>
              <p className="text-lg font-bold text-[#4A7C59]">{metrics.successful_payments_period ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
              <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Failed")}</p>
              <p className="text-lg font-bold text-[#C45B4D]">{metrics.failed_payments_period ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
              <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{tr("Pending")}</p>
              <p className="text-lg font-bold text-[#D99B26]">{metrics.pending_payments_period ?? 0}</p>
            </div>
          </div>
          {providerBreakdown.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#F2ECE1] dark:border-[#242429] text-xs">
              {providerBreakdown.map((pr) => (
                <div key={pr.provider} className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{pr.provider}</span>
                  <span className="text-[#736B5E] dark:text-[#A1A1AA]">
                    {pr.completed_count} OK / {pr.failed_count} {tr("failed")} · {Number(pr.etb_total || 0).toLocaleString()} ETB
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Operational Activity & Unusual Change Alerts */}
        <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#C18B58]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Activity & anomalies")}
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
              {metrics.audit_events_period ?? 0} {tr("events")}
            </span>
          </div>

          {activityDaily.length > 0 && (
            <div className="flex items-end gap-1 h-16 pt-2">
              {(() => {
                const slice = activityDaily.slice(-14);
                const maxEv = Math.max(1, ...slice.map((d) => Number(d.events || 0)));
                return slice.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${d.events} events`}
                    className="flex-1 rounded-t bg-[#C18B58]/80 hover:bg-[#C18B58] transition-all"
                    style={{ height: `${Math.max(10, Math.round((Number(d.events || 0) / maxEv) * 100))}%` }}
                  />
                ));
              })()}
            </div>
          )}

          <div className="space-y-2 text-xs">
            {alerts.length === 0 ? (
              <div className="rounded-xl bg-[#EAF3EC]/60 dark:bg-[#1E3325]/40 p-3 text-[11px] text-[#2B5338] dark:text-[#7BE0A3] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{tr("No unusual security or operational spikes detected.")}</span>
              </div>
            ) : (
              alerts.slice(0, 3).map((al, i) => (
                <div
                  key={`${al.code}-${i}`}
                  className={`rounded-xl p-2.5 text-[11px] flex items-start gap-2 border ${
                    al.severity === "warning"
                      ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200"
                      : "bg-[#FAF8F5] dark:bg-[#1A1A1F] border-[#EAE3D6] dark:border-[#242429] text-[#5A5A5A] dark:text-[#D4D4DC]"
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C18B58]" />
                  <span>{tr(al.message)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Super Admin AI Analytics Assistant */}
      <AnalyticsAiAssistant
        endpoint="/api/v1/platform-admin/analytics/ai-insights/"
        title="KinKeep Super Admin AI Assistant"
        subtitle="Ask natural-language questions backed exclusively by live PostgreSQL platform analytics."
        range={range}
        dateFrom={customFrom}
        dateTo={customTo}
        aiConfigured={dashboardData?.ai_configured}
        activeProvider={dashboardData?.active_ai_provider}
        suggestedQuestions={[
          "What is the current growth rate of KinKeep?",
          "How has our subscription revenue changed?",
          "Which subscription plan is most popular?",
          "Are there unusual changes in platform activity?",
          "Which areas need administrative attention?",
        ]}
      />

      {/* Figma Footer Trust Line */}
      <div className="pt-2 border-t border-[#EAE3D6] dark:border-[#242429] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#4A7C59]" />
          <span>{tr("Platform-level data only. Private family trees and memories are never shown.")}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3 h-3" />
          <span>{tr("Live database metrics · All times UTC")}</span>
        </span>
      </div>
    </div>
  );
}
