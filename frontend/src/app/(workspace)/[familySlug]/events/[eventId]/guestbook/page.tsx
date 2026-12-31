"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, Plus, X, Send, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface GuestbookEntry {
  id: string;
  author_name: string;
  message: string;
  created_at: string;
}

export default function EventGuestbookPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const [eventTitle, setEventTitle] = useState("Event Guestbook");
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [authorName, setAuthorName] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!slug || !eventId) return;
    let mounted = true;
    async function load() {
      setLoading(true);
      const [evRes, gbRes, meRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guestbook/`),
        apiRequest(`/api/v1/auth/me`),
      ]);
      if (!mounted) return;
      if (evRes.success && evRes.data?.title) setEventTitle(evRes.data.title);
      if (gbRes.success && Array.isArray(gbRes.data)) setEntries(gbRes.data);
      if (meRes.success && meRes.data?.user?.full_name) {
        setAuthorName(meRes.data.user.full_name);
      }
      setLoading(false);
    }
    load();
    return () => {
      mounted = false;
    };
  }, [slug, eventId]);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorName.trim() || !message.trim()) {
      setErrorMsg(tr("Please enter your name and blessing message."));
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guestbook/`, {
      method: "POST",
      body: JSON.stringify({
        author_name: authorName.trim(),
        message: message.trim(),
      }),
    });
    setSubmitting(false);
    if (res.success && res.data) {
      setEntries((prev) => [res.data, ...prev]);
      setMessage("");
      setIsModalOpen(false);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to post your guestbook entry. Please try again."));
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/events/${eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <BookOpen className="h-3.5 w-3.5" />
                <span>{tr("Event Guestbook")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {eventTitle} — {tr("Blessings & Wishes")}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
          >
            <Plus className="h-4 w-4" />
            <span>{tr("Sign Guestbook")}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        {loading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D5CBB9] bg-white dark:bg-[#141417] p-12 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-[#C18B58]/60" />
            <h3 className="mt-3 font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("No guestbook messages yet")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Be the first to leave a blessing or message for this event.")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {entry.author_name}
                  </h3>
                  <span className="text-[12px] text-faint">
                    {new Date(entry.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <p className="mt-3 font-serif text-xs italic leading-relaxed text-[#2B2B2B] dark:text-[#FAFAFA]">
                  &ldquo;{entry.message}&rdquo;
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Sign Event Guestbook")}</h3>
              <button aria-label={tr("Close")} type="button" onClick={() => setIsModalOpen(false)}>
                <X className="h-4 w-4 text-[#736B5E] dark:text-[#A1A1AA]" />
              </button>
            </div>
            <form onSubmit={handleAddEntry} className="mt-4 space-y-4">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Your Name")} *</label>
                <input
                  type="text"
                  required
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Message / Blessing")} *</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={tr("Write your congratulations or blessing...")}
                  className="mt-1 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 text-xs font-semibold"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{submitting ? tr("Posting...") : tr("Post Wish")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
