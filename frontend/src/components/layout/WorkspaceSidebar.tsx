"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  GitFork,
  Users,
  Scroll,
  BookOpen,
  Clock,
  Calendar,
  Image as ImageIcon,
  FolderArchive,
  Bell,
  Crown,
  CreditCard,
  Settings,
  User as UserIcon,
  ChevronRight,
  ShieldCheck,
  LifeBuoy,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

interface WorkspaceSidebarProps {
  familySlug: string;
  familyName?: string;
}

export function WorkspaceSidebar({ familySlug, familyName = "Family Workspace" }: WorkspaceSidebarProps) {
  const pathname = usePathname();
  const access = useWorkspaceAccess();
  const { t } = useLanguage();
  const displayFamilyName = access.familyName || familyName;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setCollapsed(localStorage.getItem("kinkeep_sidebar_collapsed") === "true");
    const onToggleMobile = () => setMobileOpen((prev) => !prev);
    window.addEventListener("kinkeep-toggle-mobile-sidebar", onToggleMobile);
    return () => window.removeEventListener("kinkeep-toggle-mobile-sidebar", onToggleMobile);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_sidebar_collapsed", String(next));
      }
      return next;
    });
  };

  const navigation = [
    { name: t("nav.dashboard"), href: `/${familySlug}/dashboard`, icon: LayoutDashboard, visible: true },
    { name: t("nav.familyTree"), href: `/${familySlug}/tree`, icon: GitFork, visible: true },
    { name: t("nav.members"), href: `/${familySlug}/members`, icon: Users, visible: !access.loading && access.canViewMembers },
    { name: t("nav.heritage"), href: `/${familySlug}/heritage`, icon: Scroll, visible: true },
    { name: t("nav.stories"), href: `/${familySlug}/stories`, icon: BookOpen, visible: true },
    { name: t("nav.timeline"), href: `/${familySlug}/timeline`, icon: Clock, visible: true },
    { name: t("nav.events"), href: `/${familySlug}/events`, icon: Calendar, visible: true },
    { name: t("nav.memories"), href: `/${familySlug}/memories`, icon: ImageIcon, visible: true },
    { name: t("nav.albums"), href: `/${familySlug}/albums`, icon: FolderArchive, visible: true },
    { name: t("nav.notifications"), href: `/${familySlug}/notifications`, icon: Bell, visible: true },
    { name: t("nav.legacy"), href: `/${familySlug}/legacy`, icon: Crown, visible: true },
    { name: t("nav.billing"), href: `/${familySlug}/billing`, icon: CreditCard, visible: !access.loading && access.canManageBilling },
    { name: t("nav.support"), href: `/support?family=${encodeURIComponent(familySlug)}`, icon: LifeBuoy, visible: true },
    { name: t("nav.settings"), href: `/${familySlug}/settings`, icon: Settings, visible: !access.loading && access.canManageSettings },
    { name: t("nav.myAccount"), href: "/profile", icon: UserIcon, visible: !access.loading && !access.isOwner },
  ].filter((item) => item.visible);

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 md:static md:z-auto ${
          collapsed ? "w-[74px]" : "w-64"
        } bg-white border-r border-border flex flex-col shrink-0 h-screen overscroll-contain transition-[width,transform] duration-200 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand Header + Collapse Toggle */}
        <div
          className={`h-18 ${
            collapsed ? "px-2 justify-center" : "px-4 justify-between"
          } flex items-center border-b border-border bg-ivory-50/50 shrink-0 gap-2`}
        >
          <Link
            href={`/${familySlug}/dashboard`}
            title="KinKeep"
            className="flex items-center space-x-2.5 min-w-0"
          >
            <div className="w-9 h-9 rounded-full bg-gold-500 flex items-center justify-center text-white font-serif font-bold text-lg shadow-sm shrink-0">
              K
            </div>
            {!collapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-serif font-bold text-lg text-charcoal-900 tracking-tight leading-none truncate">
                  KinKeep
                </span>
                <span className="text-[10px] tracking-wider uppercase text-gold-600 font-medium mt-0.5 truncate">
                  {t("nav.familyWorkspace", "Family Workspace")}
                </span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? t("nav.expandSidebar", "Expand sidebar") : t("nav.collapseSidebar", "Collapse sidebar")}
            aria-label={collapsed ? t("nav.expandSidebar", "Expand sidebar") : t("nav.collapseSidebar", "Collapse sidebar")}
            className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-charcoal-500 hover:text-charcoal-900 hover:bg-ivory-100 transition-colors shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label={t("common.close", "Close")}
            className="md:hidden inline-flex items-center justify-center p-1.5 rounded-lg text-charcoal-500 hover:bg-ivory-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Independently Scrollable Workspace & Navigation Section */}
        <div className="flex-1 overflow-y-auto overscroll-contain pb-4">
          {/* Current Family Badge */}
          {collapsed ? (
            <div className="mx-2 my-3 flex justify-center">
              <Link
                href="/families"
                title={`${displayFamilyName} — ${t("nav.switchFamily")}`}
                className="w-10 h-10 rounded-xl bg-ivory-100 border border-border flex items-center justify-center font-serif font-bold text-sm text-gold-700 hover:border-gold-500 transition-colors"
              >
                {displayFamilyName.charAt(0).toUpperCase()}
              </Link>
            </div>
          ) : (
            <div className="p-4 mx-3 my-3 rounded-xl bg-ivory-100 border border-border">
              <div className="text-[10px] uppercase font-bold tracking-widest text-gold-700">
                {t("nav.activeWorkspace")}
              </div>
              <div className="font-serif font-bold text-sm text-charcoal-900 truncate mt-0.5">
                {displayFamilyName}
              </div>
              {access.subscriptionStatus && (
                <div className="text-[10px] text-charcoal-500 mt-0.5 truncate">
                  {access.subscriptionStatus.plan_name} &middot;{" "}
                  {access.subscriptionStatus.is_active_subscription
                    ? t("common.active", "Active")
                    : access.subscriptionStatus.status}
                </div>
              )}
              <Link
                href="/families"
                className="text-[11px] text-gold-600 hover:text-gold-700 font-medium mt-1 inline-flex items-center"
              >
                {t("nav.switchFamily")} <ChevronRight className="w-3 h-3 ml-0.5" />
              </Link>
            </div>
          )}

          {/* Navigation Links */}
          <nav className={collapsed ? "px-2 space-y-1" : "px-3 space-y-1"}>
            {navigation.map((item) => {
              const isActive = pathname.startsWith(item.href.split("?")[0]);
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  title={item.name}
                  aria-label={item.name}
                  className={`flex items-center ${
                    collapsed ? "justify-center px-2 py-2.5" : "px-3 py-2.5"
                  } rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? "bg-gold-50 text-gold-700 font-semibold shadow-xs"
                      : "text-charcoal-700 hover:bg-ivory-50 hover:text-charcoal-900"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${collapsed ? "" : "mr-3"} ${
                      isActive ? "text-gold-600" : "text-charcoal-400"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.name}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer Security Badge */}
        <div
          className={`p-3 border-t border-border bg-ivory-50/50 shrink-0 ${
            collapsed ? "flex justify-center" : ""
          }`}
          title={t("nav.tenantIsolated")}
        >
          <div className="flex items-center space-x-2 text-[11px] text-charcoal-500">
            <ShieldCheck className="w-4 h-4 text-gold-600 shrink-0" />
            {!collapsed && <span className="truncate">{t("nav.tenantIsolated")}</span>}
          </div>
        </div>
      </aside>
    </>
  );
}
