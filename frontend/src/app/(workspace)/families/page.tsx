"use client";

import Link from "next/link";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  UserPlus,
  MapPin,
  Bell,
  Users,
  Clock,
  Sparkles,
  Search,
  Send,
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  Loader2,
  KeyRound,
  Eye,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface FamilySpace {
  id: string;
  name: string;
  slug: string;
  role: string;
  canViewDashboard?: boolean;
  origin: string;
  memberCount: number;
  recentActivity: string;
  coverImage?: string;
  privacy: string;
}

interface DiscoverableFamily {
  id: string;
  name: string;
  slug: string;
  description?: string;
  foundation_year?: string;
  privacy?: string;
  origin_city: string;
  origin_country: string;
  cover_image_url: string;
  member_count: number;
  already_member: boolean;
  has_pending_request: boolean;
  cooldown_until?: string | null;
}

interface MyJoinRequestItem {
  id: string;
  family_name: string;
  family_slug: string;
  kinship_note: string;
  status: string;
  created_at: string;
}

interface CurrentUser {
  id: string;
  email: string;
  full_name: string;
}

export default function FamilySelectionPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [viewState, setViewState] = useState<"active" | "empty" | "loading">("loading");
  const [familySpaces, setFamilySpaces] = useState<FamilySpace[]>([]);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  // Embedded Discovery & Join state (directly inside My Family Workspaces)
  const [inviteInput, setInviteInput] = useState("");
  const [joiningToken, setJoiningToken] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(true);
  const [discoverResults, setDiscoverResults] = useState<DiscoverableFamily[]>([]);
  const [myRequests, setMyRequests] = useState<MyJoinRequestItem[]>([]);
  const [hasMoreDiscover, setHasMoreDiscover] = useState(false);
  const [totalDiscover, setTotalDiscover] = useState(0);
  const [loadingMoreDiscover, setLoadingMoreDiscover] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<DiscoverableFamily | null>(null);
  const [requestTarget, setRequestTarget] = useState<DiscoverableFamily | null>(null);
  const [kinshipNote, setKinshipNote] = useState("");
  const [requestMessage, setRequestMessage] = useState("");
  const [submittingReq, setSubmittingReq] = useState(false);
  const [joinErrorMsg, setJoinErrorMsg] = useState<string | null>(null);
  const [joinSuccessMsg, setJoinSuccessMsg] = useState<string | null>(null);

  const extractToken = (raw: string): string => {
    const cleaned = raw.trim();
    if (!cleaned) return "";
    const invMatch = cleaned.match(/\/invitations\/([^/?#]+)/i);
    if (invMatch && invMatch[1]) return decodeURIComponent(invMatch[1]);
    return cleaned;
  };

  const loadDiscoveryAndRequests = useCallback(async (q: string, offset = 0, append = false) => {
    if (append) {
      setLoadingMoreDiscover(true);
    } else {
      setSearching(true);
    }
    const qs = new URLSearchParams({
      paginated: "1",
      limit: "8",
      offset: String(offset),
    });
    if (q.trim()) qs.set("q", q.trim());

    const [discRes, reqRes] = await Promise.all([
      apiRequest<any>(`/api/v1/families/discover?${qs.toString()}`),
      append ? Promise.resolve(null) : apiRequest<MyJoinRequestItem[]>("/api/v1/families/my-join-requests"),
    ]);
    if (discRes.success && discRes.data) {
      const items: DiscoverableFamily[] = Array.isArray(discRes.data)
        ? discRes.data
        : Array.isArray(discRes.data.items)
        ? discRes.data.items
        : [];
      setDiscoverResults((prev) => (append ? [...prev, ...items] : items));
      setHasMoreDiscover(Boolean(discRes.data.has_more));
      setTotalDiscover(typeof discRes.data.total === "number" ? discRes.data.total : items.length);
    }
    if (reqRes && reqRes.success && Array.isArray(reqRes.data)) {
      setMyRequests(reqRes.data);
    }
    setSearching(false);
    setLoadingMoreDiscover(false);
  }, []);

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
          if (typeof window !== "undefined" && !localStorage.getItem("kinkeep_onboarding_dismissed")) {
            router.replace("/onboarding");
            return;
          }
          setFamilySpaces([]);
          setViewState("empty");
          return;
        }

        const liveSpaces: FamilySpace[] = famRes.data.map((f: any) => ({
          id: f.id,
          name: f.name,
          slug: f.slug,
          role: f.my_role || "Member",
          canViewDashboard: Boolean(f.my_can_view_dashboard),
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
    loadDiscoveryAndRequests("");
  }, [router, loadDiscoveryAndRequests]);

  const handleJoinWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractToken(inviteInput);
    if (!token) return;
    setJoinErrorMsg(null);
    setJoinSuccessMsg(null);
    setJoiningToken(true);
    const inspectRes = await apiRequest(`/api/v1/invitations/${encodeURIComponent(token)}`);
    setJoiningToken(false);
    if (!inspectRes.success || !inspectRes.data) {
      setJoinErrorMsg(
        tr(
          inspectRes.error?.message ||
            "Invalid or expired invitation link or token. Please check with your family administrator."
        )
      );
      return;
    }
    router.push(`/invitations/${encodeURIComponent(token)}`);
  };

  const handleSearchDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadDiscoveryAndRequests(searchQuery);
  };

  const handleSubmitJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setJoinErrorMsg(null);
    setJoinSuccessMsg(null);
    setSubmittingReq(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${requestTarget.slug}/join-requests`, {
      method: "POST",
      body: JSON.stringify({
        kinship_note: kinshipNote.trim(),
        message: requestMessage.trim(),
      }),
    });
    setSubmittingReq(false);
    if (res.success) {
      setJoinSuccessMsg(
        `${tr("Join request sent to")} ${requestTarget.name}. ${tr("A family admin will review it shortly.")}`
      );
      setRequestTarget(null);
      setKinshipNote("");
      setRequestMessage("");
      await loadDiscoveryAndRequests(searchQuery);
    } else {
      setJoinErrorMsg(tr(res.error?.message || "Failed to submit join request."));
    }
  };

  const jumpToDiscoverSearch = () => {
    if (typeof document !== "undefined") {
      document.getElementById("discover-families")?.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => searchInputRef.current?.focus(), 250);
    }
  };

  const displayName = currentUser?.full_name?.trim() || "Member";
  const firstName = displayName.split(/\s+/)[0] || "Member";
  const initialLetter = displayName.charAt(0).toUpperCase() || "K";

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      {/* Top Navigation Bar */}
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-6 sm:px-10 flex items-center justify-between">
        {/* Brand */}
        <Link href="/" className="flex items-center">
          <span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Adera")}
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
            <button
              type="button"
              onClick={jumpToDiscoverSearch}
              className="inline-flex items-center px-4 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#1D1814] hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors shadow-xs"
            >
              <UserPlus className="w-4 h-4 mr-1.5 text-[#C18B58]" />
              {t("families.joinFamily", "Join a Family")}
            </button>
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
              <button
                type="button"
                onClick={jumpToDiscoverSearch}
                className="w-full sm:w-auto px-6 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors"
              >
                {t("families.joinFamily", "Join a Family")}
              </button>
            </div>
          </div>
        )}

        {/* 3. STATE: ACTIVE WITH CARDS */}
        {viewState === "active" && (
          <div>
            {/* Sub-header with spaces count */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-2">
                <span className="text-sm font-serif font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Your Family Spaces")}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] text-[11px] font-medium text-[#7A7A7A] dark:text-[#A1A1AA]">
                  {familySpaces.length}
                </span>
              </div>
            </div>

            {/* Family Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {familySpaces.map((fam) => (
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
                        href={fam.canViewDashboard ? `/${fam.slug}/dashboard` : `/${fam.slug}/tree`}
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

        {/* 4. DISCOVER & SEARCH PUBLIC FAMILY WORKSPACES (Embedded on My Family Workspaces) */}
        <section id="discover-families" className="mt-12 pt-10 border-t border-[#EAE3D6] dark:border-[#242429] space-y-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#C18B58] font-semibold mb-1">
              {tr("EXTENDED KINSHIP DISCOVERY & INVITATIONS")}
            </p>
            <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Search Discoverable Family Workspaces")}
            </h2>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] mt-1">
              {tr("Find discoverable family spaces, preview public details, send a join request, or redeem an invitation link.")}
            </p>
          </div>

          {joinErrorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{joinErrorMsg}</span>
            </div>
          )}

          {joinSuccessMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>{joinSuccessMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Search Public Workspaces */}
            <div className="lg:col-span-8 bg-white dark:bg-[#141417] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#242429] space-y-4">
              <form onSubmit={handleSearchDiscover} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#7A7A7A]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tr("Search by family name or ancestral city (e.g. Gondar)...")}
                    className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#1A1A1F] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold transition-colors"
                >
                  {tr("Search")}
                </button>
              </form>

              {searching ? (
                <div className="py-8 flex items-center justify-center text-xs text-[#7A7A7A] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
                  <span>{tr("Searching discoverable family spaces...")}</span>
                </div>
              ) : discoverResults.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
                  {tr("No discoverable family spaces match your search right now.")}
                </p>
              ) : (
                <div className="space-y-3">
                  {discoverResults.map((fam) => {
                    const imgUrl = resolveMediaUrl(fam.cover_image_url);
                    return (
                      <div
                        key={fam.id}
                        className="p-4 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-white dark:bg-[#242429] border border-[#EAE3D6] dark:border-[#34343C] flex items-center justify-center font-serif font-bold text-lg text-[#C18B58] shrink-0">
                            {imgUrl ? (
                              <img src={imgUrl} alt={fam.name} className="w-full h-full object-cover" />
                            ) : (
                              fam.name.charAt(0)
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                              {fam.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] mt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-[#C18B58]" />
                                {[fam.origin_city, fam.origin_country].filter(Boolean).join(", ") || tr("Ethiopia")}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3 text-[#C18B58]" />
                                {fam.member_count} {tr("Members")}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewTarget(fam)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#242429] transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#C18B58]" />
                            <span>{tr("Preview")}</span>
                          </button>
                          {fam.already_member ? (
                            <Link
                              href={`/${fam.slug}/tree`}
                              className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 text-xs font-semibold"
                            >
                              {tr("Open Workspace")} &rarr;
                            </Link>
                          ) : fam.has_pending_request ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 text-xs font-semibold">
                              <Clock className="w-3.5 h-3.5" />
                              {tr("Request Pending")}
                            </span>
                          ) : fam.cooldown_until ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-[#242429] text-stone-600 dark:text-zinc-400 border border-[#EAE3D6] dark:border-[#34343C] text-xs font-semibold">
                              <Clock className="w-3.5 h-3.5" />
                              {tr("Cooldown (24h)")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRequestTarget(fam)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{tr("Request to Join")}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {hasMoreDiscover && (
                    <div className="pt-2 flex items-center justify-between text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
                      <span>
                        {tr("Showing")} {discoverResults.length} {tr("of")} {totalDiscover}
                      </span>
                      <button
                        type="button"
                        disabled={loadingMoreDiscover}
                        onClick={() => loadDiscoveryAndRequests(searchQuery, discoverResults.length, true)}
                        className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22] disabled:opacity-60"
                      >
                        {loadingMoreDiscover ? tr("Loading...") : tr("Load More")}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {requestTarget && (
                <form
                  onSubmit={handleSubmitJoinRequest}
                  className="p-4 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Requesting to Join:")} {requestTarget.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRequestTarget(null)}
                      className="text-xs text-[#7A7A7A] hover:text-[#2B2B2B] dark:hover:text-white"
                    >
                      {tr("Cancel")}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={kinshipNote}
                    onChange={(e) => setKinshipNote(e.target.value)}
                    placeholder={tr("How are you related? (e.g. Maternal Cousin, Son of Abebe)")}
                    className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3A2F22] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                  <textarea
                    rows={2}
                    value={requestMessage}
                    onChange={(e) => setRequestMessage(e.target.value)}
                    placeholder={tr("Optional introduction note for family admins...")}
                    className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3A2F22] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingReq}
                      className="px-4 py-1.5 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {submittingReq && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{tr("Send Join Request")}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Side Panel: Redeem Invitation + My Requests */}
            <div className="lg:col-span-4 space-y-4">
              <form
                onSubmit={handleJoinWithToken}
                className="bg-white dark:bg-[#141417] rounded-2xl p-5 border border-[#EAE3D6] dark:border-[#242429] space-y-3"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#C18B58]" />
                  <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Have an Invitation Link?")}
                  </h3>
                </div>
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder={tr("Paste invitation link or token...")}
                  className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#1A1A1F] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
                <button
                  type="submit"
                  disabled={joiningToken || !inviteInput.trim()}
                  className="w-full px-4 py-2 rounded-lg bg-[#2B2B2B] dark:bg-[#C18B58] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {joiningToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{tr("Open Invitation")}</span>
                </button>
              </form>

              {myRequests.length > 0 && (
                <div className="bg-white dark:bg-[#141417] rounded-2xl p-5 border border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
                  <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Your Submitted Join Requests")}
                  </h3>
                  <div className="space-y-2">
                    {myRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34]"
                      >
                        <div className="min-w-0 pr-2">
                          <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] block truncate">
                            {req.family_name}
                          </span>
                          {req.kinship_note && (
                            <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] block truncate">
                              {req.kinship_note}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            req.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : req.status === "DECLINED"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {tr(req.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Safe Public Workspace Preview Modal */}
      {previewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="h-32 bg-[#FAF5EE] dark:bg-[#1F1A14] relative flex items-center justify-center overflow-hidden border-b border-[#EAE3D6] dark:border-[#242429]">
              {resolveMediaUrl(previewTarget.cover_image_url) ? (
                <img
                  src={resolveMediaUrl(previewTarget.cover_image_url)}
                  alt={previewTarget.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-serif text-4xl font-bold text-[#C18B58]">
                  {previewTarget.name.charAt(0)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label={tr("Close")}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 dark:bg-[#141417]/90 text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center justify-center shadow"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] border border-[#EAE3D6] dark:border-[#3A2F22] mb-1.5">
                    {tr("Discoverable Family Space")}
                  </span>
                  <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {previewTarget.name}
                  </h3>
                </div>
                {previewTarget.foundation_year && (
                  <span className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA] shrink-0">
                    {tr("Est.")} {previewTarget.foundation_year}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#C18B58]" />
                  {[previewTarget.origin_city, previewTarget.origin_country].filter(Boolean).join(", ") || tr("Ethiopia")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#C18B58]" />
                  {previewTarget.member_count} {tr("Members")}
                </span>
              </div>

              {previewTarget.description && (
                <p className="text-xs text-[#2B2B2B] dark:text-[#D4D4D8] leading-relaxed bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34]">
                  {previewTarget.description}
                </p>
              )}

              <div className="flex items-start gap-2 text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] bg-[#FAF5EE]/60 dark:bg-[#1C1914] p-3 rounded-xl border border-[#EAE3D6] dark:border-[#2E271E]">
                <ShieldCheck className="w-4 h-4 text-[#C18B58] shrink-0 mt-0.5" />
                <span>
                  {tr("Privacy Protected: Family stories, photos, oral recordings, and member profiles remain hidden until an administrator approves your request.")}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
                >
                  {tr("Close")}
                </button>
                {previewTarget.already_member ? (
                  <Link
                    href={`/${previewTarget.slug}/tree`}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    {tr("Open Workspace")} &rarr;
                  </Link>
                ) : !previewTarget.has_pending_request && !previewTarget.cooldown_until ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewTarget;
                      setPreviewTarget(null);
                      setRequestTarget(target);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{tr("Request to Join")}</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="py-6 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
        <p>{tr("© 2026 Adera. Rooted in family. All stories belong.")}</p>
      </footer>
    </div>
  );
}
