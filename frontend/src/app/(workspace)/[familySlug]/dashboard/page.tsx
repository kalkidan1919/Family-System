"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Users,
  GitFork,
  BookOpen,
  Image as ImageIcon,
  Calendar,
  Sparkles,
  ArrowRight,
  Plus,
  Mic,
  QrCode,
  Loader2,
  MapPin,
  BarChart3,
  HeartHandshake,
  HardDrive,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { AnalyticsAiAssistant } from "@/components/analytics/AnalyticsAiAssistant";

const WORKSPACE_RANGE_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "1y", label: "12M" },
  { id: "all", label: "All Time" },
  { id: "custom", label: "Custom" },
] as const;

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

  const fallbackFamilyName = slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function fetchDashboard() {
      setLoading(true);
      const [sumRes, storiesRes, eventsRes, memoriesRes] = await Promise.all([
        apiRequest<DashboardSummary>(`/api/v1/families/by-slug/${slug}/dashboard-summary`),
        apiRequest(`/api/v1/families/by-slug/${slug}/stories/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/`),
      ]);

      if (!active) return;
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
    }
    fetchDashboard();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    if (analyticsRange === "custom" && (!customFrom || !customTo)) return;
    let active = true;
    async function fetchWorkspaceAnalytics() {
      setAnalyticsLoading(true);
      setAnalyticsError(null);
      const q = new URLSearchParams({ range: analyticsRange });
      if (analyticsRange === "custom") {
        q.set("date_from", customFrom);
        q.set("date_to", customTo);
      }
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/analytics?${q.toString()}`);
      if (!active) return;
      setAnalyticsLoading(false);
      if (res.success && res.data) {
        setAnalyticsData(res.data);
      } else {
        setAnalyticsError(tr(res.error?.message || "Unable to load family workspace analytics."));
      }
    }
    void fetchWorkspaceAnalytics();
    return () => {
      active = false;
    };
  }, [slug, analyticsRange, customFrom, customTo]);

  const familyName = summary?.family_name || access.familyName || fallbackFamilyName;
  const originCity = summary?.origin_city || "";
  const originCountry = summary?.origin_country || "";
  const locationBanner = [originCity, originCountry].filter(Boolean).join(", ");
  const heroBgUrl =
    resolveMediaUrl(summary?.cover_image_url || access.coverImageUrl) ||
    "/assets/images/hero-family.jpeg";
  const workspaceThumbUrl = resolveMediaUrl(summary?.cover_image_url || access.coverImageUrl);

  return (
    <div className="space-y-8 pb-12">
      {/* 1. WELCOME HERO BANNER */}
      <div className="relative rounded-2xl overflow-hidden bg-[#2B2B2B] text-white p-8 sm:p-10 shadow-sm border border-[#EAE3D6] dark:border-[#2D2D34]">
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25 z-0" />
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40 mix-blend-overlay z-0"
          style={{ backgroundImage: `url('${heroBgUrl}')` }}
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-6">
          {workspaceThumbUrl && (
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-white/30 shadow-lg shrink-0 bg-black/30">
              <img
                src={workspaceThumbUrl}
                alt={familyName}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="max-w-2xl space-y-4">
            {locationBanner && (
              <div className="inline-flex items-center space-x-2 text-[10px] uppercase tracking-widest px-2.5 py-1 rounded bg-white/10 text-[#EAE3D6] font-semibold border border-white/20">
                <Sparkles className="w-3.5 h-3.5 text-[#C18B58]" />
                <span>
                  {tr("ROOTED IN")} {locationBanner.toUpperCase()}
                </span>
              </div>
            )}

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-normal leading-tight text-white">
              {familyName} {tr("Archive")}
            </h1>

            <p className="text-sm text-[#EAE3D6] font-light leading-relaxed">
              {tr("One shared home for stories, photographs, family events, and the living branches of your family tree.")}
            </p>

            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href={`/${slug}/tree`}
                className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
              >
                <GitFork className="w-3.5 h-3.5" />
                <span>{t("nav.familyTree", "Family Tree")}</span>
              </Link>
              {!access.loading && access.canManageMembers && (
                <Link
                  href={`/${slug}/members/invite`}
                  className="inline-flex items-center px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors space-x-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{t("members.invite", "Invite Relative")}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. FOUR LIVE METRIC TILES */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="bg-white dark:bg-[#1D1814] p-5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
          <div className="w-9 h-9 rounded-lg bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mb-3">
            <GitFork className="w-5 h-5" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {t("dash.generations", "Generations")}
          </span>
          <p className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
            {loading ? "..." : `${summary?.generations_count ?? 0}`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1D1814] p-5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
          <div className="w-9 h-9 rounded-lg bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mb-3">
            <Users className="w-5 h-5" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {t("members.title", "Family Members")}
          </span>
          <p className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
            {loading ? "..." : `${summary?.member_count ?? 0}`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1D1814] p-5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
          <div className="w-9 h-9 rounded-lg bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mb-3">
            <Calendar className="w-5 h-5" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {t("dash.upcomingEvents", "Family Events")}
          </span>
          <p className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
            {loading ? "..." : `${summary?.events_count ?? 0}`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1D1814] p-5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
          <div className="w-9 h-9 rounded-lg bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mb-3">
            <ImageIcon className="w-5 h-5" />
          </div>
          <span className="text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {t("dash.memoriesStored", "Memory Vault")}
          </span>
          <p className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
            {loading ? "..." : `${summary?.memories_count ?? 0}`}
          </p>
        </div>
      </div>

      {/* 3. TWO-COLUMN MAIN WORKSPACE DASHBOARD */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Recent Stories Card */}
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#F6F1E9] dark:border-[#2D2D34]">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Recent Stories & Oral Histories")}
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
              <div className="rounded-lg border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No stories recorded yet.")}{" "}
                {(!access.loading &&
                  (access.isOwner ||
                    access.isSteward ||
                    ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
                      access.roleCode
                    ))) && (
                  <Link href={`/${slug}/stories/new`} className="font-semibold text-[#C18B58] hover:underline">
                    {tr("Write the first family story")} &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {recentStories.map((st) => (
                  <Link
                    key={st.id}
                    href={`/${slug}/stories/${st.id}`}
                    className="block p-4 rounded-lg bg-[#F6F1E9]/50 dark:bg-[#1C1C22] border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58] transition"
                  >
                    <h4 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA]">{st.title}</h4>
                    {st.summary && (
                      <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 line-clamp-2 font-light">{st.summary}</p>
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

          {/* Real Upcoming Events */}
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F6F1E9] dark:border-[#2D2D34]">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Upcoming Milestones & Celebrations")}
              </h3>
              {(!access.loading &&
                (access.isOwner ||
                  access.isSteward ||
                  ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
                    access.roleCode
                  ))) && (
                <Link
                  href={`/${slug}/events/new`}
                  className="text-xs font-semibold text-[#C18B58] hover:underline shrink-0"
                >
                  {tr("Create Event +")}
                </Link>
              )}
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#EAE3D6] dark:border-[#2D2D34] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("No upcoming events scheduled.")}{" "}
                {(!access.loading &&
                  (access.isOwner ||
                    access.isSteward ||
                    ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
                      access.roleCode
                    ))) && (
                  <Link href={`/${slug}/events/new`} className="font-semibold text-[#C18B58] hover:underline">
                    {tr("Schedule an event")} &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {upcomingEvents.map((ev) => {
                  const dt = new Date(ev.start_datetime);
                  const month = dt.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
                  const day = String(dt.getDate()).padStart(2, "0");
                  return (
                    <Link
                      key={ev.id}
                      href={`/${slug}/events/${ev.slug || ev.id}`}
                      className="p-3.5 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58] dark:bg-[#1C1C22]/50 flex items-start space-x-3 transition"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#F6F1E9] dark:bg-[#241E17] text-[#C18B58] flex flex-col items-center justify-center shrink-0">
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
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] p-6 shadow-xs">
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
                    className="flex items-start space-x-3 pb-3 border-b border-[#F6F1E9] dark:border-[#2D2D34] last:border-b-0 last:pb-0 hover:opacity-80"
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

      {/* 4. FAMILY WORKSPACE ANALYTICS & TREE PROGRESS */}
      {(() => {
        const am = analyticsData?.metrics || {};
        const genDist: any[] = Array.isArray(analyticsData?.generation_distribution)
          ? analyticsData.generation_distribution
          : [];
        const memberGrowth: any[] = Array.isArray(analyticsData?.member_growth)
          ? analyticsData.member_growth
          : [];
        const contributors: any[] = Array.isArray(analyticsData?.contributors)
          ? analyticsData.contributors
          : [];
        const recentActivities: any[] = Array.isArray(analyticsData?.recent_activities)
          ? analyticsData.recent_activities
          : [];
        const mediaByType = analyticsData?.media_by_type || {};
        const usedMb = Math.round(((am.storage_used_bytes || 0) / (1024 * 1024)) * 10) / 10;
        const limitMb = Math.max(1, Math.round((am.storage_limit_bytes || 5 * 1024 * 1024 * 1024) / (1024 * 1024)));
        const storagePct = Math.min(100, Math.round((usedMb / limitMb) * 100));

        return (
          <div className="space-y-6 pt-2">
            {/* Section Header + Date Filters */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#EAE3D6] dark:border-[#2D2D34] pb-4">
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
                <div className="inline-flex flex-wrap items-center rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-1">
                  {WORKSPACE_RANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAnalyticsRange(opt.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                        analyticsRange === opt.id
                          ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88]"
                          : "text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                      }`}
                    >
                      {tr(opt.label)}
                    </button>
                  ))}
                </div>
                {analyticsRange === "custom" && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] px-2.5 py-1 text-xs">
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
                    />
                    <span>→</span>
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {analyticsError && (
              <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                {analyticsError}
              </div>
            )}

            {/* Analytics Grid Row 1: Membership & Tree Documentation Progress */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Member Growth & Status */}
              <div className="lg:col-span-5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#C18B58]" />
                    <span>{tr("Membership & Joining Trend")}</span>
                  </h3>
                  {analyticsLoading && <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />}
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Active")}</p>
                    <p className="font-serif text-xl font-bold text-[#4A7C59]">{am.active_members ?? 0}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Inactive")}</p>
                    <p className="font-serif text-xl font-bold text-[#736B5E]">{am.inactive_members ?? 0}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("New (Period)")}</p>
                    <p className="font-serif text-xl font-bold text-[#C18B58]">+{am.new_members_period ?? 0}</p>
                  </div>
                </div>

                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Pending Invitations")}: <strong>{am.pending_invitations ?? 0}</strong> ·{" "}
                  {tr("Join Requests")}: <strong>{am.pending_join_requests ?? 0}</strong>
                </p>

                {memberGrowth.length > 0 && (
                  <div className="pt-2">
                    <div className="flex items-end gap-2 h-24">
                      {(() => {
                        const maxM = Math.max(1, ...memberGrowth.map((m) => Number(m.total_members || 0)));
                        return memberGrowth.map((m) => (
                          <div key={m.month_key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                            <div
                              title={`${m.month}: ${m.total_members} members (+${m.joined})`}
                              className="w-full rounded-t bg-[#C18B58]/85 hover:bg-[#C18B58] transition-all"
                              style={{ height: `${Math.max(12, Math.round((Number(m.total_members || 0) / maxM) * 100))}%` }}
                            />
                            <span className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{m.month}</span>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                )}
              </div>

              {/* Genealogy Documentation Progress (Confirmed vs Pending/Unverified) */}
              <div className="lg:col-span-7 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                    <HeartHandshake className="w-4 h-4 text-[#C18B58]" />
                    <span>{tr("Family Tree & Genealogy Progress")}</span>
                  </h3>
                  <Link href={`/${slug}/tree`} className="text-xs font-semibold text-[#C18B58] hover:underline">
                    {tr("Open Tree")} →
                  </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Recorded Persons")}</p>
                    <p className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{am.total_persons ?? 0}</p>
                    <p className="text-[10px] text-[#736B5E]">{am.living_persons ?? 0} {tr("living")} · {am.deceased_persons ?? 0} {tr("ancestors")}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Confirmed Links")}</p>
                    <p className="font-serif text-xl font-bold text-[#4A7C59]">{am.confirmed_parent_child_edges ?? 0}</p>
                    <p className="text-[10px] text-[#736B5E]">{am.confirmed_partner_edges ?? 0} {tr("partner unions")}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Awaiting Review")}</p>
                    <p className="font-serif text-xl font-bold text-[#D99B26]">
                      {(am.pending_tree_proposals ?? 0) + (am.unverified_relationship_claims ?? 0)}
                    </p>
                    <p className="text-[10px] text-[#736B5E]">
                      {am.pending_tree_proposals ?? 0} {tr("proposals")} · {am.unverified_relationship_claims ?? 0} {tr("claims")}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Generations")}</p>
                    <p className="font-serif text-xl font-bold text-[#C18B58]">{am.documented_generations ?? 0}</p>
                    <p className="text-[10px] text-[#736B5E]">{am.persons_with_amharic_name ?? 0} {tr("Amharic names")}</p>
                  </div>
                </div>

                {genDist.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-semibold text-[#5A5A5A] dark:text-[#D4D4DC]">
                      {tr("Documented Persons per Generation")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {genDist.map((g) => (
                        <span
                          key={g.generation}
                          className="rounded-full border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1 text-[11px] text-[#2B2B2B] dark:text-[#E4E4E7]"
                        >
                          Gen {g.generation}: <strong>{g.count}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1.5 pt-1 border-t border-[#F2ECE1] dark:border-[#242429]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#4A7C59] shrink-0" />
                  <span>
                    {tr("Unrecorded parents or generations reflect incomplete oral history, not errors. Pending claims remain separate until approved.")}
                  </span>
                </p>
              </div>
            </div>

            {/* Analytics Grid Row 2: Media/Storage, Events/RSVPs & Recent Activity/Contributors */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Media & Storage */}
              <div className="lg:col-span-4 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#C18B58]" />
                    <span>{tr("Heritage & Media Vault")}</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-[#C18B58]">{storagePct}% {tr("used")}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F2ECE1] dark:bg-[#242429] overflow-hidden">
                  <div className="h-full bg-[#C18B58]" style={{ width: `${storagePct}%` }} />
                </div>
                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {usedMb} MB / {limitMb} MB · {am.published_stories ?? 0} {tr("stories")} ({am.stories_with_audio ?? 0} {tr("audio")}) · {am.milestones_count ?? 0} {tr("milestones")}
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {["IMAGE", "VIDEO", "AUDIO", "DOCUMENT"].map((mt) => (
                    <div key={mt} className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                      <p className="text-[10px] text-[#7A7A7A]">{mt}</p>
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {mediaByType[mt]?.count ?? 0} ({mediaByType[mt]?.size_mb ?? 0} MB)
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Event Participation & Top Contributors */}
              <div className="lg:col-span-4 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 space-y-4">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#C18B58]" />
                  <span>{tr("Events & Contributions")}</span>
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A]">{tr("RSVP Attending")}</p>
                    <p className="font-serif text-lg font-bold text-[#4A7C59]">{am.rsvp_attending ?? 0}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 border border-[#EAE3D6] dark:border-[#242429]">
                    <p className="text-[10px] text-[#7A7A7A]">{tr("Pending / Tentative")}</p>
                    <p className="font-serif text-lg font-bold text-[#D99B26]">
                      {(am.rsvp_pending ?? 0) + (am.rsvp_tentative ?? 0)}
                    </p>
                  </div>
                </div>
                <div className="space-y-2 pt-1 border-t border-[#F2ECE1] dark:border-[#242429]">
                  <p className="text-[11px] font-semibold text-[#5A5A5A] dark:text-[#D4D4DC]">
                    {tr("Active Member Contributions (Period)")}
                  </p>
                  {contributors.filter((c) => c.total > 0).length === 0 ? (
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("No new contributions recorded in this date range.")}
                    </p>
                  ) : (
                    contributors
                      .filter((c) => c.total > 0)
                      .slice(0, 4)
                      .map((c) => (
                        <div key={c.member_id} className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {c.display_name}
                          </span>
                          <span className="text-[11px] font-mono text-[#C18B58] shrink-0">
                            {c.total} {tr("items")}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              </div>

              {/* Recent Workspace Activity Feed */}
              <div className="lg:col-span-4 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 space-y-3">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#C18B58]" />
                  <span>{tr("Recent Workspace Activity")}</span>
                </h3>
                {recentActivities.length === 0 ? (
                  <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No workspace activity yet.")}</p>
                ) : (
                  <div className="space-y-2.5 text-xs max-h-56 overflow-y-auto pr-1">
                    {recentActivities.slice(0, 6).map((act, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-2 pb-2 border-b border-[#F6F1E9] dark:border-[#242429] last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{act.title}</p>
                          <p className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">{act.subtitle}</p>
                        </div>
                        <span className="text-[10px] text-[#A89F91] whitespace-nowrap">
                          {new Date(act.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 5. FAMILY WORKSPACE AI ANALYTICS ASSISTANT */}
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
      })()}
    </div>
  );
}
