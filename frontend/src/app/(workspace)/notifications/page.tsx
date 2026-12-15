"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, CheckCheck, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";

export default function GlobalNotificationsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = async () => {
    setLoading(true);
    const res = await apiRequest<any[]>("/api/v1/notifications/");
    setLoading(false);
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
  };

  const unread = items.filter((n) => !n.is_read).length;

  return (
    <div className="min-h-screen bg-[#F6F1E9] p-6 sm:p-10 text-[#2B2B2B]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-end justify-between border-b border-[#EAE3D6] pb-4">
          <div className="flex items-center gap-3">
            <Link href="/families" className="rounded-lg p-1.5 text-[#736B5E] hover:bg-white">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#7A7A7A]">
                PLATFORM &amp; FAMILY ALERTS
              </p>
              <h1 className="font-serif text-3xl font-bold mt-1">Notifications</h1>
              <p className="text-xs text-[#5A5A5A] mt-1">
                {unread > 0 ? `${unread} unread alerts` : "All caught up!"}
              </p>
            </div>
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C18B58] hover:underline"
            >
              <CheckCheck className="h-4 w-4" />
              <span>Mark all as read</span>
            </button>
          )}
        </div>

        <div className="rounded-3xl border border-[#EAE3D6] bg-white shadow-sm divide-y divide-[#EAE3D6] overflow-hidden">
          {loading ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#736B5E]">
              <Bell className="h-6 w-6 mx-auto mb-2 text-[#C18B58]" />
              No notifications recorded yet.
            </div>
          ) : (
            items.map((n) => (
              <div key={n.id} className={`p-5 text-xs ${n.is_read ? "bg-white" : "bg-[#FAF5EE]/60"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-[#FAF5EE] border border-[#EAE3D6] px-2 py-0.5 text-[10px] font-bold text-[#C18B58]">
                    {n.category}
                  </span>
                  <span className="text-[11px] text-[#A89F91]">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <h3 className="mt-2 font-serif text-sm font-bold text-[#2B2B2B]">{n.title}</h3>
                <p className="mt-1 text-[#5A5A5A] whitespace-pre-wrap">{n.description}</p>
                {n.action_url && (
                  <Link href={n.action_url} className="mt-2 inline-block font-semibold text-[#C18B58] hover:underline">
                    Open details &rarr;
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
