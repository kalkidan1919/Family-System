"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, CheckCheck, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

export default function GlobalNotificationsPage() {
  const { t, tr } = useLanguage();
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadNotifications = async () => {
    setLoading(true);
    const res = await apiRequest<any[]>("/api/v1/notifications/");
    setLoading(false);
    setLoadFailed(!res.success);
    if (res.success && Array.isArray(res.data)) {
      setItems(res.data);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await apiRequest("/api/v1/notifications/mark-read/", {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("kinkeep-notifications-changed"));
    }
  };

  const markSingleRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await apiRequest("/api/v1/notifications/mark-read/", {
      method: "POST",
      body: JSON.stringify({ notification_id: id }),
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("kinkeep-notifications-changed"));
    }
  };

  const unread = items.filter((n) => !n.is_read).length;
  const filtered = items.filter((n) => {
    if (filter === "ALL") return true;
    if (filter === "LEGACY") {
      return n.category === "LEGACY" || n.category === "LEGACY_NOMINATION" || n.category === "LEGACY_SUCCESSION";
    }
    return n.category === filter;
  });

  const filters = [
    { id: "ALL", label: t("notif.filterAll") },
    { id: "SUPPORT", label: t("notif.filterSupport") },
    { id: "PLATFORM_NOTICE", label: t("notif.filterNotices") },
    { id: "PAYMENT", label: t("notif.filterPayments") },
    { id: "TREE", label: t("notif.filterTree") },
    { id: "INVITE", label: t("notif.filterInvite") },
    { id: "EVENT", label: t("notif.filterEvents") },
    { id: "MEMORY", label: t("notif.filterMemory", "Memories") },
    { id: "STORY", label: t("notif.filterStory") },
    { id: "LEGACY", label: t("notif.filterLegacy") },
  ];

  const categoryLabel = (category: string) =>
    filters.find((f) => f.id === (category.startsWith("LEGACY") ? "LEGACY" : category))?.label ||
    tr(category.charAt(0) + category.slice(1).toLowerCase().replace(/_/g, " "));

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] p-6 sm:p-10 text-[#2B2B2B] dark:text-[#FAFAFA]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EAE3D6] dark:border-[#242429] pb-4">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")} href="/families" className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-white dark:hover:bg-[#1C1C22]">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6B6B6B] dark:text-[#A1A1AA]">
                {t("notif.subtitle")}
              </p>
              <h1 className="font-serif text-3xl font-bold mt-1">{t("notif.title")}</h1>
              <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] mt-1">
                {unread > 0 ? `${unread} ${t("notif.unread")}` : t("notif.allCaughtUp")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <PreferenceControls compact />
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-ink hover:underline"
              >
                <CheckCheck className="h-4 w-4" />
                <span>{t("notif.markAllRead")}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                filter === f.id
                  ? "bg-brand text-white border-[#C18B58]"
                  : "bg-white dark:bg-[#141417] text-[#5A5A5A] dark:text-[#A1A1AA] border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm divide-y divide-[#EAE3D6] dark:divide-[#242429] overflow-hidden">
          {loading ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : loadFailed ? (
            <div className="p-10 text-center text-sm text-[#5A5A5A] dark:text-[#A1A1AA]">
              <p>{tr("We could not load your notifications.")}</p>
              <button type="button" onClick={loadNotifications} className="mt-3 font-semibold text-brand-ink hover:underline">
                {tr("Try again")}
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <Bell className="h-6 w-6 mx-auto mb-2 text-brand-ink" />
              {t("notif.empty")}
            </div>
          ) : (
            filtered.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.is_read) void markSingleRead(n.id);
                }}
                className={`p-5 text-xs ${n.is_read ? "bg-white dark:bg-[#141417]" : "bg-[#FAF5EE]/60 cursor-pointer"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] px-2 py-0.5 text-[11px] font-bold text-brand-ink">
                    {categoryLabel(n.category)}
                  </span>
                  <span className="text-[12px] text-faint">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <h3 className="mt-2 font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{n.title}</h3>
                <p className="mt-1 text-[#5A5A5A] dark:text-[#A1A1AA] whitespace-pre-wrap">{n.description}</p>
                {n.action_url && (
                  <Link
                    href={n.action_url}
                    onClick={() => {
                      if (!n.is_read) void markSingleRead(n.id);
                    }}
                    className="mt-2 inline-block font-semibold text-brand-ink hover:underline"
                  >
                    {t("common.viewDetails")} &rarr;
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
