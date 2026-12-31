"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Send, Check, Loader2, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function SendAccountNoticePage() {
  const { tr } = useLanguage();
  const params = useParams();
  const userId = params?.userId as string;

  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("Notice from Adera Platform Administration");
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sentInfo, setSentInfo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadUser() {
      setLoading(true);
      const res = await apiRequest(`/api/v1/platform-admin/users/${userId}/`);
      setLoading(false);
      if (res.success && res.data) {
        setUser(res.data);
        setMessage(
          `Hello ${res.data.full_name || res.data.email},\n\nThis is an official communication from Adera Platform Administration regarding your account.\n\nWarmly,\nAdera Platform Team`
        );
      } else {
        setErrorMsg(tr(res.error?.message || "Failed to load user."));
      }
    }
    loadUser();
  }, [userId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/users/${userId}/notice/`, {
      method: "POST",
      body: JSON.stringify({ subject, message }),
    });
    setIsSending(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to send notice."));
      return;
    }
    setSentInfo(tr(res.message || "Official notice recorded."));
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Link aria-label={tr("Go back")}
          href={`/admin/users/${userId}`}
          className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-ink">
            {tr("Account Communication")}
          </p>
          <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Send Official Notice")}</h1>
        </div>
      </div>

      <div className="mt-8 max-w-2xl">
        {errorMsg && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {sentInfo ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm md:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <Check className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Notice Recorded")}</h2>
            <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{sentInfo}</p>
            <Link
              href={`/admin/users/${userId}`}
              className="mt-6 inline-block rounded-xl bg-brand px-6 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              {tr("Back to User Profile")}
            </Link>
          </div>
        ) : user ? (
          <form onSubmit={handleSend} className="space-y-6 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Recipient Email")}</label>
              <input
                type="email"
                disabled
                value={user.email}
                className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs font-mono text-[#736B5E] dark:text-[#A1A1AA]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Subject Line")} *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Notice Body")} *</label>
              <textarea
                rows={6}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-3.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3">
              <Link
                href={`/admin/users/${userId}`}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
              >
                {tr("Cancel")}
              </Link>
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isSending ? tr("Sending...") : tr("Send Official Notice")}</span>
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
