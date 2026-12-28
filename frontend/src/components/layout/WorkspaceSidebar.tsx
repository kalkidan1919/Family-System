"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  GitFork,
  Users,
  MessageSquare,
  Scroll,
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
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  LifeBuoy,
  X,
} from "lucide-react";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { resolveMediaUrl } from "@/services/api";

interface WorkspaceSidebarProps {
  familySlug: string;
  familyName?: string;
}

export function WorkspaceSidebar({ familySlug, familyName = "Family Workspace" }: WorkspaceSidebarProps) {
  const pathname = usePathname();
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();
  const displayFamilyName = access.familyName || familyName;
  const coverUrl = resolveMediaUrl(access.coverImageUrl);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tooltip, setTooltip] = useState<{ label: string; top: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setCollapsed(localStorage.getItem("kinkeep_sidebar_collapsed") === "true");
    const onToggleMobile = () => setMobileOpen((prev) => !prev);
    window.addEventListener("kinkeep-toggle-mobile-sidebar", onToggleMobile);
    return () => window.removeEventListener("kinkeep-toggle-mobile-sidebar", onToggleMobile);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setTooltip(null);
  }, [pathname]);

  const toggleCollapsed = () => {
    setTooltip(null);
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_sidebar_collapsed", String(next));
      }
      return next;
    });
  };

  const primaryNav = [
    { name: t("nav.dashboard"), href: `/${familySlug}/dashboard`, icon: LayoutDashboard, visible: true },
    { name: t("nav.familyTree"), href: `/${familySlug}/tree`, icon: GitFork, visible: true },
    { name: t("nav.members"), href: `/${familySlug}/members`, icon: Users, visible: !access.loading && access.canViewMembers },
    { name: tr("Family Chat"), href: `/${familySlug}/chat`, icon: MessageSquare, visible: true },
    {
      name: tr("Heritage & Stories"),
      href: `/${familySlug}/heritage`,
      matchPrefixes: [`/${familySlug}/heritage`, `/${familySlug}/stories`],
      icon: Scroll,
      visible: true,
    },
    { name: t("nav.timeline"), href: `/${familySlug}/timeline`, icon: Clock, visible: true },
    { name: t("nav.events"), href: `/${familySlug}/events`, icon: Calendar, visible: true },
    { name: t("nav.memories"), href: `/${familySlug}/memories`, icon: ImageIcon, visible: true },
    { name: t("nav.albums"), href: `/${familySlug}/albums`, icon: FolderArchive, visible: true },
  ].filter((item) => item.visible);

  const secondaryNav = [
    { name: t("nav.notifications"), href: `/${familySlug}/notifications`, icon: Bell, visible: true },
    { name: t("nav.legacy"), href: `/${familySlug}/legacy`, icon: Crown, visible: true },
    { name: t("nav.billing"), href: `/${familySlug}/billing`, icon: CreditCard, visible: !access.loading && access.canManageBilling },
    { name: t("nav.support"), href: `/support?family=${encodeURIComponent(familySlug)}`, icon: LifeBuoy, visible: true },
    { name: t("nav.settings"), href: `/${familySlug}/settings`, icon: Settings, visible: !access.loading && access.canManageSettings },
    { name: t("nav.myAccount"), href: "/profile", icon: UserIcon, visible: !access.loading && !access.isOwner },
  ].filter((item) => item.visible);

  const renderNavItem = (item: { name: string; href: string; matchPrefixes?: string[]; icon: any }) => {
    const isActive = item.matchPrefixes
      ? item.matchPrefixes.some((p) => pathname.startsWith(p))
      : pathname.startsWith(item.href.split("?")[0]);
    const Icon = item.icon;

    return (
      <Link
        key={item.name}
        href={item.href}
        title={collapsed ? item.name : undefined}
        aria-label={item.name}
        onMouseEnter={(e) => {
          if (!collapsed) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setTooltip({ label: item.name, top: rect.top + rect.height / 2 });
        }}
        onMouseLeave={() => setTooltip(null)}
        className={`group/nav relative flex items-center ${
          collapsed ? "justify-center w-11 h-10 mx-auto" : "gap-3 px-3 py-2.5"
        } rounded-xl text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
          isActive
            ? "bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88] font-semibold border border-[#EADBC8] dark:border-[#3A2F22] shadow-xs"
            : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] border border-transparent"
        }`}
      >
        {isActive && !collapsed && (
          <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#C18B58]" />
        )}
        <Icon
          className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover/nav:scale-105 ${
            isActive
              ? "text-[#C18B58] dark:text-[#E4BD88]"
              : "text-[#8A8174] dark:text-[#71717A] group-hover/nav:text-[#C18B58]"
          }`}
        />
        {!collapsed && <span className="truncate">{item.name}</span>}
      </Link>
    );
  };

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] md:hidden"
        />
      )}

      {/* Pixel-accurate floating tooltip in collapsed mode outside scroll clipping */}
      {collapsed && tooltip && (
        <div
          style={{ top: `${tooltip.top}px` }}
          className="pointer-events-none fixed left-[84px] z-[60] hidden md:inline-flex -translate-y-1/2 whitespace-nowrap rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#181716] dark:bg-[#242429] px-2.5 py-1.5 text-[11px] font-medium text-white shadow-xl"
        >
          {tooltip.label}
        </div>
      )}

      <aside
        aria-label={t("nav.familyWorkspace", "Family Workspace Navigation")}
        className={`fixed inset-y-0 left-0 z-50 md:relative md:z-20 ${
          collapsed ? "w-[76px]" : "w-64"
        } bg-white dark:bg-[#141417] border-r border-[#EAE3D6] dark:border-[#242429] flex flex-col shrink-0 h-screen transition-[width,transform] duration-200 ease-out motion-reduce:transition-none ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Brand Header + Integrated Collapse Toggle */}
        <div
          className={`h-16 ${
            collapsed ? "px-2 justify-center" : "px-4 justify-between"
          } flex items-center border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5]/75 dark:bg-[#18181D] shrink-0`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={tr("Expand sidebar")}
              aria-label={tr("Expand sidebar")}
              aria-expanded={false}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#242429] hover:text-[#C18B58] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <>
              <Link
                href={`/${familySlug}/dashboard`}
                title={t("app.name", "KinKeep")}
                className="group flex items-center gap-2.5 min-w-0"
              >
                <KinKeepLogoMark className="w-9 h-9 shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="font-serif font-bold text-lg text-[#2B2B2B] dark:text-[#FAFAFA] tracking-tight leading-none truncate">
                    KinKeep
                  </span>
                  <span className="text-[10px] tracking-wider uppercase text-[#C18B58] dark:text-[#E4BD88] font-medium mt-0.5 truncate">
                    {t("nav.familyWorkspace", "Family Workspace")}
                  </span>
                </div>
              </Link>

              <button
                type="button"
                onClick={toggleCollapsed}
                title={tr("Collapse sidebar")}
                aria-label={tr("Collapse sidebar")}
                aria-expanded={true}
                className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#242429] hover:text-[#C18B58] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={t("common.cancel", "Close")}
                className="md:hidden inline-flex items-center justify-center p-1.5 rounded-lg text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22]"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Independently Scrollable Workspace & Navigation Section */}
        <div className="flex-1 overflow-y-auto overscroll-contain py-3 space-y-3">
          {/* Active Family Workspace Card */}
          {collapsed ? (
            <div className="px-2 flex justify-center">
              <Link
                href="/families"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTooltip({ label: `${displayFamilyName} — ${t("nav.switchFamily")}`, top: rect.top + rect.height / 2 });
                }}
                onMouseLeave={() => setTooltip(null)}
                aria-label={`${displayFamilyName} — ${t("nav.switchFamily")}`}
                className="w-11 h-11 rounded-xl overflow-hidden bg-[#FAF5EE] dark:bg-[#1C1C22] border border-[#EAE3D6] dark:border-[#34343C] flex items-center justify-center font-serif font-bold text-sm text-[#9C6635] dark:text-[#E4BD88] hover:border-[#C18B58] transition-all shadow-xs"
              >
                {coverUrl ? (
                  <img src={coverUrl} alt={displayFamilyName} className="w-full h-full object-cover" />
                ) : (
                  displayFamilyName.charAt(0).toUpperCase()
                )}
              </Link>
            </div>
          ) : (
            <div className="mx-3 p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2A2A32] space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#3A2F22] flex items-center justify-center font-serif font-bold text-sm text-[#C18B58] shrink-0">
                  {coverUrl ? (
                    <img src={coverUrl} alt={displayFamilyName} className="w-full h-full object-cover" />
                  ) : (
                    displayFamilyName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[9px] uppercase font-bold tracking-widest text-[#C18B58] dark:text-[#E4BD88]">
                    {t("nav.activeWorkspace")}
                  </div>
                  <div className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                    {displayFamilyName}
                  </div>
                </div>
              </div>
              {access.subscriptionStatus && (
                <div className="text-[10px] text-[#736B5E] dark:text-[#A1A1AA] truncate">
                  {tr(access.subscriptionStatus.plan_name)} &middot;{" "}
                  {access.subscriptionStatus.is_active_subscription
                    ? t("common.active", "Active")
                    : tr(access.subscriptionStatus.status)}
                </div>
              )}
              <Link
                href="/families"
                className="text-[11px] text-[#C18B58] hover:underline font-semibold inline-flex items-center"
              >
                {t("nav.switchFamily")} <ChevronRight className="w-3 h-3 ml-0.5" />
              </Link>
            </div>
          )}

          {/* Primary Navigation */}
          <nav className={collapsed ? "px-2 space-y-1" : "px-3 space-y-1"}>
            {primaryNav.map(renderNavItem)}
          </nav>

          {/* Subtle Divider */}
          <div className="mx-3 border-t border-[#EAE3D6] dark:border-[#242429]" />

          {/* Secondary / Governance Navigation */}
          <nav className={collapsed ? "px-2 space-y-1" : "px-3 space-y-1"}>
            {secondaryNav.map(renderNavItem)}
          </nav>
        </div>

        {/* Footer Security Badge */}
        <div
          className={`p-3 border-t border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5]/75 dark:bg-[#18181D] shrink-0 ${
            collapsed ? "flex justify-center" : ""
          }`}
          title={t("nav.tenantIsolated")}
        >
          <div className="flex items-center space-x-2 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
            <ShieldCheck className="w-4 h-4 text-[#C18B58] shrink-0" />
            {!collapsed && <span className="truncate">{t("nav.tenantIsolated")}</span>}
          </div>
        </div>
      </aside>
    </>
  );
}
