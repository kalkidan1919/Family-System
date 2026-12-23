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
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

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

        {/* Right Column: Quick Actions & Recent Vault Uploads */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] p-6 shadow-xs space-y-3">
            <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mb-2 uppercase tracking-wider">
              {tr("Quick Actions")}
            </h3>
            <Link
              href={`/${slug}/tree`}
              className="w-full py-2.5 px-3 rounded-lg border border-[#D5C9B8] dark:border-[#2D2D34] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <span className="flex items-center">
                <Plus className="w-3.5 h-3.5 mr-2 text-[#C18B58]" />
                {tr("Add Person to Tree")}
              </span>
              <span className="text-xs">&rarr;</span>
            </Link>
            {(access.loading ||
              access.isOwner ||
              access.isSteward ||
              ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
                access.roleCode
              )) && (
              <>
                <Link
                  href={`/${slug}/stories/new`}
                  className="w-full py-2.5 px-3 rounded-lg border border-[#D5C9B8] dark:border-[#2D2D34] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
                >
                  <span className="flex items-center">
                    <BookOpen className="w-3.5 h-3.5 mr-2 text-[#C18B58]" />
                    {tr("Write or Record Story")}
                  </span>
                  <span className="text-xs">&rarr;</span>
                </Link>
                <Link
                  href={`/${slug}/memories/upload`}
                  className="w-full py-2.5 px-3 rounded-lg border border-[#D5C9B8] dark:border-[#2D2D34] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
                >
                  <span className="flex items-center">
                    <Mic className="w-3.5 h-3.5 mr-2 text-[#C18B58]" />
                    {tr("Upload Memory")}
                  </span>
                  <span className="text-xs">&rarr;</span>
                </Link>
                <Link
                  href={`/${slug}/events/new`}
                  className="w-full py-2.5 px-3 rounded-lg border border-[#D5C9B8] dark:border-[#2D2D34] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
                >
                  <span className="flex items-center">
                    <QrCode className="w-3.5 h-3.5 mr-2 text-[#C18B58]" />
                    {tr("Create Event & QR")}
                  </span>
                  <span className="text-xs">&rarr;</span>
                </Link>
              </>
            )}
          </div>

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
    </div>
  );
}
