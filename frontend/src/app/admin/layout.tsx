"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  CreditCard,
  HelpCircle,
  ShieldCheck,
  Settings,
  Search,
  Lock,
  Menu,
  X,
  Loader2,
  ShieldAlert,
  Wrench,
  LogOut,
  Bell,
  CheckCheck,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface AdminIdentity {
  id: string;
  email: string;
  full_name: string;
  is_staff: boolean;
  is_superuser: boolean;
  profile?: {
    avatar_url?: string | null;
  };
}

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, tr } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSidebarCollapsed(localStorage.getItem("kinkeep_admin_sidebar_collapsed") === "true");
    }
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_admin_sidebar_collapsed", String(next));
      }
      return next;
    });
  };
  const [globalSearch, setGlobalSearch] = useState("");
  const [authState, setAuthState] = useState<"loading" | "authorized" | "unauthenticated" | "forbidden">("loading");
  const [adminUser, setAdminUser] = useState<AdminIdentity | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<any[]>([]);

  useEffect(() => {
    let active = true;

    async function verifySuperAdmin() {
      setAuthState("loading");
      const [meRes, statusRes] = await Promise.all([
        apiRequest<{ user?: AdminIdentity } & Partial<AdminIdentity>>("/api/v1/auth/me"),
        apiRequest("/api/v1/platform-admin/status/"),
      ]);

      if (!active) return;

      if (statusRes.success && statusRes.data) {
        setMaintenanceMode(Boolean(statusRes.data.maintenance_mode));
      }

      const currentUser: AdminIdentity | null =
        meRes.success && meRes.data ? ((meRes.data.user || meRes.data) as AdminIdentity) : null;

      if (!currentUser || !currentUser.email) {
        setAuthState("unauthenticated");
        return;
      }

      if (!currentUser.is_staff && !currentUser.is_superuser) {
        setAdminUser(currentUser);
        setAuthState("forbidden");
        return;
      }

      setAdminUser(currentUser);
      setAuthState("authorized");

      const [unreadRes, listRes] = await Promise.all([
        apiRequest("/api/v1/notifications/unread-count/"),
        apiRequest("/api/v1/notifications/"),
      ]);
      if (active) {
        if (unreadRes.success && unreadRes.data) {
          setUnreadCount(Number(unreadRes.data.unread_count || 0));
        }
        if (listRes.success && Array.isArray(listRes.data)) {
          setRecentNotifs(listRes.data.slice(0, 8));
        }
      }
    }

    verifySuperAdmin();
    const onRefresh = () => void verifySuperAdmin();
    if (typeof window !== "undefined") {
      window.addEventListener("kinkeep-notifications-changed", onRefresh);
      window.addEventListener("kinkeep-auth-changed", onRefresh);
    }
    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("kinkeep-notifications-changed", onRefresh);
        window.removeEventListener("kinkeep-auth-changed", onRefresh);
      }
    };
  }, [pathname]);

  const handleMarkNotifRead = async (notifId?: string) => {
    await apiRequest("/api/v1/notifications/mark-read/", {
      method: "POST",
      body: JSON.stringify(notifId ? { notification_id: notifId } : {}),
    });
    if (notifId) {
      setRecentNotifs((prev) => prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } else {
      setRecentNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    }
  };

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    router.push(`/admin/users?search=${encodeURIComponent(q)}`);
  };

  const handleSignOut = async () => {
    const refreshToken = typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : null;
    await apiRequest("/api/v1/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (typeof window !== "undefined") {
      localStorage.removeItem("kinkeep_access_token");
      localStorage.removeItem("kinkeep_refresh_token");
      localStorage.removeItem("kinkeep_user");
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
    }
    router.push("/login");
  };

  if (authState === "loading") {
    return (
      <div className="min-h-screen bg-[#F6F1E9] flex items-center justify-center p-6 text-[#2B2B2B]">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          <p className="text-xs font-medium text-[#736B5E]">
            Verifying Platform Super Admin authorization...
          </p>
        </div>
      </div>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <div className="min-h-screen bg-[#F6F1E9] flex items-center justify-center p-6 text-[#2B2B2B]">
        <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF5EE] text-[#C18B58]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B]">
            Platform Admin Sign-In Required
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#736B5E]">
            Please sign in with an authorized Platform Administrator account to access KinKeep platform controls.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href={`/login?next=${encodeURIComponent(pathname || "/admin/dashboard")}`}
              className="rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              Sign In to Admin Console
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[#EAE3D6] px-5 py-2.5 text-xs font-semibold text-[#736B5E] hover:bg-[#FAF8F5]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authState === "forbidden") {
    return (
      <div className="min-h-screen bg-[#F6F1E9] flex items-center justify-center p-6 text-[#2B2B2B]">
        <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F2] text-[#9A3B3B]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B]">
            Platform Super Admin Access Denied
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#736B5E]">
            Signed in as <strong>{adminUser?.email}</strong>. Family Workspace Owners, Family Admins, and members do not have access to platform-wide Super Admin controls.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href="/workspaces"
              className="rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              Go to My Family Workspaces
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl border border-[#EAE3D6] px-5 py-2.5 text-xs font-semibold text-[#736B5E] hover:bg-[#FAF8F5]"
            >
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems = [
    { label: t("admin.dashboard"), href: "/admin/dashboard", icon: LayoutDashboard },
    { label: t("admin.users"), href: "/admin/users", icon: Users },
    { label: t("admin.workspaces"), href: "/admin/workspaces", icon: Building2 },
    { label: t("admin.billing"), href: "/admin/billing", icon: CreditCard },
    { label: t("admin.support"), href: "/admin/support", icon: HelpCircle },
    { label: t("admin.auditLogs"), href: "/admin/audit-logs", icon: ShieldCheck },
    { label: t("admin.settingsNotices"), href: "/admin/settings", icon: Settings },
  ];

  const initials = (adminUser?.full_name || adminUser?.email || "SA")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F6F1E9] text-[#2B2B2B]">
      {/* Fixed Top Header */}
      <header className="shrink-0 z-40 border-b border-[#EAE3D6] bg-white px-4 py-3 md:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-1.5 text-[#736B5E] md:hidden hover:bg-[#FAF8F5]"
              aria-label={tr("Toggle admin menu")}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2B2B2B] text-xs font-serif font-bold text-white">
                K
              </div>
              <span className="font-serif text-base font-bold tracking-tight text-[#2B2B2B]">
                KinKeep
              </span>
              <span className="hidden sm:inline rounded bg-[#FAF5EE] px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#C18B58]">
                {t("admin.badge")}
              </span>
            </div>

            {maintenanceMode && (
              <Link
                href="/admin/settings"
                className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800"
              >
                <Wrench className="h-3 w-3 shrink-0" />
                <span>{t("admin.maintenanceBanner")}</span>
              </Link>
            )}
          </div>

          {/* Search bar, Preferences, Notifications & Authenticated Admin Identity */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <form onSubmit={handleGlobalSearch} className="relative hidden w-56 xl:w-64 lg:block">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t("admin.searchUsers")}
                className="w-full rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] py-2 pl-8 pr-3 text-xs text-[#2B2B2B] placeholder-[#A89F91] focus:border-[#C18B58] focus:bg-white focus:outline-none"
              />
            </form>

            <PreferenceControls compact />

            {/* Super Admin Live Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                title={t("nav.notifications")}
                aria-label={t("nav.notifications")}
                className="relative rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] p-2 text-[#736B5E] hover:border-[#C18B58]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C18B58] px-1 text-[9px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[#EAE3D6] bg-white shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#EAE3D6] px-4 py-2.5">
                    <span className="text-xs font-bold">{t("notif.title")} ({unreadCount})</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleMarkNotifRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C18B58] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        <span>{t("notif.markAllRead")}</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EAE3D6]">
                    {recentNotifs.length === 0 ? (
                      <p className="p-4 text-center text-xs text-[#736B5E]">{t("notif.empty")}</p>
                    ) : (
                      recentNotifs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.is_read) await handleMarkNotifRead(n.id);
                            setNotifOpen(false);
                            if (n.action_url) router.push(n.action_url);
                          }}
                          className={`w-full text-left px-4 py-3 text-xs hover:bg-[#FAF8F5] ${
                            !n.is_read ? "bg-[#FAF5EE]/70" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[10px] uppercase tracking-wider text-[#C18B58]">{n.category}</span>
                            {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#C18B58]" />}
                          </div>
                          <p className="mt-0.5 font-semibold text-[#2B2B2B] line-clamp-1">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-[#736B5E] line-clamp-2">{n.description}</p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[#EAE3D6] px-4 py-2 text-center bg-[#FAF8F5]">
                    <Link
                      href="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] font-semibold text-[#C18B58] hover:underline"
                    >
                      {t("common.viewDetails")} →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <Link
              href="/profile"
              title={t("nav.personalProfile")}
              className="flex items-center gap-2 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1.5 hover:border-[#C18B58] transition-colors"
            >
              {adminUser?.profile?.avatar_url ? (
                <img
                  src={resolveMediaUrl(adminUser.profile.avatar_url)}
                  alt={adminUser.full_name || "Admin"}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C18B58] text-[10px] font-bold text-white">
                  {initials}
                </div>
              )}
              <div className="text-left hidden sm:block">
                <p className="text-xs font-bold text-[#2B2B2B] leading-none">
                  {adminUser?.full_name || "Administrator"}
                </p>
                <p className="mt-0.5 text-[10px] text-[#736B5E]">
                  {adminUser?.is_superuser ? "Root Superuser" : "Platform Staff"} · {adminUser?.email}
                </p>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              title={t("common.signOut")}
              className="rounded-xl border border-[#EAE3D6] p-2 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-20 bg-black/40 md:hidden"
          />
        )}
        {/* Fixed / Collapsible / Independently Scrollable Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 top-[57px] md:top-0 z-30 ${
            sidebarCollapsed ? "md:w-[74px]" : "w-64"
          } w-64 shrink-0 transform border-r border-[#EAE3D6] bg-white transition-[width,transform] duration-200 ease-in-out md:static md:h-full md:translate-x-0 overflow-y-auto overscroll-contain ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className={`flex h-full flex-col justify-between ${sidebarCollapsed ? "p-2.5" : "p-4"}`}>
            <div className="space-y-6">
              <div>
                <div className={`flex items-center ${sidebarCollapsed ? "justify-center" : "justify-between px-3"}`}>
                  {!sidebarCollapsed && (
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A89F91]">
                      Platform Controls
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={toggleSidebarCollapsed}
                    title={sidebarCollapsed ? t("nav.expandSidebar", "Expand sidebar") : t("nav.collapseSidebar", "Collapse sidebar")}
                    className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
                  >
                    {sidebarCollapsed ? (
                      <PanelLeftOpen className="h-4 w-4" />
                    ) : (
                      <PanelLeftClose className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <nav className="mt-2 space-y-1">
                  {navItems.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (item.href !== "/admin/dashboard" && (pathname || "").startsWith(item.href));
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={item.label}
                        aria-label={item.label}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center ${
                          sidebarCollapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2"
                        } rounded-xl text-xs font-semibold transition ${
                          isActive
                            ? "bg-[#FAF5EE] text-[#C18B58]"
                            : "text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-[#C18B58]" : "text-[#736B5E]"}`} />
                        {!sidebarCollapsed && <span>{item.label}</span>}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {/* Quick Admin Actions */}
              {!sidebarCollapsed && (
                <div className="rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-3 text-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#C18B58]">
                    Quick Navigation
                  </p>
                  <div className="mt-2 space-y-1">
                    <Link
                      href="/admin/settings#notices"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg px-2 py-1 text-[11px] text-[#736B5E] hover:bg-white hover:text-[#2B2B2B]"
                    >
                      Manage Platform Notices
                    </Link>
                    <Link
                      href="/admin/billing?tab=payments"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg px-2 py-1 text-[11px] text-[#736B5E] hover:bg-white hover:text-[#2B2B2B]"
                    >
                      Reconcile Pending Payments
                    </Link>
                    <Link
                      href="/admin/audit-logs"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg px-2 py-1 text-[11px] text-[#736B5E] hover:bg-white hover:text-[#2B2B2B]"
                    >
                      {tr("Review Audit Logs")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        handleSignOut();
                      }}
                      className="w-full text-left rounded-lg px-2 py-1 text-[11px] font-medium text-[#9A3B3B] hover:bg-white"
                    >
                      {tr("Sign Out (Use Family Account)")} &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Privacy Safeguard Notice */}
            {sidebarCollapsed ? (
              <div className="flex justify-center py-2" title={tr("Privacy Safeguard")}>
                <Lock className="h-4 w-4 text-[#4A7C59]" />
              </div>
            ) : (
              <div className="rounded-2xl border border-[#EAE3D6] bg-white p-3 text-[11px] text-[#736B5E] leading-relaxed">
                <div className="flex items-center gap-1.5 font-bold text-[#2B2B2B]">
                  <Lock className="h-3.5 w-3.5 text-[#4A7C59]" />
                  <span>{tr("Privacy Safeguard")}</span>
                </div>
                <p className="mt-1 text-[10px]">
                  {tr("Platform-level operational data only. Private family trees, stories, and media vaults remain strictly isolated.")}
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Independently Scrollable Main Admin Area */}
        <main className="flex-1 h-full overflow-y-auto overflow-x-hidden overscroll-contain">{children}</main>
      </div>
    </div>
  );
}
