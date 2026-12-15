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
} from "lucide-react";
import { apiRequest } from "@/services/api";

interface AdminIdentity {
  id: string;
  email: string;
  full_name: string;
  is_staff: boolean;
  is_superuser: boolean;
}

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [authState, setAuthState] = useState<"loading" | "authorized" | "unauthenticated" | "forbidden">("loading");
  const [adminUser, setAdminUser] = useState<AdminIdentity | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);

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
    }

    verifySuperAdmin();
    return () => {
      active = false;
    };
  }, [pathname]);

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
    { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Family Workspaces", href: "/admin/workspaces", icon: Building2 },
    { label: "Subscriptions & Payments", href: "/admin/billing", icon: CreditCard },
    { label: "Support Tickets", href: "/admin/support", icon: HelpCircle },
    { label: "Audit Logs", href: "/admin/audit-logs", icon: ShieldCheck },
    { label: "Settings & Notices", href: "/admin/settings", icon: Settings },
  ];

  const initials = (adminUser?.full_name || adminUser?.email || "SA")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-[#EAE3D6] bg-white px-6 py-3.5 md:px-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-1.5 text-[#736B5E] md:hidden hover:bg-[#FAF8F5]"
              aria-label="Toggle admin menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2B2B2B] text-xs font-serif font-bold text-white">
                K
              </div>
              <span className="font-serif text-base font-bold tracking-tight text-[#2B2B2B]">
                KinKeep
              </span>
              <span className="rounded bg-[#FAF5EE] px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#C18B58]">
                SUPER ADMIN
              </span>
            </div>

            {maintenanceMode && (
              <Link
                href="/admin/settings"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800"
              >
                <Wrench className="h-3 w-3" />
                <span>Maintenance Mode Active</span>
              </Link>
            )}
          </div>

          {/* Search bar & Authenticated Admin Identity */}
          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="relative hidden w-64 lg:block">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search users by email or name..."
                className="w-full rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] py-2 pl-8 pr-3 text-xs text-[#2B2B2B] placeholder-[#A89F91] focus:border-[#C18B58] focus:bg-white focus:outline-none"
              />
            </form>

            <div className="flex items-center gap-2.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C18B58] text-[10px] font-bold text-white">
                {initials}
              </div>
              <div className="text-left hidden sm:block">
                <p className="text-xs font-bold text-[#2B2B2B] leading-none">
                  {adminUser?.full_name || "Administrator"}
                </p>
                <p className="mt-0.5 text-[10px] text-[#736B5E]">
                  {adminUser?.is_superuser ? "Root Superuser" : "Platform Staff"} · {adminUser?.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-xl border border-[#EAE3D6] p-2 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-30 w-64 transform border-r border-[#EAE3D6] bg-white pt-16 transition-transform duration-200 ease-in-out md:static md:translate-x-0 md:pt-0 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-full flex-col justify-between p-4">
            <div className="space-y-6">
              <div>
                <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[#A89F91]">
                  Platform Controls
                </p>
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
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          isActive
                            ? "bg-[#FAF5EE] text-[#C18B58]"
                            : "text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${isActive ? "text-[#C18B58]" : "text-[#736B5E]"}`} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {/* Quick Admin Actions */}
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
                    href="/workspaces"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-lg px-2 py-1 text-[11px] text-[#736B5E] hover:bg-white hover:text-[#2B2B2B]"
                  >
                    Back to Family App &rarr;
                  </Link>
                </div>
              </div>
            </div>

            {/* Privacy Safeguard Notice */}
            <div className="rounded-2xl border border-[#EAE3D6] bg-white p-3 text-[11px] text-[#736B5E] leading-relaxed">
              <div className="flex items-center gap-1.5 font-bold text-[#2B2B2B]">
                <Lock className="h-3.5 w-3.5 text-[#4A7C59]" />
                <span>Privacy Safeguard</span>
              </div>
              <p className="mt-1 text-[10px]">
                Platform-level operational data only. Private family trees, stories, and media vaults remain strictly isolated.
              </p>
            </div>
          </div>
        </aside>

        {/* Main Admin Area */}
        <main className="flex-1 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
