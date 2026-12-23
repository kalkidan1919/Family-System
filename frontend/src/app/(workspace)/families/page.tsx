"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, UserPlus, Shield, MapPin, ChevronDown, Bell, Users, Clock, Sparkles } from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface FamilySpace {
  id: string;
  name: string;
  slug: string;
  role: string;
  origin: string;
  memberCount: number;
  recentActivity: string;
  coverImage?: string;
  privacy: string;
}

interface CurrentUser {
  id: string;
  email: string;
  full_name: string;
}

export default function FamilySelectionPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();
  const [filterSort, setFilterSort] = useState<"recently_opened" | "name_az">("recently_opened");
  const [viewState, setViewState] = useState<"active" | "empty" | "loading">("loading");
  const [familySpaces, setFamilySpaces] = useState<FamilySpace[]>([]);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const refreshUnread = () => {
      apiRequest<{ unread_count?: number }>("/api/v1/notifications/unread-count/").then((res) => {
        if (res.success && res.data) {
          setUnreadCount(Number(res.data.unread_count || 0));
        }
      });
    };
    refreshUnread();
    if (typeof window !== "undefined") {
      window.addEventListener("kinkeep-notifications-changed", refreshUnread);
      return () => window.removeEventListener("kinkeep-notifications-changed", refreshUnread);
    }
  }, []);

  useEffect(() => {
    // Hydrate cached user immediately to avoid flicker while verifying with backend
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("kinkeep_user");
        if (cached) {
          setCurrentUser(JSON.parse(cached));
        }
      } catch {
        // Ignore invalid JSON in storage
      }
    }

    async function loadWorkspaceHub() {
      const [meRes, famRes] = await Promise.all([
        apiRequest<{ user: CurrentUser }>("/api/v1/auth/me"),
        apiRequest<any[]>("/api/v1/families/"),
      ]);

      if (
        (!meRes.success &&
          (meRes.error?.code === "UNAUTHORIZED" ||
            meRes.error?.code === "AUTHENTICATION_FAILED")) ||
        (!famRes.success &&
          (famRes.error?.code === "UNAUTHORIZED" ||
            famRes.error?.code === "AUTHENTICATION_FAILED"))
      ) {
        router.push("/login");
        return;
      }

      if (meRes.success && meRes.data?.user) {
        setCurrentUser(meRes.data.user);
        if (typeof window !== "undefined") {
          localStorage.setItem("kinkeep_user", JSON.stringify(meRes.data.user));
        }
      }

      if (famRes.success && Array.isArray(famRes.data)) {
        if (famRes.data.length === 0) {
          setFamilySpaces([]);
          setViewState("empty");
          return;
        }

        const liveSpaces: FamilySpace[] = famRes.data.map((f: any) => ({
          id: f.id,
          name: f.name,
          slug: f.slug,
          role: f.my_role || "Member",
          origin: [f.origin_city, f.origin_country].filter(Boolean).join(", ") || "Ethiopia",
          memberCount: f.member_count || 1,
          recentActivity: "Active family archive",
          coverImage: resolveMediaUrl(f.cover_image_url),
          privacy: String(f.settings?.privacy || "PRIVATE").toUpperCase(),
        }));
        setFamilySpaces(liveSpaces);
        setViewState("active");
        return;
      }

      setFamilySpaces([]);
      setViewState("empty");
    }

    loadWorkspaceHub();
  }, [router]);

  const displayName = currentUser?.full_name?.trim() || "Member";
  const firstName = displayName.split(/\s+/)[0] || "Member";
  const initialLetter = displayName.charAt(0).toUpperCase() || "K";

  const displayedSpaces =
    filterSort === "name_az"
      ? [...familySpaces].sort((a, b) => a.name.localeCompare(b.name))
      : familySpaces;

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      {/* Top Navigation Bar */}
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-6 sm:px-10 flex items-center justify-between">
        {/* Brand */}
        <Link href="/" className="flex items-center">
          <span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">
            KinKeep
          </span>
        </Link>

        {/* User Navigation Pill */}
        <div className="flex items-center space-x-3 sm:space-x-4">
          <PreferenceControls compact />
          <Link
            href="/support"
            className="text-xs font-semibold text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] transition-colors"
          >
            {t("nav.support")}
          </Link>
          <Link
            href="/notifications"
            title={t("nav.notifications")}
            className="relative p-2 text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] transition-colors"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#C18B58] text-[9px] font-bold text-white flex items-center justify-center">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>

          <Link
            href="/profile"
            className="flex items-center space-x-3 py-1.5 px-3 rounded-full hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors border border-transparent hover:border-[#EAE3D6] dark:hover:border-[#2D2D34]"
          >
            <div className="w-8 h-8 rounded-full bg-[#C18B58] text-white font-serif font-bold text-sm flex items-center justify-center shadow-xs">
              {initialLetter}
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{displayName}</span>
              <span className="text-[10px] text-[#7A7A7A] dark:text-[#A1A1AA]">{t("nav.personalProfile")} ⌄</span>
            </div>
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 sm:px-10 py-12">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-8 border-b border-[#EAE3D6] dark:border-[#242429] gap-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold mb-2">
              {tr("WELCOME BACK,")} {firstName.toUpperCase()}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl text-[#2B2B2B] dark:text-[#FAFAFA] font-normal tracking-tight">
              {t("families.title")}
            </h1>
            <p className="text-sm text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-2 max-w-xl">
              {t("app.tagline")}
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <Link
              href="/families/join"
              className="inline-flex items-center px-4 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#1D1814] hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors shadow-xs"
            >
              <UserPlus className="w-4 h-4 mr-1.5 text-[#C18B58]" />
              {t("families.joinFamily", "Join a Family")}
            </Link>
            <Link
              href="/families/new"
              className="inline-flex items-center px-5 py-2.5 rounded-md text-xs font-semibold text-white bg-[#C18B58] hover:bg-[#b07d4b] transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              {t("families.createNew")}
            </Link>
          </div>
        </div>

        {/* 1. STATE: LOADING (Figma Page 34) */}
        {viewState === "loading" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-medium">
                {tr("Your Family Spaces · Loading…")}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429] space-y-4">
                  <div className="w-12 h-12 rounded-full bg-[#EAE3D6]" />
                  <div className="w-3/4 h-5 bg-[#EAE3D6] rounded" />
                  <div className="w-1/2 h-3 bg-[#EAE3D6] rounded" />
                  <div className="w-full h-8 bg-[#EAE3D6] rounded mt-4" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. STATE: EMPTY */}
        {viewState === "empty" && (
          <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-12 sm:p-16 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm text-center max-w-2xl mx-auto my-6">
            <div className="w-16 h-16 rounded-full bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mx-auto mb-6 border border-[#EAE3D6] dark:border-[#342B22]">
              <Sparkles className="w-8 h-8" />
            </div>
            <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mb-2">
              {t("families.emptyTitle", "No family spaces yet")}
            </h3>
            <p className="text-sm text-[#5A5A5A] dark:text-[#B9AA95] font-light max-w-md mx-auto mb-8 leading-relaxed">
              {t("families.emptyDesc", "A family space starts with you. Create a home for your family's stories, or join the people you love with an invitation.")}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/families/new"
                className="w-full sm:w-auto px-6 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors"
              >
                {t("families.createNew", "Create Family Space")}
              </Link>
              <Link
                href="/families/join"
                className="w-full sm:w-auto px-6 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors"
              >
                {t("families.joinFamily", "Join a Family")}
              </Link>
            </div>
          </div>
        )}

        {/* 3. STATE: ACTIVE WITH CARDS (Figma Page 32) */}
        {viewState === "active" && (
          <div>
            {/* Sub-header with spaces count and filter */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-2">
                <span className="text-sm font-serif font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Your Family Spaces")}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] text-[11px] font-medium text-[#7A7A7A] dark:text-[#A1A1AA]">
                  {displayedSpaces.length}
                </span>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setFilterSort((prev) =>
                      prev === "recently_opened" ? "name_az" : "recently_opened"
                    )
                  }
                  className="inline-flex items-center text-xs text-[#5A5A5A] dark:text-[#D4D4D8] bg-white dark:bg-[#141417] px-3 py-1.5 rounded-md border border-[#EAE3D6] dark:border-[#2D2D34] hover:text-[#2B2B2B] dark:hover:text-white"
                >
                  {filterSort === "recently_opened" ? tr("Recently opened") : tr("Name (A–Z)")}
                  <ChevronDown className="w-3.5 h-3.5 ml-1 text-[#7A7A7A] dark:text-[#A1A1AA]" />
                </button>
              </div>
            </div>

            {/* Family Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {displayedSpaces.map((fam) => (
                <div
                  key={fam.id}
                  className="bg-white dark:bg-[#141417] rounded-xl overflow-hidden border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)] transition-all flex flex-col justify-between group"
                >
                  {/* Cover image strip */}
                  <div className="relative h-28 bg-gradient-to-br from-[#F3E9DB] to-[#E6D5BE] dark:from-[#241E17] dark:to-[#181512] overflow-hidden border-b border-[#EAE3D6] dark:border-[#242429]">
                    {fam.coverImage && (
                      <img
                        src={fam.coverImage}
                        alt={fam.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="absolute top-3 right-3 flex items-center gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-white/90 dark:bg-[#141417]/90 text-[#2B2B2B] dark:text-[#FAFAFA] font-semibold border border-[#EAE3D6] dark:border-[#34343C] backdrop-blur-xs">
                        {fam.privacy === "RESTRICTED"
                          ? tr("Discoverable")
                          : fam.privacy === "STRICT_PRIVATE"
                          ? tr("Strict Private")
                          : tr("Private")}
                      </span>
                    </div>
                  </div>

                  <div className="p-6 pt-4 flex-1 flex flex-col justify-between">
                    <div>
                      {/* Top row: Initial avatar overlapping banner + role tag */}
                      <div className="flex items-start justify-between mb-3 -mt-9 relative z-10">
                        <div className="w-12 h-12 rounded-xl overflow-hidden bg-white dark:bg-[#1A1A1F] border-2 border-white dark:border-[#141417] shadow-sm text-[#C18B58] font-serif font-bold text-xl flex items-center justify-center">
                          {fam.coverImage ? (
                            <img src={fam.coverImage} alt={fam.name} className="w-full h-full object-cover" />
                          ) : (
                            fam.name.charAt(0)
                          )}
                        </div>
                        <span className="mt-5 text-[10px] uppercase tracking-wider px-2 py-1 rounded bg-[#F6F1E9] dark:bg-[#1C1C22] text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold border border-[#EAE3D6] dark:border-[#2D2D34]">
                          {tr(fam.role)}
                        </span>
                      </div>

                      {/* Family Name */}
                      <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1 group-hover:text-[#C18B58] transition-colors">
                        {fam.name}
                      </h3>
                      <p className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA] mb-4 flex items-center">
                        <MapPin className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
                        {fam.origin}
                      </p>

                      {/* Stats & Activity */}
                      <div className="pt-4 border-t border-[#F6F1E9] dark:border-[#242429] space-y-2 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center text-[#7A7A7A] dark:text-[#A1A1AA]">
                            <Users className="w-3.5 h-3.5 mr-1.5" />
                            {tr("Members")}
                          </span>
                          <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {fam.memberCount} {tr("Members")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center text-[#7A7A7A] dark:text-[#A1A1AA]">
                            <Clock className="w-3.5 h-3.5 mr-1.5" />
                            {tr("Activity")}
                          </span>
                          <span className="text-[#5A5A5A] dark:text-[#D4D4D8] text-[11px] truncate max-w-[140px]">
                            {tr(fam.recentActivity)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Open Space Action */}
                    <div className="mt-6 pt-4 border-t border-[#EAE3D6] dark:border-[#242429]">
                      <Link
                        href={`/${fam.slug}/dashboard`}
                        className="w-full py-2 px-3 rounded-md bg-[#F6F1E9] dark:bg-[#1C1C22] hover:bg-[#C18B58] hover:text-white text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-semibold transition-colors flex items-center justify-center space-x-1"
                      >
                        <span>{t("families.openSpace", "Open Workspace")}</span>
                        <span className="text-xs">↗</span>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
        <p>{tr("© 2026 KinKeep. Rooted in family. All stories belong.")}</p>
      </footer>
    </div>
  );
}
