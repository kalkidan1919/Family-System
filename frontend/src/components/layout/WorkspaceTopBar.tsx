"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, Bell, User as UserIcon, LogOut, Settings, LifeBuoy, Menu, X, ChevronDown } from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface WorkspaceTopBarProps {
  familySlug: string;
  familyName?: string;
}

export function WorkspaceTopBar({ familySlug }: WorkspaceTopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [me, setMe] = useState<{ full_name?: string; profile?: { avatar_url?: string | null } } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{
    persons: any[];
    stories: any[];
    memories: any[];
    events: any[];
  } | null>(null);
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const userMenuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      setSearchError(null);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${familySlug}/search/?q=${encodeURIComponent(q)}`);
      if (!active) return;
      setSearching(false);
      if (res.success && res.data) {
        setSearchResults(res.data);
      } else {
        setSearchResults(null);
        setSearchError(tr(res.error?.message || "Search temporarily unavailable."));
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, familySlug]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (searchContainerRef.current && target && !searchContainerRef.current.contains(target)) {
        setSearchResults(null);
        setSearchError(null);
      }
      if (userMenuContainerRef.current && target && !userMenuContainerRef.current.contains(target)) {
        setUserDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchResults(null);
        setSearchError(null);
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const loadTopBar = useCallback(async () => {
    const [uRes, mRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${familySlug}/notifications/unread-count/`),
      apiRequest("/api/v1/auth/me"),
    ]);
    if (uRes.success && uRes.data) {
      setUnreadCount(Number(uRes.data.unread_count || 0));
    }
    if (mRes.success && mRes.data) {
      setMe(mRes.data.user || mRes.data);
    }
  }, [familySlug]);

  useEffect(() => {
    void loadTopBar();
  }, [loadTopBar, pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onRefresh = () => void loadTopBar();
    window.addEventListener("kinkeep-notifications-changed", onRefresh);
    window.addEventListener("kinkeep-auth-changed", onRefresh);
    window.addEventListener("focus", onRefresh);
    return () => {
      window.removeEventListener("kinkeep-notifications-changed", onRefresh);
      window.removeEventListener("kinkeep-auth-changed", onRefresh);
      window.removeEventListener("focus", onRefresh);
    };
  }, [loadTopBar]);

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

  const initials = (me?.full_name || "U")
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="h-18 bg-white dark:bg-[#141417] border-b border-border dark:border-[#242429] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-40">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("kinkeep-toggle-mobile-sidebar"))}
          className="md:hidden p-2 rounded-lg text-charcoal-600 dark:text-[#A1A1AA] hover:bg-ivory-100 dark:hover:bg-[#1C1C22]"
          aria-label={tr("Toggle navigation menu")}
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Search Input */}
        <button
          type="button"
          onClick={() => {
            setPhoneSearchOpen(true);
            setTimeout(() => searchContainerRef.current?.querySelector("input")?.focus(), 0);
          }}
          aria-label={tr("Search")}
          aria-expanded={phoneSearchOpen}
          className="sm:hidden p-2 rounded-lg text-charcoal-600 dark:text-[#A1A1AA] hover:bg-ivory-100 dark:hover:bg-[#1C1C22]"
        >
          <Search className="w-5 h-5" />
        </button>
        <div
          ref={searchContainerRef}
          className={`sm:relative sm:w-80 lg:w-96 ${phoneSearchOpen ? "max-sm:absolute max-sm:inset-x-3 max-sm:z-50" : "max-sm:hidden"}`}
        >
          {phoneSearchOpen && (
            <button
              type="button"
              onClick={() => {
                setPhoneSearchOpen(false);
                setSearchQuery("");
                setSearchResults(null);
              }}
              aria-label={tr("Close")}
              className="sm:hidden absolute right-1.5 top-1/2 z-10 -translate-y-1/2 rounded-lg p-2 text-[#736B5E] dark:text-[#A1A1AA]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <Search className="w-4 h-4 text-charcoal-400 dark:text-[#9898A4] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setPhoneSearchOpen(false);
                setSearchQuery("");
                setSearchResults(null);
                setSearchError(null);
              }
            }}
            placeholder={t("nav.searchPlaceholder")}
            className="w-full pl-9 pr-4 py-2 max-sm:py-3 max-sm:bg-white dark:max-sm:bg-[#1C1C22] rounded-lg border border-border dark:border-[#2D2D34] text-xs text-charcoal-900 dark:text-[#FAFAFA] bg-ivory-50/50 dark:bg-[#1C1C22] placeholder:text-[#7A7A7A] dark:placeholder:text-[#71717A] focus:outline-none focus:ring-2 focus:ring-gold-500"
          />
          {searchQuery.trim().length >= 2 && (searching || searchError || searchResults !== null) && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] rounded-xl shadow-xl z-50 max-h-80 overflow-y-auto p-2 text-xs">
              {searching ? (
                <p className="p-3 text-center text-[#736B5E] dark:text-[#A1A1AA]">{tr("Searching...")}</p>
              ) : searchError ? (
                <p className="p-3 text-center text-red-600 dark:text-red-400">{searchError}</p>
              ) : !searchResults ||
                (searchResults.persons.length === 0 &&
                  searchResults.stories.length === 0 &&
                  searchResults.memories.length === 0 &&
                  searchResults.events.length === 0) ? (
                <p className="p-3 text-center text-[#736B5E] dark:text-[#A1A1AA]">{tr("No matching records found in this family space.")}</p>
              ) : (
                <div className="space-y-2">
                  {searchResults.persons.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-bold uppercase text-brand-ink">{tr("Family Members")}</p>
                      {searchResults.persons.map((p) => (
                        <Link
                          key={p.id}
                          href={p.url}
                          onClick={() => {
                            setPhoneSearchOpen(false);
                            setSearchQuery("");
                            setSearchResults(null);
                          }}
                          className="block px-2 py-1.5 rounded-lg hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{p.full_name}</span>
                              {p.amharic_name && (
                                <span className="ml-1.5 text-[#736B5E] dark:text-[#A1A1AA]">({p.amharic_name})</span>
                              )}
                            </div>
                            {p.has_duplicate_name && (
                              <span className="shrink-0 text-[12px] px-1.5 py-0.5 rounded bg-[#FAF5EE] dark:bg-[#2A2218] text-[#9C6635] dark:text-[#E4BD88] border border-[#EAE3D6] dark:border-[#3D3122] font-semibold">
                                {tr("Same Name")}
                              </span>
                            )}
                          </div>
                          {p.disambiguation_label && (
                            <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] truncate mt-0.5">
                              {p.disambiguation_label}
                            </p>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults.stories.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-bold uppercase text-brand-ink">{tr("Stories")}</p>
                      {searchResults.stories.map((s) => (
                        <Link
                          key={s.id}
                          href={s.url}
                          onClick={() => {
                            setPhoneSearchOpen(false);
                            setSearchQuery("");
                            setSearchResults(null);
                          }}
                          className="block px-2 py-1.5 rounded-lg hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                        >
                          {s.title}
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults.memories.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-bold uppercase text-brand-ink">{tr("Memories")}</p>
                      {searchResults.memories.map((m) => (
                        <Link
                          key={m.id}
                          href={m.url}
                          onClick={() => {
                            setPhoneSearchOpen(false);
                            setSearchQuery("");
                            setSearchResults(null);
                          }}
                          className="block px-2 py-1.5 rounded-lg hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                        >
                          {m.title}
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults.events.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-bold uppercase text-brand-ink">{tr("Events")}</p>
                      {searchResults.events.map((ev) => (
                        <Link
                          key={ev.id}
                          href={ev.url}
                          onClick={() => {
                            setPhoneSearchOpen(false);
                            setSearchQuery("");
                            setSearchResults(null);
                          }}
                          className="block px-2 py-1.5 rounded-lg hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                        >
                          {ev.title}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2 sm:gap-3">
        <PreferenceControls compact />

        {/* Live Notifications Shortcut */}
        <Link
          href={`/${familySlug}/notifications`}
          title={t("nav.notifications")}
          aria-label={t("nav.notifications")}
          className="p-2 rounded-lg text-charcoal-600 dark:text-[#A1A1AA] hover:text-charcoal-900 dark:hover:text-[#FAFAFA] hover:bg-ivory-100 dark:hover:bg-[#1C1C22] relative transition-colors"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-gold-600 text-[12px] font-bold text-white flex items-center justify-center ring-2 ring-white dark:ring-[#141417]">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Link>

        {/* User Profile Menu */}
        <div ref={userMenuContainerRef} className="relative">
          <button
            onClick={() => setUserDropdownOpen(!userDropdownOpen)}
            className="flex items-center gap-2.5 py-1 px-2 sm:px-2.5 rounded-full hover:bg-ivory-100 dark:hover:bg-[#1C1C22] transition-colors border border-transparent hover:border-border dark:hover:border-[#2C241D]"
          >
            {me?.profile?.avatar_url ? (
              <img
                src={resolveMediaUrl(me.profile.avatar_url)}
                alt={me.full_name || "User"}
                className="w-8 h-8 rounded-full object-cover border border-border dark:border-[#2D2D34]"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-gold-200 dark:bg-[#362A1D] text-gold-800 dark:text-[#E4BD88] flex items-center justify-center font-bold text-xs">
                {me?.full_name ? initials : <UserIcon className="w-4 h-4" />}
              </div>
            )}
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="text-xs font-semibold text-charcoal-900 dark:text-[#FAFAFA] max-w-[140px] truncate">
                {me?.full_name || t("nav.myAccount")}
              </span>
              <span className="text-[11px] text-charcoal-500 dark:text-[#A1A1AA] inline-flex items-center gap-0.5">
                <span>{t("nav.personalProfile")}</span>
                <ChevronDown className="w-3 h-3" />
              </span>
            </div>
          </button>

          {userDropdownOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white dark:bg-[#141417] rounded-xl shadow-lg border border-border dark:border-[#2D2D34] py-1 z-50">
              <Link
                href="/profile"
                onClick={() => setUserDropdownOpen(false)}
                className="flex items-center px-4 py-2 text-xs text-charcoal-700 dark:text-[#D4D4D8] hover:bg-ivory-50 dark:hover:bg-[#1C1C22] hover:text-charcoal-900 dark:hover:text-[#FAFAFA]"
              >
                <UserIcon className="w-4 h-4 mr-2 text-charcoal-400 dark:text-[#9898A4]" />
                <span>{t("nav.personalProfile")}</span>
              </Link>
              <Link
                href={`/support?family=${encodeURIComponent(familySlug)}`}
                onClick={() => setUserDropdownOpen(false)}
                className="flex items-center px-4 py-2 text-xs text-charcoal-700 dark:text-[#D4D4D8] hover:bg-ivory-50 dark:hover:bg-[#1C1C22] hover:text-charcoal-900 dark:hover:text-[#FAFAFA]"
              >
                <LifeBuoy className="w-4 h-4 mr-2 text-charcoal-400 dark:text-[#9898A4]" />
                <span>{t("nav.support")}</span>
              </Link>
              {!access.loading && access.canManageSettings && (
                <Link
                  href={`/${familySlug}/settings`}
                  onClick={() => setUserDropdownOpen(false)}
                  className="flex items-start px-4 py-2 text-xs text-charcoal-700 dark:text-[#D4D4D8] hover:bg-ivory-50 dark:hover:bg-[#1C1C22] hover:text-charcoal-900 dark:hover:text-[#FAFAFA]"
                >
                  <Settings className="w-4 h-4 mr-2 mt-0.5 text-charcoal-400 dark:text-[#9898A4] shrink-0" />
                  <div className="min-w-0">
                    <span className="block">{t("nav.familySettings")}</span>
                    {access.familyName && (
                      <span className="block text-[11px] text-charcoal-500 dark:text-[#A1A1AA] truncate max-w-[140px]">
                        {access.familyName}
                      </span>
                    )}
                  </div>
                </Link>
              )}
              <div className="border-t border-border dark:border-[#2D2D34] my-1" />
              <button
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
  );
}
