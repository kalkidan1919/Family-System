"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Users,
  GitFork,
  BookOpen,
  Image as ImageIcon,
  Calendar,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Loader2,
  MapPin,
  BarChart3,
  HeartHandshake,
  HardDrive,
  ShieldCheck,
  Clock,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { AnalyticsAiAssistant } from "@/components/analytics/AnalyticsAiAssistant";
import { openKinKeepAiAssistant } from "@/components/analytics/FloatingAiAssistant";

const WORKSPACE_RANGE_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "1y", label: "12M" },
  { id: "all", label: "All Time" },
  { id: "custom", label: "Custom" },
] as const;

const ACTIVITY_FILTERS = [
  { id: "ALL", label: "All" },
  { id: "STORY", label: "Stories" },
  { id: "MEMORY", label: "Memories" },
  { id: "EVENT", label: "Events" },
  { id: "PERSON", label: "Tree" },
] as const;

function buildLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

interface DashboardSummary {
  family_id: string;
  family_name: string;
  family_slug: string;
  origin_city?: string;
  origin_country?: string;
  cover_image_url?: string;
  privacy?: string;
  member_count: number;
  generations_count: number;
  memories_count: number;
  events_count: number;
  storage_used_bytes: number;
  storage_limit_bytes: number;
}

export default function FamilyDashboardPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsRange, setAnalyticsRange] = useState<string>("30d");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentStories, setRecentStories] = useState<any[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);
  const [recentMemories, setRecentMemories] = useState<any[]>([]);

  // Interactive UI controls
  const [growthMetric, setGrowthMetric] = useState<"total_members" | "joined">("total_members");
  const [hoverGrowthIdx, setHoverGrowthIdx] = useState<number | null>(null);
  const [selectedMediaType, setSelectedMediaType] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<string>("ALL");

  const fallbackFamilyName = slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  const fetchDashboard = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    const [sumRes, storiesRes, eventsRes, memoriesRes] = await Promise.all([
      apiRequest<DashboardSummary>(`/api/v1/families/by-slug/${slug}/dashboard-summary`),
      apiRequest(`/api/v1/families/by-slug/${slug}/stories/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/events/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/memories/`),
    ]);

    if (sumRes.success && sumRes.data) setSummary(sumRes.data);
    if (storiesRes.success && Array.isArray(storiesRes.data)) {
      setRecentStories(storiesRes.data.slice(0, 3));
    }
    if (eventsRes.success && Array.isArray(eventsRes.data)) {
      const upcoming = eventsRes.data
        .filter((e: any) => !["PAST", "COMPLETED", "CANCELED", "CANCELLED"].includes(String(e.status || "").toUpperCase()))
        .slice(0, 4);
      setUpcomingEvents(upcoming);
    }
    if (memoriesRes.success && Array.isArray(memoriesRes.data)) {
      setRecentMemories(memoriesRes.data.slice(0, 4));
    }
    setLoading(false);
  }, [slug]);

  const fetchWorkspaceAnalytics = useCallback(async () => {
    if (!slug) return;
    if (analyticsRange === "custom" && (!customFrom || !customTo)) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    const q = new URLSearchParams({ range: analyticsRange });
    if (analyticsRange === "custom") {
      q.set("date_from", customFrom);
      q.set("date_to", customTo);
    }
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/analytics?${q.toString()}`);
    setAnalyticsLoading(false);
    if (res.success && res.data) {
      setAnalyticsData(res.data);
    } else {
      setAnalyticsError(tr(res.error?.message || "Unable to load family workspace analytics."));
    }
  }, [slug, analyticsRange, customFrom, customTo, tr]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    void fetchWorkspaceAnalytics();
  }, [fetchWorkspaceAnalytics]);

  const handleRefreshAll = () => {
    void fetchDashboard();
    void fetchWorkspaceAnalytics();
  };

  const familyName = summary?.family_name || access.familyName || fallbackFamilyName;
  const originCity = summary?.origin_city || "";
  const originCountry = summary?.origin_country || "";
  const locationBanner = [originCity, originCountry].filter(Boolean).join(", ");
  const heroBgUrl =
    resolveMediaUrl(summary?.cover_image_url || access.coverImageUrl) ||
    "/assets/images/hero-family.jpeg";
  const workspaceThumbUrl = resolveMediaUrl(summary?.cover_image_url || access.coverImageUrl);

  const am = analyticsData?.metrics || {};
  const genDist: any[] = Array.isArray(analyticsData?.generation_distribution)
    ? analyticsData.generation_distribution
    : [];
  const memberGrowth: any[] = Array.isArray(analyticsData?.member_growth)
    ? analyticsData.member_growth
    : [];
  const roleBreakdown: any[] = Array.isArray(analyticsData?.role_breakdown)
    ? analyticsData.role_breakdown
    : [];
  const contributors: any[] = Array.isArray(analyticsData?.contributors)
    ? analyticsData.contributors
    : [];
  const recentActivities: any[] = Array.isArray(analyticsData?.recent_activities)
    ? analyticsData.recent_activities
    : [];
  const mediaByType = analyticsData?.media_by_type || {};

  const usedBytes = am.storage_used_bytes ?? summary?.storage_used_bytes ?? 0;
  const limitBytes = am.storage_limit_bytes ?? summary?.storage_limit_bytes ?? 5 * 1024 * 1024 * 1024;
  const usedMb = Math.round((usedBytes / (1024 * 1024)) * 10) / 10;
  const limitMb = Math.max(1, Math.round(limitBytes / (1024 * 1024)));
  const storagePct = Math.min(100, Math.round((usedMb / limitMb) * 100));

  const awaitingReviews =
    Number(am.pending_tree_proposals ?? 0) + Number(am.unverified_relationship_claims ?? 0);

  // SVG Chart Metrics for Member Growth
  const chartW = 540;
  const chartH = 185;
  const padX = 34;
  const padTop = 24;
  const padBottom = 26;
  const growthVals = memberGrowth.map((m) =>
    growthMetric === "total_members" ? Number(m.total_members || 0) : Number(m.joined || 0)
  );
  const maxGrowthVal = Math.max(1, ...growthVals);
  const growthPts = memberGrowth.map((m, idx) => {
    const x =
      memberGrowth.length <= 1
        ? chartW / 2
        : padX + (idx / (memberGrowth.length - 1)) * (chartW - padX * 2);
    const y = chartH - padBottom - (growthVals[idx] / maxGrowthVal) * (chartH - padTop - padBottom);
    return { x, y, raw: m, val: growthVals[idx] };
  });
  const growthLinePath = buildLinePath(growthPts);
  const growthAreaPath =
    growthPts.length > 0
      ? `${growthLinePath} L ${growthPts[growthPts.length - 1].x} ${chartH - padBottom} L ${
          growthPts[0].x
        } ${chartH - padBottom} Z`
      : "";
  const activeGrowthIdx =
    hoverGrowthIdx !== null && growthPts[hoverGrowthIdx]
      ? hoverGrowthIdx
      : Math.max(0, growthPts.length - 1);

  // Genealogy Documentation Completeness Calculation (using only real fields)
  const totalPersons = Math.max(0, Number(am.total_persons ?? 0));
  const docMetrics = [
    {
      label: tr("Amharic Names"),
      count: Number(am.persons_with_amharic_name ?? 0),
      color: "#C18B58",
    },
    {
      label: tr("Birth Records"),
      count: Number(am.persons_with_birth_info ?? 0),
      color: "#4A7C59",
    },
    {
      label: tr("Biographies"),
      count: Number(am.persons_with_biography ?? 0),
      color: "#D99B26",
    },
    {
      label: tr("Linked User Accounts"),
      count: Number(am.linked_accounts_count ?? 0),
      color: "#736B5E",
    },
  ];
  const completenessPct =
    totalPersons > 0
      ? Math.min(
          100,
          Math.round(
            (docMetrics.reduce((acc, item) => acc + Math.min(item.count, totalPersons), 0) /
              (totalPersons * docMetrics.length)) *
              100
          )
        )
      : 0;

  // Media Type Segmented Storage
  const imgMb = Number(mediaByType.IMAGE?.size_mb ?? 0);
  const vidMb = Number(mediaByType.VIDEO?.size_mb ?? 0);
  const audMb = Number(mediaByType.AUDIO?.size_mb ?? 0);
  const docMb = Number(mediaByType.DOCUMENT?.size_mb ?? 0);
  const mediaTotalMb = Math.max(0.01, imgMb + vidMb + audMb + docMb);

  // Event RSVP Gauge
  const rsvpAttending = Number(am.rsvp_attending ?? 0);
  const rsvpPending = Number(am.rsvp_pending ?? 0) + Number(am.rsvp_tentative ?? 0);
  const rsvpDeclined = Number(am.rsvp_declined ?? 0);
  const rsvpTotal = rsvpAttending + rsvpPending + rsvpDeclined;

  const filteredActivities =
    activityFilter === "ALL"
      ? recentActivities
      : recentActivities.filter((a) => String(a.type || "").toUpperCase() === activityFilter);

  const activityHref = (type: string) => {
    const tUpper = String(type || "").toUpperCase();
    if (tUpper === "STORY") return `/${slug}/stories`;
    if (tUpper === "MEMORY") return `/${slug}/memories`;
    if (tUpper === "EVENT") return `/${slug}/events`;
    return `/${slug}/tree`;
  };

  const canWrite =
    !access.loading &&
    (access.isOwner ||
      access.isSteward ||
      ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
        access.roleCode
      ));

  return (
    <div className="space-y-7 pb-16">
      {/* 1. HERO BANNER WITH DIRECT AI & ACTION TRIGGERS */}
      <div className="relative rounded-2xl overflow-hidden bg-[#2B2B2B] text-white p-6 sm:p-9 shadow-sm border border-[#EAE3D6] dark:border-[#2D2D34]">
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/30 z-0" />
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40 mix-blend-overlay z-0"
          style={{ backgroundImage: `url('${heroBgUrl}')` }}
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {workspaceThumbUrl && (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-white/30 shadow-lg shrink-0 bg-black/30">
                <img
                  src={workspaceThumbUrl}
                  alt={familyName}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="max-w-2xl space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {locationBanner && (
                  <span className="inline-flex items-center space-x-1.5 text-[10px] uppercase tracking-widest px-2.5 py-1 rounded-full bg-white/10 text-[#EAE3D6] font-semibold border border-white/20">
                    <Sparkles className="w-3 h-3 text-[#C18B58]" />
                    <span>
                      {tr("ROOTED IN")} {locationBanner.toUpperCase()}
                    </span>
                  </span>
                )}
                {access.roleName && (
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#C18B58]/25 text-[#F4DFC6] font-semibold border border-[#C18B58]/40">
                    <ShieldCheck className="w-3 h-3 text-[#E4BD88]" />
                    <span>{tr(access.roleName)}</span>
                  </span>
                )}
                {awaitingReviews > 0 && (
                  <Link
                    href={`/${slug}/tree/proposals`}
                    className="inline-flex items-center gap-1 text-[10px] px-2.5 py-1 rounded-full bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 font-semibold border border-amber-400/40 transition-colors"
                  >
                    <AlertCircle className="w-3 h-3" />
                    <span>
                      {awaitingReviews} {tr("Pending Tree Review")}
                    </span>
                  </Link>
                )}
              </div>

              <h1 className="font-serif text-3xl sm:text-4xl font-normal leading-tight text-white">
                {familyName} {tr("Archive")}
              </h1>

              <p className="text-xs sm:text-sm text-[#EAE3D6] font-light leading-relaxed max-w-xl">
                {tr(
                  "One shared home for stories, photographs, family events, and the living branches of your family tree."
                )}
              </p>

              <div className="pt-1 flex flex-wrap gap-2.5">
                <Link
                  href={`/${slug}/tree`}
                  className="inline-flex items-center px-4 py-2 rounded-xl bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors gap-1.5"
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span>{t("nav.familyTree", "Family Tree")}</span>
                </Link>
                {!access.loading && access.canManageMembers && (
                  <Link
                    href={`/${slug}/members/invite`}
                    className="inline-flex items-center px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors gap-1.5"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{t("members.invite", "Invite Relative")}</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => openKinKeepAiAssistant({ range: analyticsRange })}
                  className="cursor-pointer inline-flex items-center px-4 py-2 rounded-xl bg-[#1A140E]/80 hover:bg-[#C18B58] text-[#F7E5CE] hover:text-white text-xs font-semibold border border-[#C18B58]/60 transition-all gap-1.5 shadow-sm"
                >
                  <Bot className="w-3.5 h-3.5 text-[#E4BD88]" />
                  <span>{tr("Ask KinKeep AI")}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Live Workspace Pulse Mini-Panel */}
          <div className="hidden xl:flex flex-col gap-2.5 rounded-2xl bg-black/40 backdrop-blur-md border border-white/15 p-4 min-w-[230px]">
            <div className="flex items-center justify-between text-[11px] text-[#EADBC8]">
              <span>{tr("Documentation Score")}</span>
              <span className="font-mono font-bold text-[#E4BD88]">{completenessPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#C18B58] rounded-full transition-all duration-500"
                style={{ width: `${completenessPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#EADBC8] pt-1 border-t border-white/10">
              <span>{tr("Vault Storage")}</span>
              <span className="font-mono font-semibold text-white">
                {usedMb} / {limitMb} MB
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#EADBC8]">
              <span>{tr("Activity (Period)")}</span>
              <span className="font-mono font-semibold text-[#7BE0A3]">
                {am.activity_total_period ?? 0} {tr("updates")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. FOUR INTERACTIVE CLICKABLE KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href={`/${slug}/tree`}
          className="group bg-white dark:bg-[#141417] p-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] shadow-xs hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] flex items-center justify-center group-hover:bg-[#C18B58] group-hover:text-white transition-colors">
              <GitFork className="w-4 h-4" />
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#A89F91] group-hover:text-[#C18B58] transition-colors" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">
            {t("dash.generations", "Generations Recorded")}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {loading ? "..." : `${am.documented_generations ?? summary?.generations_count ?? 0}`}
            </p>
            <span className="text-[11px] font-medium text-[#4A7C59] dark:text-[#7BE0A3]">
              {am.total_persons ?? 0} {tr("persons")}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {am.confirmed_parent_child_edges ?? 0} {tr("confirmed links")} ·{" "}
            {am.living_persons ?? 0} {tr("living")}
          </p>
        </Link>

        <Link
          href={`/${slug}/members`}
          className="group bg-white dark:bg-[#141417] p-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] shadow-xs hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] flex items-center justify-center group-hover:bg-[#C18B58] group-hover:text-white transition-colors">
              <Users className="w-4 h-4" />
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#A89F91] group-hover:text-[#C18B58] transition-colors" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">
            {t("members.title", "Family Members")}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {loading ? "..." : `${am.total_members ?? summary?.member_count ?? 0}`}
            </p>
            {(am.new_members_period ?? 0) > 0 && (
              <span className="text-[11px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                +{am.new_members_period} {tr("new")}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {am.active_members ?? 0} {tr("active")} · {am.pending_invitations ?? 0}{" "}
            {tr("pending invites")}
          </p>
        </Link>

        <Link
          href={`/${slug}/events`}
          className="group bg-white dark:bg-[#141417] p-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] shadow-xs hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] flex items-center justify-center group-hover:bg-[#C18B58] group-hover:text-white transition-colors">
              <Calendar className="w-4 h-4" />
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#A89F91] group-hover:text-[#C18B58] transition-colors" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">
            {t("dash.upcomingEvents", "Family Events")}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {loading ? "..." : `${am.total_events ?? summary?.events_count ?? 0}`}
            </p>
            <span className="text-[11px] font-medium text-[#C18B58]">
              {am.upcoming_events ?? upcomingEvents.length} {tr("upcoming")}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {rsvpAttending} {tr("attending")} · {am.guestbook_entries_count ?? 0} {tr("guestbook")}
          </p>
        </Link>

        <Link
          href={`/${slug}/memories`}
          className="group bg-white dark:bg-[#141417] p-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] shadow-xs hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] flex items-center justify-center group-hover:bg-[#C18B58] group-hover:text-white transition-colors">
              <ImageIcon className="w-4 h-4" />
            </div>
            <ArrowUpRight className="w-4 h-4 text-[#A89F91] group-hover:text-[#C18B58] transition-colors" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">
            {t("dash.memoriesStored", "Memories & Stories")}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {loading ? "..." : `${am.published_memories ?? summary?.memories_count ?? 0}`}
            </p>
            <span className="text-[11px] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
              + {am.published_stories ?? recentStories.length} {tr("stories")}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            {am.albums_count ?? 0} {tr("albums")} · {usedMb} MB {tr("used")}
          </p>
        </Link>
      </div>

      {/* 3. INTERACTIVE ANALYTICS COMMAND BAR */}
      <div className="space-y-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[#EAE3D6] dark:border-[#242429] pb-4">
          <div>
            <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#C18B58]" />
              <span>{tr("Family Workspace Analytics")}</span>
            </h2>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
              {tr("Live PostgreSQL statistics isolated strictly to this family space.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-1 shadow-xs">
              {WORKSPACE_RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAnalyticsRange(opt.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    analyticsRange === opt.id
                      ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88]"
                      : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                  }`}
                >
                  {tr(opt.label)}
                </button>
              ))}
            </div>

            {analyticsRange === "custom" && (
              <div className="flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-2.5 py-1.5 text-xs">
                <input
                  type="date"
                  aria-label={tr("Start date")}
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
                />
                <span>→</span>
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
              onClick={handleRefreshAll}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58] transition-colors shadow-xs"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#736B5E] ${
                  loading || analyticsLoading ? "animate-spin" : ""
                }`}
              />
              <span>{tr("Refresh")}</span>
            </button>

            <button
              type="button"
              onClick={() => openKinKeepAiAssistant({ range: analyticsRange })}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#241B12] dark:bg-[#C18B58] hover:bg-[#C18B58] dark:hover:bg-[#AA7345] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors shadow-xs"
            >
              <Bot className="w-3.5 h-3.5 text-[#E4BD88] dark:text-white" />
              <span>{tr("Ask AI")}</span>
            </button>
          </div>
        </div>

        {analyticsError && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
            {analyticsError}
          </div>
        )}

        {/* 4. INTERACTIVE CHARTS ROW: SVG MEMBERSHIP TREND + GENEALOGY HEALTH */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive SVG Membership Growth Curve */}
          <div className="lg:col-span-7 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#C18B58]" />
                  <span>{tr("Membership & Joining Trend")}</span>
                </h3>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                  {tr("Hover or click any point to inspect monthly growth")}
                </p>
              </div>

              <div className="inline-flex items-center rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setGrowthMetric("total_members")}
                  className={`cursor-pointer px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    growthMetric === "total_members"
                      ? "bg-white dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88] shadow-xs"
                      : "text-[#736B5E] dark:text-[#A1A1AA]"
                  }`}
                >
                  {tr("Cumulative")}
                </button>
                <button
                  type="button"
                  onClick={() => setGrowthMetric("joined")}
                  className={`cursor-pointer px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    growthMetric === "joined"
                      ? "bg-white dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88] shadow-xs"
                      : "text-[#736B5E] dark:text-[#A1A1AA]"
                  }`}
                >
                  {tr("Monthly Joins")}
                </button>
              </div>
            </div>

            {memberGrowth.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-8 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No member timeline data available for this range yet.")}
              </div>
            ) : (
              <div>
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-44 overflow-visible">
                  <defs>
                    <linearGradient id="kkWsMemberFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#C18B58" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#C18B58" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75, 1].map((tStep) => {
                    const yPos = chartH - padBottom - tStep * (chartH - padTop - padBottom);
                    return (
                      <line
                        key={tStep}
                        x1={padX}
                        x2={chartW - padX}
                        y1={yPos}
                        y2={yPos}
                        stroke="currentColor"
                        className="text-[#EFEAE0] dark:text-[#242429]"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {growthAreaPath && <path d={growthAreaPath} fill="url(#kkWsMemberFill)" />}
                  {growthLinePath && (
                    <path
                      d={growthLinePath}
                      fill="none"
                      stroke="#C18B58"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {growthPts.map((pt, idx) => {
                    const isActive = idx === activeGrowthIdx;
                    return (
                      <g
                        key={pt.raw.month_key}
                        onMouseEnter={() => setHoverGrowthIdx(idx)}
                        onClick={() => setHoverGrowthIdx(idx)}
                        className="cursor-pointer"
                      >
                        <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 5.5 : 3.5}
                          fill="#FFFFFF"
                          stroke="#C18B58"
                          strokeWidth={isActive ? 3 : 2}
                        />
                        <text
                          x={pt.x}
                          y={chartH - 6}
                          textAnchor="middle"
                          className={`text-[10px] ${
                            isActive
                              ? "fill-[#C18B58] font-bold"
                              : "fill-[#736B5E] dark:fill-[#A1A1AA]"
                          }`}
                        >
                          {pt.raw.month}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {growthPts[activeGrowthIdx] && (
                    <div className="inline-flex items-center gap-2 rounded-lg bg-[#181716] dark:bg-[#242429] text-white px-3 py-1 text-[11px] font-medium">
                      <span>{growthPts[activeGrowthIdx].raw.month}:</span>
                      <strong>
                        {growthPts[activeGrowthIdx].raw.total_members} {tr("total members")}
                      </strong>
                      <span className="text-[#E4BD88]">
                        (+{growthPts[activeGrowthIdx].raw.joined} {tr("joined")})
                      </span>
                    </div>
                  )}

                  {roleBreakdown.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {roleBreakdown.slice(0, 4).map((rb) => (
                        <span
                          key={rb.role_code}
                          className="rounded-full bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] px-2.5 py-0.5 text-[10px] text-[#5A5A5A] dark:text-[#D4D4DC]"
                        >
                          {tr(rb.role_name)}: <strong>{rb.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Genealogy & Documentation Health Panel */}
          <div className="lg:col-span-5 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs flex flex-col justify-between space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-[#C18B58]" />
                  <span>{tr("Tree & Documentation Health")}</span>
                </h3>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                  {totalPersons} {tr("recorded persons across")} {am.documented_generations ?? 0}{" "}
                  {tr("generations")}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  openKinKeepAiAssistant({
                    range: analyticsRange,
                    prompt: "What areas of our family documentation need more attention?",
                  })
                }
                className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] hover:border-[#C18B58] px-2.5 py-1 text-[11px] font-semibold text-[#9C6635] dark:text-[#E4BD88] transition-colors shrink-0"
              >
                <Sparkles className="w-3 h-3" />
                <span>{tr("Ask AI")}</span>
              </button>
            </div>

            {/* Completeness Ring + Attribute Progress */}
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative w-24 h-24 shrink-0">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke="currentColor"
                    className="text-[#F2ECE1] dark:text-[#242429]"
                    strokeWidth="10"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke="#C18B58"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${(completenessPct / 100) * (2 * Math.PI * 40)} ${
                      2 * Math.PI * 40
                    }`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {completenessPct}%
                  </span>
                  <span className="text-[9px] uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Profile Fill")}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2 text-[11px]">
                {docMetrics.map((dm) => {
                  const pct =
                    totalPersons > 0
                      ? Math.min(100, Math.round((dm.count / totalPersons) * 100))
                      : 0;
                  return (
                    <div key={dm.label} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[#5A5A5A] dark:text-[#D4D4DC]">{dm.label}</span>
                        <span className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {dm.count}/{totalPersons}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: dm.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Interactive Generation Bars */}
            {genDist.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#F2ECE1] dark:border-[#242429]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#5A5A5A] dark:text-[#D4D4DC]">
                    {tr("Documented Persons per Generation")}
                  </span>
                  <Link href={`/${slug}/tree`} className="text-[#C18B58] font-semibold hover:underline">
                    {tr("Open Tree")} →
                  </Link>
                </div>
                <div className="space-y-1.5">
                  {(() => {
                    const maxGen = Math.max(1, ...genDist.map((g) => Number(g.count || 0)));
                    return genDist.slice(0, 5).map((g) => {
                      const pct = Math.max(8, Math.round((Number(g.count || 0) / maxGen) * 100));
                      return (
                        <Link
                          key={g.generation}
                          href={`/${slug}/tree`}
                          className="group flex items-center gap-2 text-[11px]"
                        >
                          <span className="w-12 text-[#736B5E] dark:text-[#A1A1AA] font-mono">
                            Gen {g.generation}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden">
                            <div
                              className="h-full bg-[#C18B58]/85 group-hover:bg-[#C18B58] rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-7 text-right font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {g.count}
                          </span>
                        </Link>
                      );
                    });
                  })()}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#F2ECE1] dark:border-[#242429] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-[#4A7C59] dark:text-[#7BE0A3] font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {am.confirmed_parent_child_edges ?? 0} {tr("parent links")} ·{" "}
                {am.confirmed_partner_edges ?? 0} {tr("unions")}
              </span>
              {awaitingReviews > 0 ? (
                <Link
                  href={`/${slug}/tree/proposals`}
                  className="font-semibold text-[#D99B26] hover:underline"
                >
                  {awaitingReviews} {tr("awaiting review")} →
                </Link>
              ) : (
                <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("0 pending reviews")}</span>
              )}
            </div>
          </div>
        </div>

        {/* 5. MEDIA STORAGE, EVENTS/CONTRIBUTORS & FILTERABLE ACTIVITY FEED */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive Media & Storage Vault */}
          <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#C18B58]" />
                <span>{tr("Heritage & Media Vault")}</span>
              </h3>
              <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[11px] font-semibold text-[#9C6635] dark:text-[#E4BD88]">
                {storagePct}% {tr("used")}
              </span>
            </div>

            {/* Segmented Storage Bar */}
            <div className="h-2.5 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden flex">
              <div
                style={{ width: `${(imgMb / mediaTotalMb) * 100}%` }}
                className="bg-[#C18B58] h-full"
                title={`Images: ${imgMb} MB`}
              />
              <div
                style={{ width: `${(vidMb / mediaTotalMb) * 100}%` }}
                className="bg-[#4A7C59] h-full"
                title={`Videos: ${vidMb} MB`}
              />
              <div
                style={{ width: `${(audMb / mediaTotalMb) * 100}%` }}
                className="bg-[#736B5E] h-full"
                title={`Audio: ${audMb} MB`}
              />
              <div
                style={{ width: `${(docMb / mediaTotalMb) * 100}%` }}
                className="bg-[#D99B26] h-full"
                title={`Documents: ${docMb} MB`}
              />
            </div>

            <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
              {usedMb} MB / {limitMb} MB · {am.published_stories ?? 0} {tr("stories")} (
              {am.stories_with_audio ?? 0} {tr("audio")}) · {am.milestones_count ?? 0}{" "}
              {tr("milestones")}
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { mt: "IMAGE", label: tr("Photos"), dot: "#C18B58" },
                { mt: "VIDEO", label: tr("Videos"), dot: "#4A7C59" },
                { mt: "AUDIO", label: tr("Audio"), dot: "#736B5E" },
                { mt: "DOCUMENT", label: tr("Documents"), dot: "#D99B26" },
              ].map((item) => {
                const active = selectedMediaType === item.mt;
                return (
                  <button
                    key={item.mt}
                    type="button"
                    onClick={() => setSelectedMediaType(active ? null : item.mt)}
                    className={`cursor-pointer text-left rounded-xl p-2.5 border transition-colors ${
                      active
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                        : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] hover:border-[#C18B58]/60"
                    }`}
                  >
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA] flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.dot }}
                      />
                      <span>{item.label}</span>
                    </p>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">
                      {mediaByType[item.mt]?.count ?? 0} ({mediaByType[item.mt]?.size_mb ?? 0} MB)
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1 text-[11px]">
              <Link href={`/${slug}/albums`} className="font-semibold text-[#C18B58] hover:underline inline-flex items-center gap-1">
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{tr("View Albums")} ({am.albums_count ?? 0})</span>
              </Link>
              {canWrite && (
                <Link href={`/${slug}/memories/upload`} className="font-semibold text-[#C18B58] hover:underline">
                  {tr("Upload Memory")} +
                </Link>
              )}
            </div>
          </div>

          {/* Events RSVP Breakdown & Top Contributors */}
          <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#C18B58]" />
                <span>{tr("Events & Contributions")}</span>
              </h3>
              <Link href={`/${slug}/events`} className="text-[11px] font-semibold text-[#C18B58] hover:underline">
                {tr("Events")} →
              </Link>
            </div>

            {rsvpTotal > 0 && (
              <div className="h-2 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden flex">
                <div style={{ width: `${(rsvpAttending / rsvpTotal) * 100}%` }} className="bg-[#4A7C59] h-full" />
                <div style={{ width: `${(rsvpPending / rsvpTotal) * 100}%` }} className="bg-[#D99B26] h-full" />
                <div style={{ width: `${(rsvpDeclined / rsvpTotal) * 100}%` }} className="bg-[#C45B4D] h-full" />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2 border border-[#EAE3D6] dark:border-[#242429]">
                <p className="text-[10px] text-[#7A7A7A]">{tr("Attending")}</p>
                <p className="font-serif text-lg font-bold text-[#4A7C59]">{rsvpAttending}</p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2 border border-[#EAE3D6] dark:border-[#242429]">
                <p className="text-[10px] text-[#7A7A7A]">{tr("Pending")}</p>
                <p className="font-serif text-lg font-bold text-[#D99B26]">{rsvpPending}</p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2 border border-[#EAE3D6] dark:border-[#242429]">
                <p className="text-[10px] text-[#7A7A7A]">{tr("Declined")}</p>
                <p className="font-serif text-lg font-bold text-[#C45B4D]">{rsvpDeclined}</p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#F2ECE1] dark:border-[#242429]">
              <p className="text-[11px] font-semibold text-[#5A5A5A] dark:text-[#D4D4DC]">
                {tr("Active Member Contributions (Period)")}
              </p>
              {contributors.filter((c) => c.total > 0).length === 0 ? (
                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("No new contributions recorded in this date range.")}
                </p>
              ) : (
                (() => {
                  const activeContribs = contributors.filter((c) => c.total > 0).slice(0, 4);
                  const maxContrib = Math.max(1, ...activeContribs.map((c) => Number(c.total || 0)));
                  return activeContribs.map((c) => {
                    const pct = Math.max(10, Math.round((Number(c.total || 0) / maxContrib) * 100));
                    return (
                      <div key={c.member_id} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {c.display_name}
                          </span>
                          <span className="text-[11px] font-mono text-[#C18B58] shrink-0">
                            {c.total} {tr("items")}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden">
                          <div className="h-full bg-[#C18B58] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>
          </div>

          {/* Filterable Recent Workspace Activity Feed */}
          <div className="lg:col-span-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#C18B58]" />
                <span>{tr("Recent Activity")}</span>
              </h3>
            </div>

            <div className="flex flex-wrap gap-1">
              {ACTIVITY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActivityFilter(f.id)}
                  className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    activityFilter === f.id
                      ? "bg-[#C18B58] text-white"
                      : "bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                  }`}
                >
                  {tr(f.label)}
                </button>
              ))}
            </div>

            {filteredActivities.length === 0 ? (
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] py-4">
                {tr("No workspace activity in this category yet.")}
              </p>
            ) : (
              <div className="space-y-2.5 text-xs max-h-56 overflow-y-auto pr-1">
                {filteredActivities.slice(0, 7).map((act, idx) => (
                  <Link
                    key={idx}
                    href={activityHref(act.type)}
                    className="flex items-start justify-between gap-2 pb-2 border-b border-[#F6F1E9] dark:border-[#242429] last:border-b-0 hover:bg-[#FAF8F5]/70 dark:hover:bg-[#1A1A1F]/60 rounded-lg px-1.5 py-1 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                        {act.title}
                      </p>
                      <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{act.subtitle}</p>
                    </div>
                    <span className="text-[10px] text-[#A89F91] whitespace-nowrap">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 6. RECENT STORIES, UPCOMING EVENTS & RECENT MEMORIES SHOWCASE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Recent Stories Card */}
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-[#F6F1E9] dark:border-[#242429]">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#C18B58]" />
                  <span>{tr("Recent Stories & Oral Histories")}</span>
                </h3>
                <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-0.5">
                  {tr("Biographies and family histories preserved in this workspace.")}
                </p>
              </div>
              <Link
                href={`/${slug}/stories`}
                className="text-xs font-semibold text-[#C18B58] hover:underline flex items-center shrink-0"
              >
                {tr("View all stories")} <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </div>

            {loading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="w-5 h-5 animate-spin text-[#C18B58]" />
              </div>
            ) : recentStories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No stories recorded yet.")}{" "}
                {canWrite && (
                  <Link href={`/${slug}/stories/new`} className="font-semibold text-[#C18B58] hover:underline">
                    {tr("Write the first family story")} &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {recentStories.map((st) => (
                  <Link
                    key={st.id}
                    href={`/${slug}/stories/${st.id}`}
                    className="block p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] transition"
                  >
                    <h4 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {st.title}
                    </h4>
                    {st.summary && (
                      <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 line-clamp-2 font-light">
                        {st.summary}
                      </p>
                    )}
                    <div className="flex items-center space-x-4 mt-2 text-[11px] text-[#7A7A7A] dark:text-[#9F9587]">
                      {st.author_name && <span>{st.author_name}</span>}
                      {st.created_at && <span>{new Date(st.created_at).toLocaleDateString()}</span>}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Events */}
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Upcoming Milestones & Celebrations")}
              </h3>
              {canWrite && (
                <Link
                  href={`/${slug}/events/new`}
                  className="text-xs font-semibold text-[#C18B58] hover:underline shrink-0"
                >
                  {tr("Create Event +")}
                </Link>
              )}
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No upcoming events scheduled.")}{" "}
                {canWrite && (
                  <Link href={`/${slug}/events/new`} className="font-semibold text-[#C18B58] hover:underline">
                    {tr("Schedule an event")} &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {upcomingEvents.map((ev) => {
                  const dt = new Date(ev.start_datetime);
                  const month = dt.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
                  const day = String(dt.getDate()).padStart(2, "0");
                  return (
                    <Link
                      key={ev.id}
                      href={`/${slug}/events/${ev.slug || ev.id}`}
                      className="p-3.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58] dark:bg-[#1A1A1F] flex items-start space-x-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] flex flex-col items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold uppercase">{month}</span>
                        <span className="text-sm font-serif font-bold leading-none">{day}</span>
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                          {ev.title}
                        </h5>
                        {ev.location_name && (
                          <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] mt-0.5 flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-[#C18B58] shrink-0" />
                            <span className="truncate">{ev.location_name}</span>
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Recent Vault Uploads */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] uppercase tracking-wider">
                {tr("Recent Memories")}
              </h3>
              <Link href={`/${slug}/memories`} className="text-[11px] font-semibold text-[#C18B58] hover:underline">
                {tr("View Vault")}
              </Link>
            </div>
            {recentMemories.length === 0 ? (
              <p className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("No memories uploaded yet.")}</p>
            ) : (
              <div className="space-y-3 text-xs">
                {recentMemories.map((m) => (
                  <Link
                    key={m.id}
                    href={`/${slug}/memories/${m.id}`}
                    className="flex items-start space-x-3 pb-3 border-b border-[#F6F1E9] dark:border-[#242429] last:border-b-0 last:pb-0 hover:opacity-80"
                  >
                    <div className="w-2 h-2 rounded-full bg-[#C18B58] mt-1.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{m.title}</p>
                      <span className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">
                        {m.uploader_name || tr("Family Member")} &bull;{" "}
                        {new Date(m.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 7. FULL INLINE FAMILY WORKSPACE AI ANALYTICS ASSISTANT */}
      <AnalyticsAiAssistant
        endpoint={`/api/v1/families/by-slug/${slug}/analytics/ai-insights`}
        title="Family Heritage AI Assistant"
        subtitle="Ask natural-language questions about your family's members, genealogy progress, stories, and activity."
        range={analyticsRange}
        dateFrom={customFrom}
        dateTo={customTo}
        aiConfigured={analyticsData?.ai_configured}
        activeProvider={analyticsData?.active_ai_provider}
        suggestedQuestions={[
          "How many members are currently in our family workspace?",
          "What progress have we made in documenting our family history?",
          "How many relationships are confirmed or awaiting review?",
          "What areas of our family documentation need more attention?",
          "Compare our current activity with the previous period.",
        ]}
      />
    </div>
  );
}
