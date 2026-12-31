"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Bell,
  GitFork,
  BookOpen,
  Image as ImageIcon,
  UserPlus,
  Crown,
  CheckCheck,
  LifeBuoy,
  CreditCard,
  Calendar,
  Megaphone,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  description: string;
  actor: string;
  timeAgo: string;
  read: boolean;
  link: string;
}

type NotifFilter = "ALL" | "SUPPORT" | "PLATFORM_NOTICE" | "PAYMENT" | "LEGACY" | "TREE" | "EVENT" | "INVITE" | "STORY" | "MEMORY";

export default function WorkspaceNotificationsPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t } = useLanguage();

  const [filter, setFilter] = useState<NotifFilter>("ALL");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    async function loadNotifications() {
      const res = await apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/notifications/`);
      if (res.success && Array.isArray(res.data)) {
        setNotifications(
          res.data.map((item: any) => ({
            id: item.id,
            type: item.category || "INVITE",
            title: item.title,
            description: item.description,
            actor: item.actor_name || "System",
            timeAgo: item.created_at
              ? new Date(item.created_at).toLocaleString()
              : "Recent",
            read: Boolean(item.is_read),
            link: item.action_url || `/${slug}/dashboard`,
          }))
        );
      }
    }
    loadNotifications();
  }, [slug]);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await apiRequest(`/api/v1/families/by-slug/${slug}/notifications/mark-read/`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("kinkeep-notifications-changed"));
    }
  };

  const markSingleRead = async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
    await apiRequest(`/api/v1/families/by-slug/${slug}/notifications/mark-read/`, {
      method: "POST",
      body: JSON.stringify({ notification_id: notificationId }),
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("kinkeep-notifications-changed"));
    }
  };

  const filtered = notifications.filter((n) => {
    if (filter === "ALL") return true;
    if (filter === "LEGACY") {
      return n.type === "LEGACY" || n.type === "LEGACY_NOMINATION" || n.type === "LEGACY_SUCCESSION";
    }
    return n.type === filter;
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filterTabs: { id: NotifFilter; label: string }[] = [
    { id: "ALL", label: t("notif.filterAll") },
    { id: "SUPPORT", label: t("notif.filterSupport") },
    { id: "PLATFORM_NOTICE", label: t("notif.filterNotices") },
    { id: "PAYMENT", label: t("notif.filterPayments") },
    { id: "TREE", label: t("notif.filterTree") },
    { id: "INVITE", label: t("notif.filterInvite") },
    { id: "EVENT", label: t("notif.filterEvents") },
    { id: "LEGACY", label: t("notif.filterLegacy") },
    { id: "STORY", label: t("notif.filterStory") },
    { id: "MEMORY", label: t("notif.filterMemory", "Memories") },
  ];

  const renderIcon = (type: string) => {
    if (type === "LEGACY_NOMINATION" || type === "LEGACY_SUCCESSION") return <Crown className="w-4 h-4" />;
    if (type === "TREE") return <GitFork className="w-4 h-4" />;
    if (type === "STORY") return <BookOpen className="w-4 h-4" />;
    if (type === "MEMORY") return <ImageIcon className="w-4 h-4" />;
    if (type === "SUPPORT") return <LifeBuoy className="w-4 h-4" />;
    if (type === "PAYMENT") return <CreditCard className="w-4 h-4" />;
    if (type === "EVENT") return <Calendar className="w-4 h-4" />;
    if (type === "PLATFORM_NOTICE") return <Megaphone className="w-4 h-4" />;
    if (type === "INVITE") return <UserPlus className="w-4 h-4" />;
    return <Bell className="w-4 h-4" />;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-4 border-b border-[#EAE3D6] dark:border-[#242429] gap-4">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-[#6B6B6B] dark:text-[#A1A1AA] font-semibold">
            {t("notif.subtitle")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">
            {t("notif.title")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
            {unreadCount > 0 ? `${unreadCount} ${t("notif.unread")}` : t("notif.allCaughtUp")}
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="text-xs font-semibold text-brand-ink hover:underline flex items-center space-x-1"
          >
            <CheckCheck className="w-4 h-4 mr-1" />
            <span>{t("notif.markAllRead")}</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex kk-tabs border-b border-[#EAE3D6] dark:border-[#242429] gap-4 text-xs font-medium">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`pb-3 transition-colors relative whitespace-nowrap ${
              filter === tab.id
                ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
                : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notification List */}
      <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] divide-y divide-[#F6F1E9] dark:divide-[#242429] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
            {t("notif.empty")}
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => {
                if (!item.read) void markSingleRead(item.id);
              }}
              className={`p-4 sm:p-5 flex items-start justify-between transition-colors ${
                !item.read ? "bg-[#F6F1E9]/40 cursor-pointer" : "hover:bg-[#F6F1E9]/20"
              }`}
            >
              <div className="flex items-start space-x-3.5">
                <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink border border-[#EAE3D6] dark:border-[#242429]">
                  {renderIcon(item.type)}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{item.title}</h4>
                    {!item.read && (
                      <span className="w-2 h-2 rounded-full bg-[#C18B58]" />
                    )}
                  </div>
                  <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light leading-relaxed">
                    {item.description}
                  </p>
                  <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {item.actor} · {item.timeAgo}
                  </p>
                </div>
              </div>

              <Link
                href={item.link}
                onClick={() => {
                  if (!item.read) void markSingleRead(item.id);
                }}
                className="shrink-0 ml-4 px-3 py-1.5 rounded bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] text-[12px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors"
              >
                {t("common.viewDetails")}
              </Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
