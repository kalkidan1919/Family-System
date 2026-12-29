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
  ChevronDown,
  Lock,
  Sparkles,
  LogIn,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

const HELP_FAQS = [
  {
    q: "How do I create or join a family workspace?",
    a: "Sign up free with Email OTP verification or Google Sign-In, then open Onboarding to create a Private or Discoverable family workspace with a cover image—or search discoverable families and send a join request for owner approval.",
  },
  {
    q: "How do Event QR codes work for wedding and holiday guests?",
    a: "When you create a family event, KinKeep syncs Gregorian and Ethiopian dates automatically and generates a printable/downloadable QR code. Guests simply scan it with any phone camera to upload photos without installing an app or creating an account.",
  },
  {
    q: "How does storage quota and Chapa billing work?",
    a: "Every photo, video, voice story, and document counts toward your plan's quota. Owners and Admins receive clear warnings when approaching the limit and can upgrade anytime using Chapa (Telebirr, CBE, bank cards) or manage existing files—existing memories are never deleted.",
  },
  {
    q: "Who can edit Heritage Stories or view verification documents?",
    a: "Only the family workspace creator can edit written heritage chapters, ensuring family history stays authentic. Optional birth or marriage verification documents uploaded when adding relatives stay strictly private to authorized reviewers.",
  },
  {
    q: "How do Family Tree relationships and Family Circle chat work?",
    a: "The interactive Family Tree supports unlimited generations with bidirectional links (parents, children, spouses, uncles, aunts, grandparents). Every workspace also includes a Telegram-style Family Circle group chat where the creator is automatically Group Admin.",
  },
];

export default function UserSupportCenterPage() {
  const { t, tr } = useLanguage();
  const [tickets, setTickets] = useState<any[]>([]);
  const [families, setFamilies] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [originFamilySlug, setOriginFamilySlug] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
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

    const token =
      typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
    if (!token) {
      setIsAuthenticated(false);
      setTickets([]);
      setLoading(false);
      return;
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
      setIsAuthenticated(true);
      setTickets(tRes.data);
      setSelectedTicket((prev: any) => {
        const targetId = ticketParam || prev?.id;
        if (!targetId) return tRes.data[0] || null;
        return tRes.data.find((x: any) => x.id === targetId) || tRes.data[0] || null;
      });
    } else if (
      tRes.error?.code === "SESSION_EXPIRED" ||
      tRes.error?.code === "UNAUTHORIZED" ||
      tRes.error?.code === "NOT_AUTHENTICATED"
    ) {
      setIsAuthenticated(false);
      setTickets([]);
    } else {
      setIsAuthenticated(true);
      setErrorMsg(tr(tRes.error?.message || "Unable to load support tickets right now."));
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

  // Guest / Visitor Help View (when unauthenticated — no error wall)
  if (isAuthenticated === false) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
        <Navbar />
        <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 sm:py-14 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#EAE3D6] dark:border-[#242429] pb-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#C18B58] flex items-center gap-1.5 mb-1.5">
                <LifeBuoy className="h-3.5 w-3.5" />
                <span>{t("support.center")}</span>
              </p>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                {tr("Help Center & Support")}
              </h1>
              <p className="mt-2 text-sm text-[#6B6357] dark:text-[#A1A1AA] max-w-2xl">
                {tr("Browse common answers below, ask the AI Assistant in the bottom-right corner, or sign in to submit and track account support tickets.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{tr("Sign In for Tickets")}</span>
              </Link>
              <Link
                href="/register"
                className="rounded-xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] hover:border-[#C18B58] px-4 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] transition-colors"
              >
                {t("pub.getStarted", "Get Started")}
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Quick FAQ Accordion */}
            <div className="lg:col-span-7 space-y-3">
              <h2 className="font-serif text-xl font-bold text-[#181716] dark:text-[#FAFAFA] mb-2">
                {tr("Frequently Asked Questions")}
              </h2>
              {HELP_FAQS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={faq.q}
                    className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] overflow-hidden shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full cursor-pointer flex items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-[#181716] dark:text-[#FAFAFA] hover:text-[#C18B58] transition-colors"
                    >
                      <span>{tr(faq.q)}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#C18B58] shrink-0 transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-xs sm:text-[13px] leading-relaxed text-[#5F574D] dark:text-[#B5B5C0] border-t border-[#F4EFE6] dark:border-[#202026] pt-3">
                        {tr(faq.a)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Ticket Support Info Card */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm space-y-4">
                <div className="w-10 h-10 rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/30 flex items-center justify-center text-[#C18B58]">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA]">
                    {tr("Account & Billing Support Tickets")}
                  </h3>
                  <p className="mt-1.5 text-xs text-[#6B6357] dark:text-[#A1A1AA] leading-relaxed">
                    {tr("Support tickets are tied to your KinKeep account so our team can assist securely with Chapa payments, storage upgrades, genealogy claims, or workspace access.")}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <Link
                    href="/login"
                    className="flex-1 text-center rounded-xl bg-[#C18B58] hover:bg-[#AA7345] px-4 py-2.5 text-xs font-semibold text-white transition-colors"
                  >
                    {t("common.signIn", "Sign In")}
                  </Link>
                  <Link
                    href="/register"
                    className="flex-1 text-center rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF9F6] dark:bg-[#1A1A20] hover:border-[#C18B58] px-4 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] transition-colors"
                  >
                    {tr("Create Free Account")}
                  </Link>
                </div>
              </div>

              <div className="rounded-3xl border border-[#C18B58]/35 bg-[#FAF5EE] dark:bg-[#1C1712] p-5 space-y-2">
                <p className="text-xs font-semibold text-[#9A6838] dark:text-[#E4BD88] flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{tr("Need quick answers before signing up?")}</span>
                </p>
                <p className="text-xs text-[#5F574D] dark:text-[#D4C7B4] leading-relaxed">
                  {tr("Click the 'Ask KinKeep' assistant button in the bottom-right corner anytime for instant answers in English or Amharic.")}
                </p>
              </div>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // Authenticated Support Ticket Workspace View
  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D6] dark:border-[#242429] pb-5">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              aria-label={t("support.backToWorkspaces")}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-white dark:hover:bg-[#1C1C22]"
            >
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
              className="cursor-pointer rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] inline-flex items-center gap-1.5 hover:border-[#C18B58] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#C18B58]" />
              <span>{t("common.refresh")}</span>
            </button>
            <Link
              href={notifHref}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
            >
              {t("nav.notifications")}
            </Link>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] dark:bg-emerald-950/40 p-4 text-xs text-[#2B5338] dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Submit New Ticket + Ticket List */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleCreateTicket}
              className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm space-y-3 text-xs"
            >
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
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#9B9184] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] p-2 focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                >
                  <option value="BILLING">{tr("Billing & Payments")}</option>
                  <option value="STORAGE">{tr("Storage Quota")}</option>
                  <option value="ACCOUNT">{tr("Account Access")}</option>
                  <option value="GENEALOGY">{tr("Genealogy")}</option>
                  <option value="TECHNICAL">{tr("Technical Bug")}</option>
                </select>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] p-2 focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                >
                  <option value="LOW">{tr("Low Priority")}</option>
                  <option value="MEDIUM">{tr("Medium")}</option>
                  <option value="HIGH">{tr("High")}</option>
                  <option value="URGENT">{tr("Urgent")}</option>
                </select>
              </div>
              {families.length > 0 && (
                <select
                  value={familySlug}
                  onChange={(e) => setFamilySlug(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] p-2 focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                >
                  <option value="">{tr("General Account Question (Optional Workspace)")}</option>
                  {families.map((f: any) => (
                    <option key={f.id} value={f.slug}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("support.descriptionPlaceholder")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#9B9184] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer w-full rounded-xl bg-[#C18B58] py-2.5 font-semibold text-white hover:bg-[#A97544] disabled:opacity-50 transition-colors"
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
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] py-4">
                  {t("support.noTickets")}
                </p>
              ) : (
                tickets.map((tItem) => (
                  <button
                    key={tItem.id}
                    type="button"
                    onClick={() => handleSelectTicket(tItem)}
                    className={`cursor-pointer w-full text-left rounded-2xl border p-3 text-xs transition ${
                      selectedTicket?.id === tItem.id
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                        : "border-[#EAE3D6] dark:border-[#242429] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                    }`}
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{tItem.ticket_number}</span>
                      <span className="text-[#C18B58]">{tr(tItem.status)}</span>
                    </div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">
                      {tItem.subject}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                      {tItem.family_name || tr("General")} · {(tItem.messages || []).length}{" "}
                      {tr("replies")}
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
                      <span className="font-mono font-bold text-[#C18B58]">
                        {selectedTicket.ticket_number}
                      </span>
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {selectedTicket.subject}
                      </h3>
                      <p className="text-[#736B5E] dark:text-[#A1A1AA]">
                        {tr(selectedTicket.category)} · {selectedTicket.family_name || tr("General")}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 font-semibold text-[#C18B58] shrink-0">
                      {tr(selectedTicket.status)}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                      {tr("Initial Request")}
                    </p>
                    <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
                  </div>

                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {(selectedTicket.messages || []).map((m: any) => (
                      <div
                        key={m.id}
                        className={`rounded-2xl p-3.5 border ${
                          m.is_staff_reply
                            ? "border-[#C18B58]/40 bg-[#FAF5EE] dark:bg-[#241E17]"
                            : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#1A1A20]"
                        }`}
                      >
                        <div className="flex justify-between font-semibold mb-1 gap-2">
                          <span>
                            {m.sender_name}{" "}
                            <span className="text-[10px] font-bold text-[#C18B58]">
                              {m.is_staff_reply ? `(${tr("KinKeep Support")})` : `(${tr("Family Member")})`}
                            </span>
                          </span>
                          <span className="text-[10px] font-normal text-[#A89F91]">
                            {new Date(m.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {m.message}
                        </p>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={handleSendReply}
                    className="pt-3 border-t border-[#F2ECE1] dark:border-[#242429] flex gap-2"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={t("support.replyPlaceholder")}
                      className="flex-1 rounded-xl border border-[#EAE3D6] dark:border-[#2B2B33] bg-[#FAF9F6] dark:bg-[#1A1A20] text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#9B9184] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-4 py-2 font-semibold text-white disabled:opacity-50 transition-colors"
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
