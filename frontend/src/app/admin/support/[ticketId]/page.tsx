"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Send, Loader2, AlertTriangle, CheckCircle2, UserCheck } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

export default function AdminTicketDetailPage() {
  const { t, tr } = useLanguage();
  const confirm = useConfirm();
  const params = useParams();
  const ticketId = params?.ticketId as string;

  const [ticket, setTicket] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState("IN_PROGRESS");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTicket = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/support/${ticketId}/`);
    setLoading(false);
    if (res.success && res.data) {
      setTicket(res.data);
      setSelectedStatus(res.data.status || "OPEN");
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to load ticket."));
    }
  }, [ticketId]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const handleAssignToMe = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/support/${ticketId}/`, {
      method: "POST",
      body: JSON.stringify({ assign_to_me: true }),
    });
    setSubmitting(false);
    if (res.success) {
      setFeedback(tr("Ticket assigned to you."));
      loadTicket();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to assign ticket."));
    }
  };

  const handleSubmitUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;
    if (
      (selectedStatus === "RESOLVED" || selectedStatus === "CLOSED") &&
      ticket.status !== selectedStatus &&
      !(await confirm(`${tr("Mark ticket")} ${ticket.ticket_number} ${tr("as")} ${tr(selectedStatus)}?`))
    ) {
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/platform-admin/support/${ticketId}/`, {
      method: "POST",
      body: JSON.stringify({
        message: replyText.trim(),
        is_internal_note: isInternalNote,
        status: selectedStatus,
      }),
    });
    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to update ticket."));
      return;
    }

    setReplyText("");
    setIsInternalNote(false);
    setFeedback(tr(res.message || "Ticket updated and user notified if public reply was posted."));
    loadTicket();
  };

  if (loading) {
    return (
      <div className="p-10 flex justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
      </div>
    );
  }

  if (errorMsg && !ticket) {
    return (
      <div className="p-6 md:p-10 space-y-4">
        <Link href="/admin/support" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
          <ArrowLeft className="h-4 w-4" />
          <span>{tr("Back to Support Tickets")}</span>
        </Link>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">{errorMsg}</div>
      </div>
    );
  }

  const messages: any[] = Array.isArray(ticket.messages) ? ticket.messages : [];

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between gap-3 max-w-4xl">
        <div className="flex items-center gap-3">
          <Link aria-label={tr("Go back")}
            href="/admin/support"
            className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-ink">
              Support / {ticket.ticket_number}
            </p>
            <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{ticket.subject}</h1>
          </div>
        </div>
        <button
          type="button"
          disabled={submitting}
          onClick={handleAssignToMe}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
        >
          <UserCheck className="h-3.5 w-3.5 text-brand-ink" />
          <span>{ticket.assigned_to_email ? `Assigned: ${ticket.assigned_to_email}` : "Assign to Me"}</span>
        </button>
      </div>

      {feedback && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] dark:bg-emerald-950/40 p-4 text-xs text-[#2B5338] dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="mt-8 max-w-4xl space-y-6">
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#F2ECE1] dark:border-[#242429] pb-4 text-xs">
            <div>
              <p className="font-semibold text-sm text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Submitter:")} {ticket.user_name || ticket.user_email || "Customer"}
              </p>
              <p className="text-[#736B5E] dark:text-[#A1A1AA]">
                {ticket.user_email} · Workspace: {ticket.family_name || "General"} · Category: {tr(ticket.category)}
              </p>
            </div>
            <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 font-semibold text-brand-ink">
              {tr(ticket.status)} · {tr(ticket.priority)}
            </span>
          </div>

          <div className="mt-4 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">
            <p className="font-semibold text-[#736B5E] dark:text-[#A1A1AA] mb-1">{tr("Initial Description")}</p>
            <p className="whitespace-pre-wrap">{ticket.description}</p>
          </div>

          <div className="mt-6 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No replies posted yet.")}</p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl p-4 text-xs border ${
                    m.is_internal_note
                      ? "border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/35"
                      : "border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417]"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold mb-1">
                    <span>
                      {m.sender_name}{" "}
                      {m.is_internal_note && (
                        <span className="ml-1 rounded bg-amber-200/70 px-1.5 py-0.5 text-[11px] text-amber-900">
                          {tr("Internal Staff Note (Hidden from User)")}
                        </span>
                      )}
                    </span>
                    <span className="text-[12px] font-normal text-faint">
                      {new Date(m.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-[#2B2B2B] dark:text-[#FAFAFA]">{m.message}</p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSubmitUpdate} className="mt-6 border-t border-[#F2ECE1] dark:border-[#242429] pt-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{tr("Update Status")}</label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2 text-xs font-semibold"
                >
                  <option value="OPEN">{tr("OPEN")}</option>
                  <option value="IN_PROGRESS">{tr("IN_PROGRESS")}</option>
                  <option value="WAITING_USER">{tr("WAITING_USER")}</option>
                  <option value="RESOLVED">{tr("RESOLVED")}</option>
                  <option value="CLOSED">{tr("CLOSED")}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr("Visibility Mode")}</label>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(false)}
                    className={`rounded-xl border px-3 py-2 text-left font-semibold transition ${
                      !isInternalNote
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] text-[#8E5C36] dark:text-[#E4BD88]"
                        : "border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#5A5A5A] dark:text-[#A1A1AA]"
                    }`}
                  >
                    {t("support.publicReply")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(true)}
                    className={`rounded-xl border px-3 py-2 text-left font-semibold transition ${
                      isInternalNote
                        ? "border-amber-500 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200"
                        : "border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#5A5A5A] dark:text-[#A1A1AA]"
                    }`}
                  >
                    {t("support.internalNote")}
                  </button>
                </div>
              </div>
            </div>

            <textarea
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={tr("Write administrative response (notifies user in-app & via email) or internal note...")}
              className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] p-3 text-xs focus:border-[#C18B58] focus:bg-white dark:focus:bg-[#141417] focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? tr("Saving...") : tr("Submit Update")}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
