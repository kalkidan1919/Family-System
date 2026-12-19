"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Bell, User as UserIcon, LogOut, Settings, LifeBuoy, Menu } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface WorkspaceTopBarProps {
  familySlug: string;
  familyName?: string;
}

export function WorkspaceTopBar({ familySlug }: WorkspaceTopBarProps) {
  const router = useRouter();
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [me, setMe] = useState<{ full_name?: string; profile?: { avatar_url?: string | null } } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest(`/api/v1/families/by-slug/${familySlug}/notifications/unread-count/`),
      apiRequest("/api/v1/auth/me"),
    ]).then(([uRes, mRes]) => {
      if (!active) return;
      if (uRes.success && uRes.data) {
        setUnreadCount(Number(uRes.data.unread_count || 0));
      }
      if (mRes.success && mRes.data) {
        setMe(mRes.data.user || mRes.data);
      }
    });
    return () => {
      active = false;
    };
  }, [familySlug]);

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
    <header className="h-18 bg-white border-b border-border px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-40">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("kinkeep-toggle-mobile-sidebar"))}
          className="md:hidden p-2 rounded-lg text-charcoal-600 hover:bg-ivory-100"
          aria-label={tr("Toggle navigation menu")}
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Search Input */}
        <div className="w-44 sm:w-80 lg:w-96 relative">
          <Search className="w-4 h-4 text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t("nav.searchPlaceholder")}
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-border text-xs text-charcoal-900 bg-ivory-50/50 focus:outline-none focus:ring-2 focus:ring-gold-500"
          />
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
          className="p-2 rounded-lg text-charcoal-600 hover:text-charcoal-900 hover:bg-ivory-100 relative transition-colors"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-gold-600 text-[9px] font-bold text-white flex items-center justify-center ring-2 ring-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Link>

        {/* User Profile Menu */}
        <div className="relative">
          <button
            onClick={() => setUserDropdownOpen(!userDropdownOpen)}
            className="flex items-center space-x-2 p-1.5 rounded-lg hover:bg-ivory-100 transition-colors"
          >
            {me?.profile?.avatar_url ? (
              <img
                src={me.profile.avatar_url}
                alt={me.full_name || "User"}
                className="w-8 h-8 rounded-full object-cover border border-border"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-gold-200 text-gold-800 flex items-center justify-center font-bold text-xs">
                {me?.full_name ? initials : <UserIcon className="w-4 h-4" />}
              </div>
            )}
            <span className="hidden sm:inline-block text-xs font-semibold text-charcoal-900 max-w-[120px] truncate">
              {me?.full_name || t("nav.myAccount")}
            </span>
          </button>

          {userDropdownOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-border py-1 z-50">
              <Link
                href="/profile"
                onClick={() => setUserDropdownOpen(false)}
                className="flex items-center px-4 py-2 text-xs text-charcoal-700 hover:bg-ivory-50 hover:text-charcoal-900"
              >
                <UserIcon className="w-4 h-4 mr-2 text-charcoal-400" />
                <span>{t("nav.personalProfile")}</span>
              </Link>
              <Link
                href={`/support?family=${encodeURIComponent(familySlug)}`}
                onClick={() => setUserDropdownOpen(false)}
                className="flex items-center px-4 py-2 text-xs text-charcoal-700 hover:bg-ivory-50 hover:text-charcoal-900"
              >
                <LifeBuoy className="w-4 h-4 mr-2 text-charcoal-400" />
                <span>{t("nav.support")}</span>
              </Link>
              {!access.loading && access.canManageSettings && (
                <Link
                  href={`/${familySlug}/settings`}
                  onClick={() => setUserDropdownOpen(false)}
                  className="flex items-start px-4 py-2 text-xs text-charcoal-700 hover:bg-ivory-50 hover:text-charcoal-900"
                >
                  <Settings className="w-4 h-4 mr-2 mt-0.5 text-charcoal-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="block">{t("nav.familySettings")}</span>
                    {access.familyName && (
                      <span className="block text-[10px] text-charcoal-500 truncate max-w-[140px]">
                        {access.familyName}
                      </span>
                    )}
                  </div>
                </Link>
              )}
              <div className="border-t border-border my-1" />
              <button
                onClick={handleLogout}
                className="w-full flex items-center px-4 py-2 text-xs text-red-600 hover:bg-red-50 text-left"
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
