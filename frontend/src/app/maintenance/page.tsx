"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Wrench, Clock, ArrowRight } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";

export default function MaintenancePage() {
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

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col items-center justify-center p-6 text-[#2B2B2B] dark:text-[#FAFAFA]">
      <div className="mb-4 flex justify-end max-w-lg w-full">
        <PreferenceControls compact />
      </div>
      <div className="max-w-lg w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 md:p-10 shadow-sm text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#C18B58] border border-[#EAE3D6] dark:border-[#242429]">
          <Wrench className="h-7 w-7" />
        </div>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#C18B58]">
          {tr("Adera (አደራ) Platform Notice")}
        </p>
        <h1 className="mt-2 font-serif text-2xl md:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {maintenanceActive ? tr("Scheduled Maintenance in Progress") : tr("Platform Operational")}
        </h1>

        <p className="mt-4 text-sm leading-relaxed text-[#5A5A5A] dark:text-[#A1A1AA]">{tr(message)}</p>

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
              className="inline-flex items-center gap-2 rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              <span>{tr("Return to Adera (አደራ)")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <Link
            href="/login?next=/admin/dashboard"
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            <ShieldCheck className="h-4 w-4 text-[#C18B58]" />
            <span>{tr("Platform Administrator Sign In")}</span>
          </Link>
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-[#A89F91]">
          <Clock className="h-3.5 w-3.5" />
          <span>{tr("All family trees, media vaults, and subscriptions remain preserved.")}</span>
        </div>
      </div>
    </div>
  );
}
