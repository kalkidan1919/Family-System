"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiRequest } from "@/services/api";

const ALLOWED_DURING_MAINTENANCE = [
  "/maintenance",
  "/admin",
  "/login",
  "/forgot-password",
  "/reset-password",
];

export function PlatformStatusGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let active = true;

    async function verifyPlatformAvailability() {
      const currentPath = pathname || "/";
      const isExemptRoute = ALLOWED_DURING_MAINTENANCE.some((prefix) =>
        currentPath.startsWith(prefix)
      );

      const statusRes = await apiRequest("/api/v1/platform-admin/status/");
      if (!active || !statusRes.success || !statusRes.data) return;

      const maintenanceMode = Boolean(statusRes.data.maintenance_mode);
      if (!maintenanceMode) return;
      if (isExemptRoute) return;

      // Allow active Platform Super Admins (is_staff / is_superuser) to bypass maintenance lock
      const hasToken =
        typeof window !== "undefined" && Boolean(localStorage.getItem("kinkeep_access_token"));
      if (hasToken) {
        const meRes = await apiRequest("/api/v1/auth/me");
        const meUser = meRes.data?.user || meRes.data;
        if (
          active &&
          meRes.success &&
          meUser &&
          (meUser.is_staff || meUser.is_superuser)
        ) {
          return;
        }
      }

      if (active) {
        router.replace("/maintenance");
      }
    }

    const win = typeof window !== "undefined" ? (window as any) : null;
    let idleId: number | null = null;
    let timerId: number | null = null;
    if (win && typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(() => verifyPlatformAvailability(), { timeout: 1500 });
    } else if (win) {
      timerId = win.setTimeout(() => verifyPlatformAvailability(), 600);
    }
    return () => {
      active = false;
      if (win && idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (win && timerId !== null) {
        win.clearTimeout(timerId);
      }
    };
  }, [pathname, router]);

  return <>{children}</>;
}
