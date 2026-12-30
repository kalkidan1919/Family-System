"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Wrench, Clock, ArrowRight, ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { HeritageBackdrop } from "@/components/common/HeritageBackdrop";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { PreferenceControls } from "@/components/common/PreferenceControls";

export default function MaintenancePage() {
  const router = useRouter();
  const { tr } = useLanguage();
  const [message, setMessage] = useState(
    "Adera is currently undergoing scheduled platform maintenance. Your family archive is safe and access will resume shortly."
  );
  const [maintenanceActive, setMaintenanceActive] = useState(true);
  const [notices, setNotices] = useState<any[]>([]);

  useEffect(() => {
    async function loadStatus() {
      const res = await apiRequest("/api/v1/platform-admin/status/");
      if (res.success && res.data) {
        setMaintenanceActive(Boolean(res.data.maintenance_mode));
        if (res.data.maintenance_message) {
          setMessage(res.data.maintenance_message);
        }
        if (Array.isArray(res.data.active_notices)) {
          setNotices(res.data.active_notices);
        }
      }
    }
    loadStatus();
  }, []);

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] text-[#2B2B2B] dark:bg-[#0B0B0D] dark:text-[#FAFAFA]">
      <HeritageBackdrop />

      <header className="relative z-20 shrink-0 border-b border-[#EAE3D6]/90 bg-white/90 px-4 py-2.5 backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/90 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              aria-label={tr("Go back")}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#5A5A5A] transition-colors hover:border-[#C18B58] hover:text-[#2B2B2B] dark:border-[#2D2D34] dark:bg-[#1A1A1F] dark:text-[#D4D4DC] dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-brand-ink" />
              <span>{tr("Back")}</span>
            </button>

            <Link href="/" className="flex items-center gap-2">
              <KinKeepLogoMark className="h-7 w-7" />
              <span className="font-serif text-lg font-bold">{tr("Adera")}</span>
            </Link>
          </div>

          <PreferenceControls compact />
        </div>
      </header>

      <main className="relative z-10 flex flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="m-auto max-w-lg w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 p-8 md:p-10 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)] backdrop-blur-md text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink border border-[#EAE3D6] dark:border-[#242429]">
          <Wrench className="h-7 w-7" />
        </div>

        <p className="mt-5 text-[12px] font-bold uppercase tracking-[0.2em] text-brand-ink">
          {tr("Adera Platform Notice")}
        </p>
        <h1 className="mt-2 font-serif text-2xl md:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {maintenanceActive ? tr("Scheduled Maintenance in Progress") : tr("Everything is running")}
        </h1>

        <p className="mt-4 text-sm leading-relaxed text-[#5A5A5A] dark:text-[#A1A1AA]">{maintenanceActive ? tr(message) : tr("There is no maintenance right now. You can go back to your family archive.")}</p>

        {notices.length > 0 && (
          <div className="mt-6 space-y-2 text-left">
            {notices.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs"
              >
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{n.title}</p>
                <p className="mt-1 text-[#736B5E] dark:text-[#A1A1AA]">{n.message}</p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          {!maintenanceActive && (
            <Link
              href="/workspaces"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              <span>{tr("Return to Adera")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <Link
            href="/login?next=/admin/dashboard"
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            <ShieldCheck className="h-4 w-4 text-brand-ink" />
            <span>{tr("Platform Administrator Sign In")}</span>
          </Link>
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[12px] text-faint">
          <Clock className="h-3.5 w-3.5" />
          <span>{tr("All family trees, media vaults, and subscriptions remain preserved.")}</span>
        </div>
        </div>
      </main>
    </div>
  );
}
