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
  CheckCircle2,
  Loader2,
  KeyRound,
  Eye,
  X,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  LifeBuoy,
  LogOut,
  RotateCw,
  User as UserIcon,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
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
  profile?: {
    avatar_url?: string | null;
  } | null;
}

type InviteValidationStatus = "idle" | "required" | "invalid" | "expired" | "valid";

const CARD_FALLBACK_IMAGES = [
  "/assets/onboarding/era-today-gathering.jpg",
  "/assets/onboarding/moment-sunday-buna.jpg",
  "/assets/images/heritage-elders.jpeg",
];

function formatCompactRole(role: string): string {
  const cleaned = (role || "Member").replace(/^Family\s+/i, "").trim();
  return cleaned || "Member";
}

export default function FamilySelectionPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [viewState, setViewState] = useState<"active" | "empty" | "loading" | "error">("loading");
  const [spacesLoadError, setSpacesLoadError] = useState(false);
  const [familySpaces, setFamilySpaces] = useState<FamilySpace[]>([]);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Embedded Discovery & Join state
  const [inviteInput, setInviteInput] = useState("");
  const [inviteStatus, setInviteStatus] = useState<InviteValidationStatus>("idle");
  const [inviteStatusText, setInviteStatusText] = useState("");
  const [joiningToken, setJoiningToken] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(true);
  const [discoverLoadError, setDiscoverLoadError] = useState(false);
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

  const [joinErrorTitle, setJoinErrorTitle] = useState<string | null>(null);
  const [joinErrorMsg, setJoinErrorMsg] = useState<string | null>(null);
  const [joinSuccessMsg, setJoinSuccessMsg] = useState<string | null>(null);

  const extractToken = (raw: string): string => {
    const cleaned = raw.trim();
    if (!cleaned) return "";
    const invMatch = cleaned.match(/\/invitations?\/([^/?#]+)/i) || cleaned.match(/\/invite\/([^/?#]+)/i);
    if (invMatch && invMatch[1]) return decodeURIComponent(invMatch[1]);
    return cleaned;
  };

  const loadDiscoveryAndRequests = useCallback(async (q: string, offset = 0, append = false) => {
    if (append) {
      setLoadingMoreDiscover(true);
    } else {
      setSearching(true);
      setDiscoverLoadError(false);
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
      setDiscoverLoadError(false);
    } else if (!append) {
      setDiscoverLoadError(true);
    }

    if (reqRes && reqRes.success && Array.isArray(reqRes.data)) {
      setMyRequests(reqRes.data);
    }
    setSearching(false);
    setLoadingMoreDiscover(false);
  }, []);

  const loadWorkspaceHub = useCallback(async () => {
    setViewState("loading");
    setSpacesLoadError(false);
    const [meRes, famRes] = await Promise.all([
      apiRequest<{ user: CurrentUser }>("/api/v1/auth/me"),
      apiRequest<any[]>("/api/v1/families/"),
    ]);

    if (
      (!meRes.success &&
        (meRes.error?.code === "UNAUTHORIZED" || meRes.error?.code === "AUTHENTICATION_FAILED")) ||
      (!famRes.success &&
        (famRes.error?.code === "UNAUTHORIZED" || famRes.error?.code === "AUTHENTICATION_FAILED"))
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

    if (!famRes.success) {
      setSpacesLoadError(true);
      setViewState("error");
      return;
    }

    if (Array.isArray(famRes.data)) {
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
        recentActivity: f.recent_activity || "Active family archive",
        coverImage: resolveMediaUrl(f.cover_image_url),
        privacy: String(f.settings?.privacy || "PRIVATE").toUpperCase(),
      }));
      setFamilySpaces(liveSpaces);
      setViewState("active");
    }
  }, [router]);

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
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("kinkeep_user");
        if (cached) {
          setCurrentUser(JSON.parse(cached));
        }
      } catch {
        // Ignore invalid storage JSON
      }
    }
    loadWorkspaceHub();
    loadDiscoveryAndRequests("");
  }, [loadWorkspaceHub, loadDiscoveryAndRequests]);

  const refreshProfileHeader = useCallback(async () => {
    const meRes = await apiRequest<{ user: CurrentUser }>("/api/v1/auth/me");
    if (meRes.success && meRes.data?.user) {
      setCurrentUser(meRes.data.user);
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_user", JSON.stringify(meRes.data.user));
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onRefresh = () => void refreshProfileHeader();
    const onOutsideClick = (e: MouseEvent) => {
      if (userMenuRef.current && e.target instanceof Node && !userMenuRef.current.contains(e.target)) {
        setUserDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserDropdownOpen(false);
    };
    window.addEventListener("kinkeep-auth-changed", onRefresh);
    window.addEventListener("focus", onRefresh);
    document.addEventListener("mousedown", onOutsideClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("kinkeep-auth-changed", onRefresh);
      window.removeEventListener("focus", onRefresh);
      document.removeEventListener("mousedown", onOutsideClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [refreshProfileHeader]);

  const handleLogout = async () => {
    try {
      const refreshToken =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : null;
      await apiRequest("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      });
    } catch {
      // Proceed with local cleanup
    }
    localStorage.removeItem("kinkeep_access_token");
    localStorage.removeItem("kinkeep_refresh_token");
    localStorage.removeItem("kinkeep_user");
    window.dispatchEvent(new Event("kinkeep-auth-changed"));
    router.push("/login");
  };

  const handleJoinWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractToken(inviteInput);
    setJoinErrorTitle(null);
    setJoinErrorMsg(null);
    setJoinSuccessMsg(null);

    if (!token) {
      setInviteStatus("required");
      setInviteStatusText(tr("Enter an invitation link or token to continue."));
      return;
    }

    setJoiningToken(true);
    const inspectRes = await apiRequest(`/api/v1/invitations/${encodeURIComponent(token)}`);
    setJoiningToken(false);

    if (!inspectRes.success || !inspectRes.data) {
      const code = inspectRes.error?.code;
      if (code === "EXPIRED_TOKEN") {
        setInviteStatus("expired");
        const msg = tr("This invitation has expired. Ask a family member for a new link.");
        setInviteStatusText(msg);
        setJoinErrorTitle(tr("Expired invitation"));
        setJoinErrorMsg(msg);
      } else {
        setInviteStatus("invalid");
        const msg = tr("That link or token isn't valid. Check it and try again.");
        setInviteStatusText(msg);
        setJoinErrorTitle(tr("Invalid invitation"));
        setJoinErrorMsg(tr("Check the link or token, then try again."));
      }
      return;
    }

    setInviteStatus("valid");
    setInviteStatusText(tr("Invitation found. Open it to review and accept."));
    router.push(`/invitations/${encodeURIComponent(token)}`);
  };

  const handleSearchDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadDiscoveryAndRequests(searchQuery);
  };

  const handleSubmitJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setJoinErrorTitle(null);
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
        `${tr("The family will review your request. Track it under Submitted join requests.")} (${requestTarget.name})`
      );
      setRequestTarget(null);
      setKinshipNote("");
      setRequestMessage("");
      await loadDiscoveryAndRequests(searchQuery);
    } else {
      setJoinErrorTitle(tr("Could not send request"));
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
  const initials =
    displayName
      .split(/\s+/)
      .map((x) => x[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "A";

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#181716] dark:text-[#F5EFE6] flex flex-col">
      {/* 1. EDITORIAL TOP BAR */}
      <header className="sticky top-0 z-30 h-16 sm:h-[72px] bg-[#F6F1E9]/95 dark:bg-[#0B0B0D]/95 backdrop-blur-md border-b border-[#EAE3D6] dark:border-[#242429] px-5 sm:px-10 flex items-center justify-between">
        <Link href="/" className="group flex items-center gap-2.5 shrink-0">
          <KinKeepLogoMark className="w-7 h-7" />
          <span className="font-serif font-bold text-xl tracking-tight text-[#181716] dark:text-[#FAF5EE] group-hover:text-brand-ink transition-colors">
            {tr("Adera")}
          </span>
        </Link>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <PreferenceControls compact />

          <Link
            href="/support"
            className="hidden sm:inline-block text-xs font-medium text-[#5A5248] dark:text-[#B9AA95] hover:text-brand-ink transition-colors"
          >
            {t("nav.support")}
          </Link>

          <Link
            href="/notifications"
            title={t("nav.notifications")}
            aria-label={t("nav.notifications")}
            className="relative p-2 text-[#5A5248] dark:text-[#B9AA95] hover:text-[#181716] dark:hover:text-[#FAF5EE] transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-brand text-[12px] font-bold text-white flex items-center justify-center">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>

          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setUserDropdownOpen((v) => !v)}
              className="flex items-center gap-2.5 py-1 px-2 sm:px-2.5 rounded-full hover:bg-[#F5EFE6] dark:hover:bg-[#1E1915] transition-colors border border-transparent hover:border-[#EAE3D6] dark:hover:border-[#2C241D]"
            >
              {currentUser?.profile?.avatar_url ? (
                <img
                  src={resolveMediaUrl(currentUser.profile.avatar_url)}
                  alt={displayName}
                  className="w-8 h-8 rounded-full object-cover border border-[#D8CBB8] dark:border-[#2D2D34] shadow-xs"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-gold-200 dark:bg-[#362A1D] text-gold-800 dark:text-[#E4BD88] font-bold text-xs flex items-center justify-center shadow-xs">
                  {currentUser?.full_name ? initials : <UserIcon className="w-4 h-4" />}
                </div>
              )}
              <div className="hidden md:flex flex-col text-left leading-tight">
                <span className="text-xs font-semibold text-[#181716] dark:text-[#FAF5EE] max-w-[140px] truncate">
                  {displayName}
                </span>
                <span className="text-[11px] text-[#7A7065] dark:text-[#A19587] inline-flex items-center gap-0.5">
                  <span>{t("nav.personalProfile")}</span>
                  <ChevronDown className="w-3 h-3" />
                </span>
              </div>
            </button>

            {userDropdownOpen && (
              <div className="absolute right-0 mt-2 w-52 bg-white dark:bg-[#141417] rounded-xl shadow-lg border border-[#EAE3D6] dark:border-[#2D2D34] py-1 z-50">
                <Link
                  href="/profile"
                  onClick={() => setUserDropdownOpen(false)}
                  className="flex items-center px-4 py-2 text-xs text-[#4D4740] dark:text-[#D4D4D8] hover:bg-[#FAF6F0] dark:hover:bg-[#1C1C22] hover:text-[#181716] dark:hover:text-[#FAFAFA]"
                >
                  <UserIcon className="w-4 h-4 mr-2 text-[#736B5E] dark:text-[#9898A4]" />
                  <span>{t("nav.personalProfile")}</span>
                </Link>
                <Link
                  href="/support"
                  onClick={() => setUserDropdownOpen(false)}
                  className="flex items-center px-4 py-2 text-xs text-[#4D4740] dark:text-[#D4D4D8] hover:bg-[#FAF6F0] dark:hover:bg-[#1C1C22] hover:text-[#181716] dark:hover:text-[#FAFAFA]"
                >
                  <LifeBuoy className="w-4 h-4 mr-2 text-[#736B5E] dark:text-[#9898A4]" />
                  <span>{t("nav.support")}</span>
                </Link>
                <div className="border-t border-[#EAE3D6] dark:border-[#2D2D34] my-1" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center px-4 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-left"
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  <span>{t("common.signOut")}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. CINEMATIC ESPRESSO HERO BANNER */}
      <section className="relative overflow-hidden bg-[#1D140D] border-b border-[#34251A]">
        {/* Right-aligned warm portrait photo with smooth espresso gradient overlay */}
        <div className="absolute inset-0">
          <img
            src="/assets/images/hero-family.jpeg"
            alt={tr("Multigenerational Ethiopian family portrait")}
            className="w-full h-full object-cover object-[70%_28%] sm:object-right opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#120D0A] via-[#120D0A]/85 sm:via-[#120D0A]/70 to-[#120D0A]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#120D0A]/80 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 max-w-6xl mx-auto px-6 sm:px-10 py-14 sm:py-20">
          <div className="max-w-xl">
            <p className="mb-3 text-[15px] font-semibold text-[#F3C98B]">
              {tr("Welcome,")} {firstName}
            </p>

            <h1 className="text-balance font-serif text-5xl sm:text-6xl font-semibold text-[#FAF5EE] leading-[1.04] tracking-tight">
              <span className="block">{tr("My Family")}</span>
              <span className="block italic text-[#F3C98B] mt-0.5">{tr("Workspaces")}</span>
            </h1>

            <p className="text-sm sm:text-[15px] text-[#DED3C3] font-light mt-4 leading-relaxed max-w-md">
              {tr("Keep the stories that made you. Bring generations together in a space that feels like home.")}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/families/new"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#F3C98B] hover:bg-[#FFDDA8] text-[#22160D] text-xs font-bold shadow-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t("families.createNew")}</span>
              </Link>
              <button
                type="button"
                onClick={jumpToDiscoverSearch}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-white/25 bg-[#1D140D]/65 hover:bg-white/10 text-[#FAF5EE] text-xs font-semibold backdrop-blur-xs transition-colors"
              >
                <span>{t("families.joinFamily", "Join a Family")}</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#F3C98B]" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {/* SECTION 01: YOUR FAMILY ARCHIVE */}
        <section className="max-w-6xl mx-auto px-6 sm:px-10 py-10 sm:py-12">

          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <h2 className="font-serif text-[2.1rem] sm:text-5xl leading-[1.12] tracking-tight font-semibold text-[#181716] dark:text-[#FAF5EE]">
                {tr("Your Family Spaces")}
              </h2>
              <p className="text-xs sm:text-sm text-[#5F574D] dark:text-[#A19587] mt-1">
                {tr("Return to each branch of your story.")}
              </p>
            </div>

            {viewState === "active" && (
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2C241D] text-[12px] font-semibold text-[#5F574D] dark:text-[#C8B9A6]">
                {familySpaces.length} {familySpaces.length === 1 ? tr("space") : tr("spaces")}
              </span>
            )}
          </div>

          {/* Recovery Alert if Family Spaces Failed to Load */}
          {spacesLoadError && (
            <div className="mb-6 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-[#231415] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="font-semibold">{tr("Family spaces didn't load")}</p>
                  <p className="text-[12px] opacity-90">
                    {tr("Check your connection, then reload your workspaces.")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadWorkspaceHub}
                  className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#161112] border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/60"
                >
                  <RotateCw className="w-3 h-3" />
                  {tr("Reload")}
                </button>
                <button
                  type="button"
                  onClick={() => setSpacesLoadError(false)}
                  aria-label={tr("Close")}
                  className="p-1 text-rose-500 hover:text-rose-800 dark:hover:text-rose-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* LOADING STATE */}
          {viewState === "loading" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-[#141417] rounded-2xl overflow-hidden border border-[#EAE3D6] dark:border-[#2D2D34]"
                >
                  <div className="h-32 bg-[#EAE3D6]/70 dark:bg-[#241E19]" />
                  <div className="p-5 space-y-3">
                    <div className="w-1/2 h-5 bg-[#EAE3D6]/80 dark:bg-[#2A231D] rounded" />
                    <div className="w-1/3 h-3 bg-[#EAE3D6]/70 dark:bg-[#241E19] rounded" />
                    <div className="w-full h-9 bg-[#EAE3D6]/60 dark:bg-[#221C17] rounded-lg mt-4" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* EMPTY STATE */}
          {viewState === "empty" && (
            <div className="bg-white dark:bg-[#141417] rounded-2xl p-10 sm:p-14 border border-[#EAE3D6] dark:border-[#2D2D34] shadow-xs text-center max-w-2xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-[#FAF5EE] dark:bg-[#241D16] text-brand-ink flex items-center justify-center mx-auto mb-5 border border-[#EAE3D6] dark:border-[#352B21]">
                <Sparkles className="w-7 h-7" />
              </div>
              <h3 className="font-serif text-2xl font-semibold text-[#181716] dark:text-[#FAF5EE] mb-2">
                {t("families.emptyTitle", "No family spaces yet")}
              </h3>
              <p className="text-xs sm:text-sm text-[#5F574D] dark:text-[#A19587] font-light max-w-md mx-auto mb-7 leading-relaxed">
                {t(
                  "families.emptyDesc",
                  "A family space starts with you. Create a home for your family's stories, or join the people you love with an invitation."
                )}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link
                  href="/families/new"
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  {t("families.createNew", "Create Family Space")}
                </Link>
                <button
                  type="button"
                  onClick={jumpToDiscoverSearch}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#352B21] text-[#181716] dark:text-[#FAF5EE] text-xs font-semibold hover:bg-[#FAF5EE] dark:hover:bg-[#221C17] transition-colors"
                >
                  {t("families.joinFamily", "Join a Family")}
                </button>
              </div>
            </div>
          )}

          {/* ACTIVE FAMILY WORKSPACE CARDS */}
          {viewState === "active" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {familySpaces.map((fam, idx) => {
                const displayCover =
                  fam.coverImage || CARD_FALLBACK_IMAGES[idx % CARD_FALLBACK_IMAGES.length];
                const compactRole = formatCompactRole(fam.role);

                return (
                  <article
                    key={fam.id}
                    className="group bg-white dark:bg-[#141417] rounded-2xl overflow-hidden border border-[#EAE3D6] dark:border-[#2D2D34] shadow-[0_2px_12px_rgba(31,26,22,0.03)] hover:shadow-[0_12px_28px_rgba(31,26,22,0.08)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] hover:border-[#D5BFA2] dark:hover:border-[#4A3828] transition-all flex flex-col justify-between"
                  >
                    <div>
                      {/* Card Sepia Cover Banner */}
                      <div className="relative h-32 bg-[#2A2018] overflow-hidden border-b border-[#EAE3D6] dark:border-[#2D2D34]">
                        <img
                          src={displayCover}
                          alt={fam.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/15" />

                        <span className="absolute top-3 left-3 text-[11px] tracking-wide px-2.5 py-0.5 rounded-md bg-white/95 dark:bg-[#14110E]/90 text-[#181716] dark:text-[#FAF5EE] font-semibold border border-[#EAE3D6]/80 dark:border-[#342B22] shadow-xs">
                          {fam.privacy === "RESTRICTED"
                            ? tr("Discoverable")
                            : fam.privacy === "STRICT_PRIVATE"
                            ? tr("Strict Private")
                            : tr("Private")}
                        </span>
                      </div>

                      <div className="px-5 pt-4 pb-2">
                        {/* Avatar Thumbnail + Family Name + Role Badge */}
                        <div className="-mt-9 mb-3 relative z-10 w-11 h-11 rounded-lg overflow-hidden bg-[#1D140D] border-2 border-white dark:border-[#181512] shadow-md flex items-center justify-center">
                          <img
                            src={displayCover}
                            alt={fam.name}
                            className="w-full h-full object-cover sepia-[0.25]"
                          />
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-serif text-xl font-bold text-[#181716] dark:text-[#FAF5EE] group-hover:text-brand-ink transition-colors leading-snug">
                            {fam.name}
                          </h3>
                          <span className="shrink-0 mt-1 text-[11px] px-2 py-0.5 rounded-md bg-[#FAF5EE] dark:bg-[#241D16] text-[#9C6635] dark:text-[#F3C98B] font-semibold border border-[#EADBC8] dark:border-[#3A2E23]">
                            {tr(compactRole)}
                          </span>
                        </div>

                        <p className="text-xs text-[#736B5E] dark:text-[#A19587] mt-1.5 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-brand-ink shrink-0" />
                          <span className="truncate">{fam.origin}</span>
                        </p>

                        {/* Soft Metadata Strip */}
                        <div className="mt-4 rounded-lg bg-[#FAF6F0] dark:bg-[#201C18] border border-[#EFE7DB] dark:border-[#2C251F] px-3 py-2 flex items-center justify-between text-[12px]">
                          <span className="font-semibold text-[#181716] dark:text-[#E8DFD3] flex items-center gap-1.5">
                            <Users className="w-3 h-3 text-brand-ink" />
                            {fam.memberCount} {tr("members")}
                          </span>
                          <span className="text-[#7A7065] dark:text-[#A19587] truncate max-w-[140px]">
                            {tr(fam.recentActivity)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-3">
                      <Link
                        href={fam.canViewDashboard ? `/${fam.slug}/dashboard` : `/${fam.slug}/tree`}
                        className="w-full py-2.5 px-3 rounded-xl border border-[#EAE3D6] dark:border-[#322921] bg-white dark:bg-[#1E1A16] hover:bg-brand dark:hover:bg-brand hover:border-brand hover:text-white dark:hover:text-white text-[#181716] dark:text-[#FAF5EE] text-xs font-semibold transition-all flex items-center justify-center gap-1.5"
                      >
                        <span>{t("families.openSpace", "Open Workspace")}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION 02: KINSHIP DISCOVERY & INVITATION REDEMPTION */}
        <section
          id="discover-families"
          className="relative bg-white dark:bg-[#111115] border-t border-[#EAE3D6] dark:border-[#242429] py-12 sm:py-16 overflow-hidden"
        >
          {/* Delicate Heritage Geometric Motif */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="hidden md:block pointer-events-none absolute top-8 right-12 w-28 h-28 text-[#C18B58]/20 dark:text-[#C18B58]/15"
            fill="none"
          >
            <polygon points="60,6 114,60 60,114 6,60" stroke="currentColor" strokeWidth="1" />
            <polygon points="60,22 98,60 60,98 22,60" stroke="currentColor" strokeWidth="1" />
            <polygon points="60,38 82,60 60,82 38,60" stroke="currentColor" strokeWidth="1" />
            <circle cx="60" cy="60" r="3" fill="currentColor" />
          </svg>

          <div className="max-w-6xl mx-auto px-6 sm:px-10 space-y-7 relative z-10">
            <div>
              <h2 className="font-serif text-[2.1rem] sm:text-5xl leading-[1.12] font-semibold text-[#181716] dark:text-[#FAF5EE] tracking-tight">
                {tr("Find your people.")}
              </h2>
              <p className="text-xs sm:text-sm text-[#5F574D] dark:text-[#A19587] mt-1.5 max-w-xl">
                {tr("Follow a family name or ancestral place to find branches of your story.")}
              </p>
            </div>

            {/* Feedback & Recovery Alert Stack */}
            {joinSuccessMsg && (
              <div className="rounded-xl border border-[#DFC7A7] dark:border-[#4B3A28] bg-[#FAF2E6] dark:bg-[#231B13] px-4 py-3 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-[#5D4325] dark:text-[#F0D5B2]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-brand-ink" />
                  <div>
                    <p className="font-bold">{tr("Join request sent")}</p>
                    <p className="text-[12px] opacity-90">{joinSuccessMsg}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setJoinSuccessMsg(null)}
                  aria-label={tr("Close")}
                  className="p-1 text-[#8C6D46] hover:text-[#181716] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {joinErrorMsg && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-[#251516] px-4 py-3 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="font-bold">{joinErrorTitle || tr("Action could not be completed")}</p>
                    <p className="text-[12px] opacity-90">{joinErrorMsg}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setJoinErrorTitle(null);
                    setJoinErrorMsg(null);
                  }}
                  aria-label={tr("Close")}
                  className="p-1 text-rose-500 hover:text-rose-800 dark:hover:text-rose-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {discoverLoadError && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-[#251516] px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="font-bold">{tr("Search didn't load")}</p>
                    <p className="text-[12px] opacity-90">
                      {tr("Your search is still here. Try again in a moment.")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => loadDiscoveryAndRequests(searchQuery)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#161112] border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/60"
                >
                  <RotateCw className="w-3 h-3" />
                  {tr("Retry")}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT: Discover Family Workspaces */}
              <div className="lg:col-span-7 bg-white dark:bg-[#141417] rounded-2xl p-5 sm:p-6 border border-[#EAE3D6] dark:border-[#2D2D34] shadow-xs space-y-4">
                <h3 className="font-serif text-lg font-semibold text-[#181716] dark:text-[#FAF5EE]">
                  {tr("Discover family workspaces")}
                </h3>

                <form onSubmit={handleSearchDiscover} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C8174]" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={tr("Family name or ancestral location...")}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E2D8C8] dark:border-[#342B22] text-xs text-[#181716] dark:text-[#FAF5EE] bg-[#FCF9F4] dark:bg-[#12100D] focus:outline-none focus:border-[#C18B58]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-dark text-white text-xs font-semibold transition-colors shrink-0"
                  >
                    {tr("Search")}
                  </button>
                </form>

                {searching ? (
                  <div className="py-10 flex items-center justify-center text-xs text-[#736B5E] dark:text-[#A19587] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
                    <span>{tr("Searching discoverable family spaces...")}</span>
                  </div>
                ) : discoverResults.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#736B5E] dark:text-[#A19587]">
                    {tr("No discoverable family spaces match your search right now.")}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {discoverResults.map((fam, idx) => {
                      const imgUrl =
                        resolveMediaUrl(fam.cover_image_url) ||
                        CARD_FALLBACK_IMAGES[(idx + 1) % CARD_FALLBACK_IMAGES.length];
                      const originText =
                        [fam.origin_city, fam.origin_country].filter(Boolean).join(", ") || tr("Ethiopia");

                      return (
                        <div
                          key={fam.id}
                          className="p-3 rounded-xl border border-[#EFE7DB] dark:border-[#2C241D] bg-[#FAF6F0] dark:bg-[#1F1B17] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#261D15] border border-[#EAE3D6] dark:border-[#342B22] shrink-0">
                              <img
                                src={imgUrl}
                                alt={fam.name}
                                className="w-full h-full object-cover sepia-[0.2]"
                              />
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-serif font-bold text-sm text-[#181716] dark:text-[#FAF5EE] truncate">
                                {fam.name}
                              </h4>
                              <p className="text-[12px] text-[#736B5E] dark:text-[#A19587] truncate">
                                {originText} · {fam.member_count} {tr("members")}
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewTarget(fam)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold text-[#5F574D] dark:text-[#C8B9A6] hover:text-[#181716] dark:hover:text-white transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-brand-ink" />
                              <span>{tr("Preview")}</span>
                            </button>

                            {fam.already_member ? (
                              <Link
                                href={`/${fam.slug}/dashboard`}
                                className="inline-flex items-center px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#382F26] bg-white dark:bg-[#14110E] text-[#181716] dark:text-[#FAF5EE] text-[12px] font-semibold hover:border-[#C18B58]"
                              >
                                {tr("Open Workspace")}
                              </Link>
                            ) : fam.has_pending_request ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F5E6D1] dark:bg-[#2F2317] text-[#8F5D2B] dark:text-[#F3C98B] border border-[#E5CFAF] dark:border-[#493724] text-[12px] font-semibold">
                                {tr("Request Pending")}
                              </span>
                            ) : fam.cooldown_until ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFE7DB] dark:bg-[#26201A] text-[#736B5E] dark:text-[#A19587] border border-[#DFD4C4] dark:border-[#352C24] text-[12px] font-semibold">
                                {tr("24-Hour Cooldown")}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setRequestTarget(fam)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#3A3027] bg-white dark:bg-[#14110E] hover:bg-[#C18B58] hover:border-[#C18B58] hover:text-white text-[#181716] dark:text-[#FAF5EE] text-[12px] font-semibold transition-colors"
                              >
                                <span>{tr("Request to Join")}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {hasMoreDiscover && (
                  <div className="pt-2 flex items-center justify-between text-xs text-[#736B5E] dark:text-[#A19587]">
                    <span>
                      {tr("Showing")} {discoverResults.length} {tr("of")} {totalDiscover}
                    </span>
                    <button
                      type="button"
                      disabled={loadingMoreDiscover}
                      onClick={() => loadDiscoveryAndRequests(searchQuery, discoverResults.length, true)}
                      className="px-4 py-1.5 rounded-lg border border-[#E2D8C8] dark:border-[#342B22] bg-[#FAF6F0] dark:bg-[#221D18] font-semibold text-[#181716] dark:text-[#FAF5EE] hover:border-[#C18B58] disabled:opacity-60"
                    >
                      {loadingMoreDiscover ? tr("Loading...") : tr("Load More")}
                    </button>
                  </div>
                )}

                {requestTarget && (
                  <form
                    onSubmit={handleSubmitJoinRequest}
                    className="p-4 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241C14] space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#181716] dark:text-[#FAF5EE]">
                        {tr("Requesting to Join:")} {requestTarget.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRequestTarget(null)}
                        className="text-xs text-[#736B5E] hover:text-[#181716] dark:hover:text-white"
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
                      className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3E3124] bg-white dark:bg-[#14110E] text-xs text-[#181716] dark:text-[#FAF5EE]"
                    />
                    <textarea
                      rows={2}
                      value={requestMessage}
                      onChange={(e) => setRequestMessage(e.target.value)}
                      placeholder={tr("Optional introduction note for family admins...")}
                      className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3E3124] bg-white dark:bg-[#14110E] text-xs text-[#181716] dark:text-[#FAF5EE] resize-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingReq}
                        className="px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {submittingReq && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{tr("Send Join Request")}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* RIGHT: Invitation Link Dark Card + Submitted Join Requests */}
              <div className="lg:col-span-5 space-y-5">
                {/* Dark Espresso Invitation Redemption Card */}
                <form
                  onSubmit={handleJoinWithToken}
                  className="bg-[#291C14] dark:bg-[#1A120D] text-[#FAF5EE] rounded-2xl p-6 border border-[#453123] shadow-sm space-y-3.5"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#F3C98B]" />
                    <h3 className="font-serif text-lg font-semibold text-[#FAF5EE]">
                      {tr("Have an Invitation Link?")}
                    </h3>
                  </div>

                  <p className="text-[12px] text-[#CEBFAD] leading-relaxed">
                    {tr("Open a private invite link from a family member.")}
                  </p>

                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) => {
                      setInviteInput(e.target.value);
                      if (inviteStatus !== "idle") {
                        setInviteStatus("idle");
                        setInviteStatusText("");
                      }
                    }}
                    placeholder={tr("Paste invitation link or token...")}
                    className={`w-full px-3.5 py-2.5 rounded-xl bg-[#160F0A] text-xs text-[#FAF5EE] placeholder:text-[#8E7D6C] focus:outline-none border ${
                      inviteStatus === "invalid" || inviteStatus === "expired" || inviteStatus === "required"
                        ? "border-rose-400/70"
                        : inviteStatus === "valid"
                        ? "border-[#E2B986]"
                        : "border-[#4A3628] focus:border-[#E2B986]"
                    }`}
                  />

                  {inviteStatus !== "idle" && inviteStatusText && (
                    <div
                      className={`rounded-lg px-3 py-2 text-[12px] flex items-center gap-2 border ${
                        inviteStatus === "valid"
                          ? "bg-[#3A2B1D] border-[#C18B58]/60 text-[#F4D9B4]"
                          : "bg-rose-950/50 border-rose-500/40 text-rose-200"
                      }`}
                    >
                      {inviteStatus === "valid" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#F3C98B]" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-300" />
                      )}
                      <span>{inviteStatusText}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={joiningToken}
                    className="w-full px-4 py-2.5 rounded-xl bg-[#F3C98B] hover:bg-[#FFDDA8] text-[#22160D] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    {joiningToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{tr("Open Invitation")}</span>
                  </button>
                </form>

                {/* Submitted Join Requests Card */}
                <div className="bg-white dark:bg-[#141417] rounded-2xl p-5 sm:p-6 border border-[#EAE3D6] dark:border-[#2D2D34] shadow-xs space-y-3">
                  <h3 className="font-serif text-base font-semibold text-[#181716] dark:text-[#FAF5EE]">
                    {tr("Submitted join requests")}
                  </h3>

                  {myRequests.length === 0 ? (
                    <p className="text-xs text-[#736B5E] dark:text-[#A19587] py-2">
                      {tr("No join requests submitted yet.")}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {myRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex items-center justify-between text-xs p-3 rounded-xl bg-[#FAF6F0] dark:bg-[#201C18] border border-[#EFE7DB] dark:border-[#2C251F]"
                        >
                          <div className="min-w-0 pr-2">
                            <span className="font-serif font-bold text-[#181716] dark:text-[#FAF5EE] block truncate">
                              {req.family_name}
                            </span>
                            {req.kinship_note && (
                              <span className="text-[12px] text-[#736B5E] dark:text-[#A19587] block truncate">
                                {req.kinship_note}
                              </span>
                            )}
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                              req.status === "APPROVED"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                : req.status === "DECLINED"
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                                : "bg-[#F5E6D1] text-[#8F5D2B] dark:bg-[#332619] dark:text-[#F3C98B]"
                            }`}
                          >
                            {tr(req.status)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Safe Public Workspace Preview Modal */}
      {previewTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="h-36 bg-[#2A2018] relative flex items-center justify-center overflow-hidden border-b border-[#EAE3D6] dark:border-[#2D2D34]">
              <img
                src={resolveMediaUrl(previewTarget.cover_image_url) || CARD_FALLBACK_IMAGES[0]}
                alt={previewTarget.name}
                className="w-full h-full object-cover sepia-[0.2]"
              />
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label={tr("Close")}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 dark:bg-[#14110E]/90 text-[#181716] dark:text-[#FAF5EE] flex items-center justify-center shadow"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink border border-[#EAE3D6] dark:border-[#3A2F22] mb-1.5">
                    {tr("Discoverable Family Space")}
                  </span>
                  <h3 className="font-serif text-xl font-bold text-[#181716] dark:text-[#FAF5EE]">
                    {previewTarget.name}
                  </h3>
                </div>
                {previewTarget.foundation_year && (
                  <span className="text-xs text-[#736B5E] dark:text-[#A19587] shrink-0">
                    {tr("Est.")} {previewTarget.foundation_year}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-[#5A5248] dark:text-[#B9AA95]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-brand-ink" />
                  {[previewTarget.origin_city, previewTarget.origin_country].filter(Boolean).join(", ") || tr("Ethiopia")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brand-ink" />
                  {previewTarget.member_count} {tr("Members")}
                </span>
              </div>

              {previewTarget.description && (
                <p className="text-xs text-[#181716] dark:text-[#D4D4D8] leading-relaxed bg-[#FAF6F0] dark:bg-[#1E1A16] p-3.5 rounded-xl border border-[#EAE3D6] dark:border-[#2C241D]">
                  {previewTarget.description}
                </p>
              )}

              <div className="flex items-start gap-2 text-[12px] text-[#736B5E] dark:text-[#A19587] bg-[#FAF5EE]/70 dark:bg-[#1C1813] p-3 rounded-xl border border-[#EAE3D6] dark:border-[#2E271E]">
                <ShieldCheck className="w-4 h-4 text-brand-ink shrink-0 mt-0.5" />
                <span>
                  {tr("Privacy Protected: Family stories, photos, oral recordings, and member profiles remain hidden until an administrator approves your request.")}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#342B22] text-xs font-semibold text-[#181716] dark:text-[#FAF5EE]"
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
                    className="px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold inline-flex items-center gap-1.5"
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

      {/* MINIMAL EDITORIAL FOOTER */}
      <footer className="py-6 px-6 sm:px-10 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#12100D] text-xs text-[#736B5E] dark:text-[#A19587]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KinKeepLogoMark className="w-5 h-5" />
            <span>
              <strong className="font-serif text-[#181716] dark:text-[#FAF5EE]">{tr("Adera")}</strong> ·{" "}
              {tr("Rooted in family.")}
            </span>
          </div>

          <div className="flex items-center gap-5 font-medium">
            <Link href="/support" className="hover:text-brand-ink transition-colors">
              {tr("Help Center")}
            </Link>
            <Link href="/privacy" className="hover:text-brand-ink transition-colors">
              {t("pub.privacy", "Privacy")}
            </Link>
            <Link href="/terms" className="hover:text-brand-ink transition-colors">
              {t("pub.terms", "Terms")}
            </Link>
          </div>

          <p>© {new Date().getFullYear()} {tr("Adera")}</p>
        </div>
      </footer>
    </div>
  );
}
