"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
  Layers,
  Repeat,
  HardDrive,
  Megaphone,
  SlidersHorizontal,
  ChevronRight,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [tooltip, setTooltip] = useState<{ label: string; top: number } | null>(null);
  const [billingTab, setBillingTab] = useState("payments");
  const [openTicketCount, setOpenTicketCount] = useState<number>(0);

  const [globalSearch, setGlobalSearch] = useState("");
  const [authState, setAuthState] = useState<"loading" | "authorized" | "unauthenticated" | "forbidden">("loading");
  const [adminUser, setAdminUser] = useState<AdminIdentity | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<any[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSidebarCollapsed(localStorage.getItem("kinkeep_admin_sidebar_collapsed") === "true");
    const params = new URLSearchParams(window.location.search);
    setBillingTab(params.get("tab") || "payments");
  }, [pathname]);

  // Support Cmd+K / Ctrl+K shortcut for Admin Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleSidebarCollapsed = () => {
    setTooltip(null);
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_admin_sidebar_collapsed", String(next));
      }
      return next;
    });
  };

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

      const [unreadRes, listRes, dashRes] = await Promise.all([
        apiRequest("/api/v1/notifications/unread-count/"),
        apiRequest("/api/v1/notifications/"),
        apiRequest("/api/v1/platform-admin/dashboard/?range=30d"),
      ]);
      if (active) {
        if (unreadRes.success && unreadRes.data) {
          setUnreadCount(Number(unreadRes.data.unread_count || 0));
        }
        if (listRes.success && Array.isArray(listRes.data)) {
          setRecentNotifs(listRes.data.slice(0, 8));
        }
        if (dashRes.success && dashRes.data?.metrics) {
          setOpenTicketCount(Number(dashRes.data.metrics.open_tickets || 0));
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
    if (q.toUpperCase().startsWith("KK-TX") || q.toUpperCase().startsWith("INV-")) {
      router.push(`/admin/billing?tab=payments&search=${encodeURIComponent(q)}`);
      return;
    }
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
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex items-center justify-center p-6 text-[#2B2B2B] dark:text-[#FAFAFA]">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          <p className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Verifying Platform Super Admin authorization...")}
          </p>
        </div>
      </div>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex items-center justify-center p-6 text-[#2B2B2B] dark:text-[#FAFAFA]">
        <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold">
            {tr("Platform Admin Sign-In Required")}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Please sign in with an authorized Platform Administrator account to access KinKeep platform controls.")}
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href={`/login?next=${encodeURIComponent(pathname || "/admin/dashboard")}`}
              className="rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              {tr("Sign In to Admin Console")}
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] px-5 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
            >
              {tr("Back to Home")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authState === "forbidden") {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex items-center justify-center p-6 text-[#2B2B2B] dark:text-[#FAFAFA]">
        <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F2] text-[#9A3B3B]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold">
            {tr("Platform Super Admin Access Denied")}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Signed in as")} <strong>{adminUser?.email}</strong>. {tr("Family Workspace Owners, Family Admins, and members do not have access to platform-wide Super Admin controls.")}
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href="/workspaces"
              className="rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              {tr("Go to My Family Workspaces")}
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] px-5 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
            >
              {tr("Switch Account")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    label: string;
    href: string;
    icon: any;
    badge?: number;
    activeMatch?: (p: string, tab: string) => boolean;
  }> = [
    {
      label: t("admin.dashboard", "Dashboard"),
      href: "/admin/dashboard",
      icon: LayoutDashboard,
      activeMatch: (p) => p === "/admin/dashboard",
    },
    {
      label: t("admin.users", "Users"),
      href: "/admin/users",
      icon: Users,
      activeMatch: (p) => p.startsWith("/admin/users"),
    },
    {
      label: t("admin.workspaces", "Family Workspaces"),
      href: "/admin/workspaces",
      icon: Building2,
      activeMatch: (p) => p.startsWith("/admin/workspaces"),
    },
    {
      label: tr("Plans & Pricing"),
      href: "/admin/billing?tab=plans",
      icon: Layers,
      activeMatch: (p, tab) => p.startsWith("/admin/billing") && tab === "plans",
    },
    {
      label: tr("Subscriptions"),
      href: "/admin/billing?tab=subscriptions",
      icon: Repeat,
      activeMatch: (p, tab) => p.startsWith("/admin/billing") && tab === "subscriptions",
    },
    {
      label: tr("Payments"),
      href: "/admin/billing?tab=payments",
      icon: CreditCard,
      activeMatch: (p, tab) => p.startsWith("/admin/billing") && (tab === "payments" || !tab),
    },
    {
      label: tr("Storage"),
      href: "/admin/billing?tab=storage",
      icon: HardDrive,
      activeMatch: (p, tab) => p.startsWith("/admin/billing") && tab === "storage",
    },
    {
      label: t("admin.support", "Support"),
      href: "/admin/support",
      icon: HelpCircle,
      badge: openTicketCount,
      activeMatch: (p) => p.startsWith("/admin/support"),
    },
    {
      label: tr("Verifications"),
      href: "/admin/verifications",
      icon: ShieldCheck,
      activeMatch: (p) => p.startsWith("/admin/verifications"),
    },
    {
      label: t("admin.auditLogs", "Audit Logs"),
      href: "/admin/audit-logs",
      icon: ShieldCheck,
      activeMatch: (p) => p.startsWith("/admin/audit-logs"),
    },
    {
      label: t("admin.settingsNotices", "Settings"),
      href: "/admin/settings",
      icon: Settings,
      activeMatch: (p) => p.startsWith("/admin/settings"),
    },
  ];

  const breadcrumbSection =
    pathname?.startsWith("/admin/users")
      ? t("admin.users", "Users")
      : pathname?.startsWith("/admin/workspaces")
      ? t("admin.workspaces", "Family Workspaces")
      : pathname?.startsWith("/admin/billing")
      ? tr(
          billingTab === "plans"
            ? "Plans & Pricing"
            : billingTab === "subscriptions"
            ? "Subscriptions"
            : billingTab === "storage"
            ? "Storage"
            : "Payments"
        )
      : pathname?.startsWith("/admin/support")
      ? t("admin.support", "Support")
      : pathname?.startsWith("/admin/audit-logs")
      ? t("admin.auditLogs", "Audit Logs")
      : pathname?.startsWith("/admin/settings")
      ? t("admin.settingsNotices", "Settings")
      : tr("Overview");

  const initials = (adminUser?.full_name || adminUser?.email || "SA")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="h-screen flex overflow-hidden bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
      {/* Collapsed Hover Tooltip */}
      {sidebarCollapsed && tooltip && (
        <div
          style={{ top: `${tooltip.top}px` }}
          className="pointer-events-none fixed left-[84px] z-[60] hidden md:inline-flex -translate-y-1/2 whitespace-nowrap rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#181716] dark:bg-[#242429] px-2.5 py-1.5 text-[11px] font-medium text-white shadow-xl"
        >
          {tooltip.label}
        </div>
      )}

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] md:hidden"
        />
      )}

      {/* Figma-Matched Collapsible Left Sidebar */}
      <aside
        aria-label={tr("Admin Console Navigation")}
        className={`fixed inset-y-0 left-0 z-50 md:relative md:z-20 ${
          sidebarCollapsed ? "w-[76px]" : "w-64"
        } shrink-0 h-screen bg-white dark:bg-[#141417] border-r border-[#EAE3D6] dark:border-[#242429] flex flex-col transition-[width,transform] duration-200 ease-out motion-reduce:transition-none ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand Header matching ui_part3.pdf */}
        <div
          className={`h-16 ${
            sidebarCollapsed ? "px-2 justify-center" : "px-4 justify-between"
          } flex items-center border-b border-[#EAE3D6] dark:border-[#242429] shrink-0`}
        >
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={tr("Expand sidebar")}
              aria-label={tr("Expand sidebar")}
              aria-expanded={false}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#242429] hover:text-[#C18B58] transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <>
              <Link href="/admin/dashboard" className="group flex items-center gap-2.5 min-w-0">
                <KinKeepLogoMark className="w-8 h-8 shrink-0" />
                <div className="min-w-0">
                  <span className="block font-serif text-lg font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] leading-none">
                    KinKeep
                  </span>
                  <span className="block mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-[#C18B58]">
                    {tr("ADMIN CONSOLE")}
                  </span>
                </div>
              </Link>

              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title={tr("Collapse sidebar")}
                aria-label={tr("Collapse sidebar")}
                aria-expanded={true}
                className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#242429] hover:text-[#C18B58] transition-colors"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t("common.cancel", "Close")}
                className="md:hidden inline-flex items-center justify-center p-1.5 rounded-lg text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22]"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Independent Scroll Nav Area */}
        <div className="flex-1 overflow-y-auto overscroll-contain py-4 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div>
              {!sidebarCollapsed && (
                <p className="px-5 mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#A89F91] dark:text-[#71717A]">
                  {tr("PLATFORM")}
                </p>
              )}
              <nav className={sidebarCollapsed ? "px-2 space-y-1" : "px-3 space-y-0.5"}>
                {navItems.map((item) => {
                  const isActive = item.activeMatch
                    ? item.activeMatch(pathname || "", billingTab)
                    : pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        const match = item.href.match(/tab=([a-z]+)/i);
                        if (match?.[1]) setBillingTab(match[1]);
                      }}
                      onMouseEnter={(e) => {
                        if (!sidebarCollapsed) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        setTooltip({ label: item.label, top: rect.top + rect.height / 2 });
                      }}
                      onMouseLeave={() => setTooltip(null)}
                      title={sidebarCollapsed ? item.label : undefined}
                      aria-label={item.label}
                      className={`group/nav relative flex items-center ${
                        sidebarCollapsed ? "justify-center w-11 h-10 mx-auto" : "justify-between px-3 py-2"
                      } rounded-xl text-xs font-medium transition-all duration-150 ${
                        isActive
                          ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88] font-semibold border border-[#EADBC8] dark:border-[#3A2F22]"
                          : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? "text-[#C18B58]" : "text-[#8A8174] dark:text-[#71717A] group-hover/nav:text-[#C18B58]"
                          }`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && typeof item.badge === "number" && item.badge > 0 && (
                        <span className="rounded-full bg-[#FAF5EE] dark:bg-[#242429] border border-[#EAE3D6] dark:border-[#34343C] px-2 py-0.5 text-[10px] font-mono font-semibold text-[#736B5E] dark:text-[#D4D4DC]">
                          {String(item.badge).padStart(2, "0")}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* QUICK ACTIONS matching ui_part3.pdf */}
            {!sidebarCollapsed && (
              <div className="px-3">
                <p className="px-2 mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#A89F91] dark:text-[#71717A]">
                  {tr("QUICK ACTIONS")}
                </p>
                <div className="space-y-2">
                  <Link
                    href="/admin/settings#notices"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5]/70 dark:bg-[#1A1A1F] px-3 py-2 text-xs font-medium text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58] transition-colors"
                  >
                    <Megaphone className="w-3.5 h-3.5 text-[#C18B58] shrink-0" />
                    <span className="truncate">{tr("Send announcement")}</span>
                  </Link>
                  <Link
                    href="/admin/billing?tab=plans"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setBillingTab("plans");
                    }}
                    className="flex items-center gap-2.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5]/70 dark:bg-[#1A1A1F] px-3 py-2 text-xs font-medium text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58] transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#C18B58] shrink-0" />
                    <span className="truncate">{tr("Manage plans")}</span>
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Restricted Admin Callout matching ui_part3.pdf */}
          <div className={sidebarCollapsed ? "px-2 flex justify-center" : "px-3 space-y-2.5"}>
            {sidebarCollapsed ? (
              <div
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTooltip({ label: tr("Restricted admin access"), top: rect.top + rect.height / 2 });
                }}
                onMouseLeave={() => setTooltip(null)}
                className="w-10 h-10 rounded-xl bg-[#FAF5EE] dark:bg-[#221C16] border border-[#EADBC8] dark:border-[#3A2F22] flex items-center justify-center"
              >
                <ShieldCheck className="w-4 h-4 text-[#C18B58]" />
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-[#EADBC8] dark:border-[#3A2F22] bg-[#FAF5EE]/90 dark:bg-[#221C16] p-3.5 text-[11px] leading-relaxed">
                  <div className="flex items-center gap-1.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#C18B58] shrink-0" />
                    <span>{tr("Restricted admin access")}</span>
                  </div>
                  <p className="mt-1 text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("All administrative actions are recorded in audit logs.")}
                  </p>
                </div>
                <p className="px-1 text-[10px] text-[#A89F91] dark:text-[#71717A] font-medium">
                  KinKeep Admin · v2.8
                </p>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Stage with Fixed Top Bar & Independent Scroll */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-16 shrink-0 z-30 border-b border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          {/* Left: Mobile toggle + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] md:hidden hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              aria-label={tr("Toggle admin menu")}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <span>{tr("Platform")}</span>
              <span className="text-[#D5C9B8] dark:text-[#34343C]">/</span>
              <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{breadcrumbSection}</span>
            </div>

            {maintenanceMode && (
              <Link
                href="/admin/settings"
                className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800"
              >
                <Wrench className="h-3 w-3 shrink-0" />
                <span>{t("admin.maintenanceBanner")}</span>
              </Link>
            )}
          </div>

          {/* Center Search Bar matching ui_part3.pdf (⌘ K) */}
          <form onSubmit={handleGlobalSearch} className="relative flex-1 max-w-md hidden md:block">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A89F91]" />
            <input
              ref={searchInputRef}
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={tr("Search users, workspaces, invoices...")}
              className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#101013] py-2 pl-9 pr-12 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] focus:border-[#C18B58] focus:bg-white dark:focus:bg-[#141417] focus:outline-none"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[#EAE3D6] dark:border-[#34343C] bg-white dark:bg-[#1C1C22] px-1.5 py-0.5 text-[10px] font-mono text-[#A89F91]">
              ⌘ K
            </span>
          </form>

          {/* Right Controls: Theme/Language, Notification Bell, Admin Profile Pill */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <PreferenceControls compact />

            {/* Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                title={t("nav.notifications")}
                aria-label={t("nav.notifications")}
                className="relative rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2 text-[#736B5E] dark:text-[#A1A1AA] hover:border-[#C18B58]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C18B58] px-1 text-[9px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#EAE3D6] dark:border-[#242429] px-4 py-2.5">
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
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                    {recentNotifs.length === 0 ? (
                      <p className="p-4 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">{t("notif.empty")}</p>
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
                          className={`w-full text-left px-4 py-3 text-xs hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] ${
                            !n.is_read ? "bg-[#FAF5EE]/70 dark:bg-[#221C16]" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[10px] uppercase tracking-wider text-[#C18B58]">
                              {n.category}
                            </span>
                            {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#C18B58]" />}
                          </div>
                          <p className="mt-0.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] line-clamp-1">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-[#736B5E] dark:text-[#A1A1AA] line-clamp-2">{n.description}</p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[#EAE3D6] dark:border-[#242429] px-4 py-2 text-center bg-[#FAF8F5] dark:bg-[#1A1A1F]">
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

            {/* Admin Identity Pill + Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-2.5 py-1.5 hover:border-[#C18B58] transition-colors"
              >
                {adminUser?.profile?.avatar_url ? (
                  <img
                    src={resolveMediaUrl(adminUser.profile.avatar_url)}
                    alt={adminUser.full_name || "Super Admin"}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EADBC8] dark:border-[#3A2F22] text-[10px] font-bold text-[#9C6635] dark:text-[#E4BD88]">
                    {initials}
                  </div>
                )}
                <div className="text-left hidden sm:block">
                  <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] leading-none">
                    {adminUser?.full_name || tr("Super Admin")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#736B5E] dark:text-[#A1A1AA]">
                    {adminUser?.is_superuser ? tr("Platform administrator") : tr("Platform Staff")}
                  </p>
                </div>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-xl z-50 py-1.5 text-xs">
                  <div className="px-3.5 py-2 border-b border-[#F2ECE1] dark:border-[#242429]">
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                      {adminUser?.full_name || "Super Admin"}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] truncate">{adminUser?.email}</p>
                  </div>
                  <Link
                    href="/profile"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center justify-between px-3.5 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                  >
                    <span>{t("nav.personalProfile", "My Account")}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#A89F91]" />
                  </Link>
                  <Link
                    href="/admin/audit-logs"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center justify-between px-3.5 py-2 text-[#2B2B2B] dark:text-[#E4E4E7] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                  >
                    <span>{tr("Review Audit Logs")}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#A89F91]" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-[#9A3B3B] hover:bg-[#FDF2F2] dark:hover:bg-red-950/30 font-medium border-t border-[#F2ECE1] dark:border-[#242429] mt-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{tr("Sign Out (Use Family Account)")}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Admin Main Workspace */}
        <main className="flex-1 overflow-y-auto overscroll-contain min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
