"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Send,
  Plus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  LifeBuoy,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

export default function UserSupportCenterPage() {
  const { t, tr } = useLanguage();
  const [tickets, setTickets] = useState<any[]>([]);
  const [families, setFamilies] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [originFamilySlug, setOriginFamilySlug] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("BILLING");
  const [priority, setPriority] = useState("MEDIUM");
  const [familySlug, setFamilySlug] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const famParam = params?.get("family") || "";
    const ticketParam = params?.get("ticket") || "";
    if (famParam) {
      setOriginFamilySlug(famParam);
      setFamilySlug((prev) => prev || famParam);
    }

    const [tRes, fRes] = await Promise.all([
      apiRequest("/api/v1/support/tickets/"),
      apiRequest("/api/v1/families"),
    ]);
    setLoading(false);

    if (fRes.success && Array.isArray(fRes.data)) {
      setFamilies(fRes.data);
    }
    if (tRes.success && Array.isArray(tRes.data)) {
      setTickets(tRes.data);
      setSelectedTicket((prev: any) => {
        const targetId = ticketParam || prev?.id;
        if (!targetId) return tRes.data[0] || null;
        return tRes.data.find((x: any) => x.id === targetId) || tRes.data[0] || null;
      });
    } else {
      setErrorMsg(tr(tRes.error?.message || "Please sign in to view or submit support tickets."));
    }
  }, [tr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectTicket = async (ticket: any) => {
    setSelectedTicket(ticket);
    const detailRes = await apiRequest(`/api/v1/support/tickets/${ticket.id}/`);
    if (detailRes.success && detailRes.data) {
      setSelectedTicket(detailRes.data);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await apiRequest("/api/v1/support/tickets/", {
      method: "POST",
      body: JSON.stringify({
        subject,
        category,
        priority,
        family_slug: familySlug,
        description,
      }),
    });
    setSubmitting(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to submit support ticket."));
      return;
    }
    setSubject("");
    setDescription("");
    setSuccessMsg(tr(res.message || "Support ticket submitted."));
    setSelectedTicket(res.data);
    loadData();
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSendingReply(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/support/tickets/${selectedTicket.id}/`, {
      method: "POST",
      body: JSON.stringify({ message: replyText.trim() }),
    });
    setSendingReply(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to send reply."));
      return;
    }
    setReplyText("");
    setSelectedTicket(res.data);
    loadData();
  };

  const backHref = originFamilySlug ? `/${originFamilySlug}/dashboard` : "/families";
  const notifHref = originFamilySlug ? `/${originFamilySlug}/notifications` : "/notifications";

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D6] dark:border-[#242429] pb-5">
          <div className="flex items-center gap-3">
            <Link href={backHref} className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-white dark:hover:bg-[#1C1C22]">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#C18B58] flex items-center gap-1.5">
                <LifeBuoy className="h-3.5 w-3.5" />
                <span>{t("support.center")}</span>
              </p>
              <h1 className="font-serif text-2xl font-bold">{t("support.title")}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <PreferenceControls compact />
            <button
              type="button"
              onClick={loadData}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#C18B58]" />
              <span>{t("common.refresh")}</span>
            </button>
            <Link href={notifHref} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {t("nav.notifications")}
            </Link>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-4 text-xs text-[#2B5338] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Submit New Ticket + Ticket List */}
          <div className="lg:col-span-5 space-y-6">
            <form onSubmit={handleCreateTicket} className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm space-y-3 text-xs">
              <h2 className="font-serif text-base font-bold flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#C18B58]" />
                <span>{t("support.submitNew")}</span>
              </h2>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t("support.subjectPlaceholder")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2">
                  <option value="BILLING">{tr("Billing & Payments")}</option>
                  <option value="STORAGE">{tr("Storage Quota")}</option>
                  <option value="ACCOUNT">{tr("Account Access")}</option>
                  <option value="GENEALOGY">{tr("Genealogy")}</option>
                  <option value="TECHNICAL">{tr("Technical Bug")}</option>
                </select>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2">
                  <option value="LOW">{tr("Low Priority")}</option>
                  <option value="MEDIUM">{tr("Medium")}</option>
                  <option value="HIGH">{tr("High")}</option>
                  <option value="URGENT">{tr("Urgent")}</option>
                </select>
              </div>
              {families.length > 0 && (
                <select value={familySlug} onChange={(e) => setFamilySlug(e.target.value)} className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2">
                  <option value="">{tr("General Account Question (Optional Workspace)")}</option>
                  {families.map((f: any) => (
                    <option key={f.id} value={f.slug}>{f.name}</option>
                  ))}
                </select>
              )}
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("support.descriptionPlaceholder")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-2.5"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#C18B58] py-2.5 font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
              >
                {submitting ? t("common.saving") : t("support.submitBtn")}
              </button>
            </form>

            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm space-y-2">
              <h3 className="font-serif text-base font-bold">
                {t("support.yourTickets")} ({tickets.length})
              </h3>
              {loading ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#C18B58]" />
                </div>
              ) : tickets.length === 0 ? (
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] py-4">{t("support.noTickets")}</p>
              ) : (
                tickets.map((tItem) => (
                  <button
                    key={tItem.id}
                    type="button"
                    onClick={() => handleSelectTicket(tItem)}
                    className={`w-full text-left rounded-2xl border p-3 text-xs transition ${
                      selectedTicket?.id === tItem.id
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                        : "border-[#EAE3D6] dark:border-[#242429] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                    }`}
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{tItem.ticket_number}</span>
                      <span className="text-[#C18B58]">{tItem.status}</span>
                    </div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">{tItem.subject}</p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                      {tItem.family_name || "General"} · {(tItem.messages || []).length} reply(ies)
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Selected Ticket Thread */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm min-h-[400px]">
              {!selectedTicket ? (
                <div className="py-16 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {t("support.selectPrompt")}
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="border-b border-[#F2ECE1] dark:border-[#242429] pb-4 flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#C18B58]">{selectedTicket.ticket_number}</span>
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{selectedTicket.subject}</h3>
                      <p className="text-[#736B5E] dark:text-[#A1A1AA]">{selectedTicket.category} · {selectedTicket.family_name || "General"}</p>
                    </div>
                    <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 font-semibold text-[#C18B58]">
                      {selectedTicket.status}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA] mb-1">{tr("Initial Request")}</p>
                    <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
                  </div>

                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {(selectedTicket.messages || []).map((m: any) => (
                      <div
                        key={m.id}
                        className={`rounded-2xl p-3.5 border ${
                          m.is_staff_reply
                            ? "border-[#C18B58]/40 bg-[#FAF5EE] dark:bg-[#241E17]"
                            : "border-[#EAE3D6] dark:border-[#242429] bg-white"
                        }`}
                      >
                        <div className="flex justify-between font-semibold mb-1 gap-2">
                          <span>
                            {m.sender_name}{" "}
                            <span className="text-[10px] font-bold text-[#C18B58]">
                              {m.is_staff_reply ? "(KinKeep Support)" : "(Family Member)"}
                            </span>
                          </span>
                          <span className="text-[10px] font-normal text-[#A89F91]">
                            {new Date(m.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{m.message}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSendReply} className="pt-3 border-t border-[#F2ECE1] dark:border-[#242429] flex gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={t("support.replyPlaceholder")}
                      className="flex-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 font-semibold text-white disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{t("support.replyBtn")}</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
