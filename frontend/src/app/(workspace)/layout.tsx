"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ShieldAlert, LogOut, ArrowRight } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface GuardUser {
  email?: string;
  is_staff?: boolean;
  is_superuser?: boolean;
}

export default function WorkspaceGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const { tr } = useLanguage();
  const allowAdminAccountRoute = pathname === "/profile" || pathname === "/notifications";
  const [blockedAdmin, setBlockedAdmin] = useState<GuardUser | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("kinkeep_user");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as GuardUser;
      if (parsed?.is_staff || parsed?.is_superuser) {
        return parsed;
      }
    } catch {
      // Ignore malformed storage data
    }
    return null;
  });

  useEffect(() => {
    let active = true;

    async function checkWorkspaceEligibility() {
      const meRes = await apiRequest<{ user?: GuardUser } & GuardUser>("/api/v1/auth/me");
      if (!active || !meRes.success || !meRes.data) return;
      const user = (meRes.data.user || meRes.data) as GuardUser;
      if (user?.is_staff || user?.is_superuser) {
        setBlockedAdmin(user);
      } else {
        setBlockedAdmin(null);
      }
    }

    checkWorkspaceEligibility();
    const onAuthChanged = () => {
      checkWorkspaceEligibility();
    };
    window.addEventListener("kinkeep-auth-changed", onAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("kinkeep-auth-changed", onAuthChanged);
    };
  }, []);

  const handleSignOutToUserAccount = async () => {
    const refreshToken =
      typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : null;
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

  if (blockedAdmin && !allowAdminAccountRoute) {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex items-center justify-center p-6 text-[#2B2B2B] dark:text-[#FAFAFA]">
        <div className="max-w-md w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Platform Super Admin Account")}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Signed in as")} <strong>{blockedAdmin.email || tr("Super Admin")}</strong>.{" "}
            {tr("Platform Super Admin accounts are strictly for platform administration and cannot create, join, or access Family Spaces. To use a Family Space, sign out and register or log in as a regular user.")}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              <span>{tr("Return to Super Admin Dashboard")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleSignOutToUserAccount}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#34343C] px-5 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{tr("Sign Out & Use Normal User Account")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
