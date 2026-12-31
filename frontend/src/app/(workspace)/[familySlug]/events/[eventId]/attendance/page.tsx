"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  HelpCircle,
  Search,
  Copy,
  Check,
  UserPlus,
  Loader2,
  Users,
  Mail,
  Send,
  XCircle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface GuestRsvp {
  id: string;
  name: string;
  email?: string;
  phone_number?: string;
  status: "attending" | "maybe" | "declined" | "pending";
  partySize: number;
  dietaryNotes?: string;
  personalMessage?: string;
  invitationSentAt?: string;
  respondedAt?: string;
}

function EventAttendanceContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const rawStatusParam = (searchParams.get("status") || "all").toLowerCase();
  const initialFilter =
    rawStatusParam === "attending"
      ? "attending"
      : rawStatusParam === "tentative" || rawStatusParam === "maybe"
      ? "maybe"
      : rawStatusParam === "pending"
      ? "pending"
      : rawStatusParam === "declined"
      ? "declined"
      : "all";

  const [eventTitle, setEventTitle] = useState("Event Attendance");
  const [guests, setGuests] = useState<GuestRsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>(initialFilter);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newNote, setNewNote] = useState("");
  const [sendEmailInvite, setSendEmailInvite] = useState(true);
  const [newStatus, setNewStatus] = useState<"PENDING" | "ATTENDING" | "TENTATIVE" | "DECLINED">("PENDING");
  const [newPartySize, setNewPartySize] = useState(1);
  const [adding, setAdding] = useState(false);
  const [sendingGuestId, setSendingGuestId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapGuest = (g: any): GuestRsvp => {
    const raw = (g.rsvp_status || "PENDING").toUpperCase();
    const mappedStatus: GuestRsvp["status"] =
      raw === "ATTENDING"
        ? "attending"
        : raw === "DECLINED"
        ? "declined"
        : raw === "TENTATIVE"
        ? "maybe"
        : "pending";
    return {
      id: g.id,
      name: g.full_name,
      email: g.email || "",
      phone_number: g.phone_number || "",
      status: mappedStatus,
      partySize: g.party_size || 1,
      dietaryNotes: g.dietary_notes || "",
      personalMessage: g.personal_message || "",
      invitationSentAt: g.invitation_sent_at
        ? new Date(g.invitation_sent_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          })
        : undefined,
      respondedAt: g.responded_at
        ? new Date(g.responded_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : undefined,
    };
  };

  useEffect(() => {
    if (!slug || !eventId) return;
    let mounted = true;
    async function load() {
      setLoading(true);
      const [evRes, gRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`),
      ]);
      if (!mounted) return;
      if (evRes.success && evRes.data?.title) setEventTitle(evRes.data.title);
      if (gRes.success && Array.isArray(gRes.data)) {
        setGuests(gRes.data.map(mapGuest));
      }
      setLoading(false);
    }
    load();
    return () => {
      mounted = false;
    };
  }, [slug, eventId]);

  const handleUpdateRsvp = async (guestId: string, rsvp_status?: string, party_size?: number) => {
    setErrorMsg(null);
    const body: Record<string, any> = {};
    if (rsvp_status) body.rsvp_status = rsvp_status;
    if (typeof party_size === "number") body.party_size = Math.max(1, Math.min(20, party_size));
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/events/${eventId}/guests/${guestId}/rsvp/`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );
    if (res.success && res.data) {
      setGuests((prev) => prev.map((g) => (g.id === guestId ? mapGuest(res.data) : g)));
    } else {
      setErrorMsg(res.error?.message || tr("Unable to update guest status."));
    }
  };

  const handleSendOrResendInvite = async (guestId: string) => {
    setSendingGuestId(guestId);
    setFeedbackMsg(null);
    setErrorMsg(null);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/events/${eventId}/guests/${guestId}/send-invite/`,
      { method: "POST", body: JSON.stringify({}) }
    );
    setSendingGuestId(null);
    if (res.success && res.data) {
      setGuests((prev) => prev.map((g) => (g.id === guestId ? mapGuest(res.data) : g)));
      setFeedbackMsg(res.message || tr("Invitation email sent."));
    } else {
      setErrorMsg(res.error?.message || tr("Unable to deliver event invitation email."));
    }
  };

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (sendEmailInvite && !newEmail.trim()) {
      setErrorMsg(tr("Enter the guest's email address to send an invitation."));
      return;
    }

    setAdding(true);
    setFeedbackMsg(null);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`, {
      method: "POST",
      body: JSON.stringify({
        full_name: newName.trim(),
        email: newEmail.trim(),
        phone_number: newPhone.trim(),
        rsvp_status: sendEmailInvite ? "PENDING" : newStatus,
        party_size: newPartySize,
        send_invite: sendEmailInvite && Boolean(newEmail.trim()),
        personal_message: newNote.trim(),
      }),
    });
    setAdding(false);

    if (res.data?.id) {
      setGuests((prev) => {
        const exists = prev.some((x) => x.id === res.data.id);
        return exists
          ? prev.map((x) => (x.id === res.data.id ? mapGuest(res.data) : x))
          : [...prev, mapGuest(res.data)];
      });
    }

    if (res.success && res.data) {
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setNewNote("");
      setNewPartySize(1);
      setFeedbackMsg(
        res.message ||
          (sendEmailInvite
            ? tr("Event invitation email sent with Accept / Decline link.")
            : tr("Guest added to roster."))
      );
    } else {
      setErrorMsg(res.error?.message || tr("Could not add or invite guest."));
    }
  };

  const handleCopyLink = () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/${slug}/events/${eventId}` : "";
    if (url) navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const attendingCount = guests.filter((g) => g.status === "attending").length;
  const maybeCount = guests.filter((g) => g.status === "maybe").length;
  const declinedCount = guests.filter((g) => g.status === "declined").length;
  const pendingCount = guests.filter((g) => g.status === "pending").length;
  const totalHeadcount = guests
    .filter((g) => g.status === "attending")
    .reduce((sum, g) => sum + g.partySize, 0);

  const filteredGuests = guests.filter((g) => {
    if (filterStatus !== "all" && g.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        g.name.toLowerCase().includes(q) ||
        (g.email || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B] dark:bg-[#14110E] dark:text-[#F4EDE2]">
      <div className="rounded-2xl border border-[#EAE3D6] bg-white px-5 py-4 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814] sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/events/${eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold">
                {tr("Invite Guests & Track Attendance")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#B9AA95]">
                {eventTitle} · {tr("Total Coming Headcount:")} {totalHeadcount}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-1.5 text-xs font-semibold hover:bg-[#EAE3D6] dark:border-[#342B22] dark:bg-[#221C17]"
          >
            {copiedLink ? <Check className="h-4 w-4 text-[#3F6B4C] dark:text-[#7BC894]" /> : <Copy className="h-4 w-4 text-brand-ink" />}
            <span>{copiedLink ? tr("Event Link Copied") : tr("Copy Event Link")}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8 space-y-6">
        {/* Summary Stats */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E] dark:text-[#B9AA95]">{tr("Coming")}</span>
              <CheckCircle2 className="h-4 w-4 text-[#3F6B4C] dark:text-[#7BC894]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#3F6B4C] dark:text-[#7BC894]">{attendingCount}</p>
            <p className="text-[12px] text-[#736B5E] dark:text-[#B9AA95]">
              {totalHeadcount} {tr("total people")}
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E] dark:text-[#B9AA95]">{tr("Maybe")}</span>
              <HelpCircle className="h-4 w-4 text-brand-ink" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold">{maybeCount}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E] dark:text-[#B9AA95]">{tr("Waiting Reply")}</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold">{pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E] dark:text-[#B9AA95]">{tr("Not Coming")}</span>
              <XCircle className="h-4 w-4 text-[#9A3B3B]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#9A3B3B]">{declinedCount}</p>
          </div>
        </div>

        {feedbackMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            {feedbackMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Invite Guest by Email Form */}
        <form
          onSubmit={handleAddGuest}
          className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm space-y-4 dark:border-[#342B22] dark:bg-[#1D1814]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-base font-bold">{tr("Invite Guest by Email")}</h2>
              <p className="text-[12px] text-[#736B5E] dark:text-[#B9AA95]">
                {tr("Sends an email with Accept / Decline buttons so you can see who is coming and who is not.")}
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={sendEmailInvite}
                onChange={(e) => setSendEmailInvite(e.target.checked)}
                className="h-4 w-4 rounded text-brand-ink focus:ring-[#C18B58]"
              />
              <span>{tr("Send email invitation (Accept / Decline link)")}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <input
              type="text"
              required
              placeholder={tr("Guest full name *")}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="lg:col-span-4 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
            />
            <input
              type="email"
              required={sendEmailInvite}
              placeholder={sendEmailInvite ? tr("Guest email *") : tr("Email (optional)")}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="lg:col-span-4 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
            />
            <input
              type="tel"
              placeholder={tr("Phone (optional)")}
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              className="lg:col-span-4 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
            />
            {sendEmailInvite ? (
              <input
                type="text"
                placeholder={tr("Note in email (optional)")}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className="lg:col-span-7 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
              />
            ) : (
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as any)}
                className="lg:col-span-7 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
              >
                <option value="PENDING">{tr("Waiting Reply")}</option>
                <option value="ATTENDING">{tr("Coming (Attending)")}</option>
                <option value="TENTATIVE">{tr("Maybe")}</option>
                <option value="DECLINED">{tr("Not Coming (Declined)")}</option>
              </select>
            )}
            <input
              type="number"
              min={1}
              max={20}
              title={tr("Party size")}
              aria-label={tr("Party size")}
              value={newPartySize}
              onChange={(e) => setNewPartySize(Number(e.target.value) || 1)}
              className="lg:col-span-2 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#221C17]"
            />
            <button
              type="submit"
              disabled={adding}
              className="lg:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {sendEmailInvite ? <Send className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
              <span>
                {adding
                  ? tr("Sending...")
                  : sendEmailInvite
                  ? tr("Send Invite")
                  : tr("Add Guest")}
              </span>
            </button>
          </div>
        </form>

        {/* Filter & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: tr("All") },
              { id: "attending", label: `${tr("Coming")} (${attendingCount})` },
              { id: "maybe", label: `${tr("Maybe")} (${maybeCount})` },
              { id: "pending", label: `${tr("Waiting Reply")} (${pendingCount})` },
              { id: "declined", label: `${tr("Not Coming")} (${declinedCount})` },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setFilterStatus(st.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  filterStatus === st.id
                    ? "bg-brand text-white"
                    : "border border-[#EAE3D6] bg-white text-[#736B5E] dark:border-[#342B22] dark:bg-[#1D1814] dark:text-[#B9AA95]"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-faint" />
            <input
              type="text"
              placeholder={tr("Search guest...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#EAE3D6] bg-white py-2 pl-9 pr-3 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#1D1814]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-[#EAE3D6] bg-white shadow-sm dark:border-[#342B22] dark:bg-[#1D1814]">
          {loading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : filteredGuests.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#736B5E] dark:text-[#B9AA95]">
              {tr("No guests in this view yet. Invite a guest by email above to track who is coming.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE3D6] bg-[#FAF8F5] text-[#736B5E] dark:border-[#342B22] dark:bg-[#221C17] dark:text-[#B9AA95]">
                  <tr>
                    <th className="py-3 pl-5 pr-3">{tr("Guest")}</th>
                    <th className="px-3 py-3">{tr("Party")}</th>
                    <th className="px-3 py-3">{tr("Invitation")}</th>
                    <th className="px-3 py-3">{tr("Response")}</th>
                    <th className="py-3 pl-3 pr-5 text-right">{tr("Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3D6] dark:divide-[#342B22]">
                  {filteredGuests.map((g) => (
                    <tr key={g.id}>
                      <td className="py-3.5 pl-5 pr-3">
                        <p className="font-semibold">{g.name}</p>
                        {g.email && <p className="text-[12px] text-[#736B5E] dark:text-[#B9AA95]">{g.email}</p>}
                        {g.dietaryNotes && (
                          <p className="mt-0.5 text-[11px] italic text-[#736B5E] dark:text-[#B9AA95]">
                            {tr("Note:")} {g.dietaryNotes}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={g.partySize <= 1}
                            onClick={() => handleUpdateRsvp(g.id, undefined, g.partySize - 1)}
                            className="h-5 w-5 rounded border border-[#EAE3D6] dark:border-[#342B22] text-[12px] font-bold hover:border-[#C18B58] disabled:opacity-40"
                            title={tr("Decrease seats")}
                          >
                            -
                          </button>
                          <span className="inline-flex min-w-[24px] items-center justify-center gap-1 font-semibold">
                            <Users className="h-3 w-3 text-brand-ink" />
                            {g.partySize}
                          </span>
                          <button
                            type="button"
                            disabled={g.partySize >= 20}
                            onClick={() => handleUpdateRsvp(g.id, undefined, g.partySize + 1)}
                            className="h-5 w-5 rounded border border-[#EAE3D6] dark:border-[#342B22] text-[12px] font-bold hover:border-[#C18B58] disabled:opacity-40"
                            title={tr("Increase seats")}
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-[12px] text-[#736B5E] dark:text-[#B9AA95]">
                        {g.invitationSentAt ? (
                          <span className="inline-flex items-center gap-1 text-[#3F6B4C] dark:text-[#7BC894] font-medium">
                            <Mail className="h-3 w-3" />
                            {tr("Sent")} {g.invitationSentAt}
                          </span>
                        ) : (
                          <span>{tr("Not emailed")}</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                            g.status === "attending"
                              ? "bg-[#EAF3EC] text-[#3B6448] dark:text-[#7BC894]"
                              : g.status === "declined"
                              ? "bg-red-50 text-[#9A3B3B]"
                              : g.status === "maybe"
                              ? "bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {g.status === "attending"
                            ? tr("Coming")
                            : g.status === "declined"
                            ? tr("Not Coming")
                            : g.status === "maybe"
                            ? tr("Maybe")
                            : tr("Waiting Reply")}
                        </span>
                        {g.respondedAt && (
                          <p className="mt-0.5 text-[11px] text-[#736B5E] dark:text-[#B9AA95]">
                            {g.respondedAt}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right space-x-1 whitespace-nowrap">
                        {g.email && (
                          <button
                            type="button"
                            disabled={sendingGuestId === g.id}
                            onClick={() => handleSendOrResendInvite(g.id)}
                            className="rounded-lg border border-[#C18B58]/50 bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-1 text-[12px] font-semibold text-brand-ink hover:bg-[#F3E9D8] disabled:opacity-50"
                          >
                            {sendingGuestId === g.id
                              ? tr("Sending...")
                              : g.invitationSentAt
                              ? tr("Resend Email")
                              : tr("Email Invite")}
                          </button>
                        )}
                        {(["ATTENDING", "TENTATIVE", "DECLINED"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => handleUpdateRsvp(g.id, s)}
                            className="rounded-lg border border-[#EAE3D6] bg-[#FAF8F5] px-2 py-1 text-[12px] font-medium hover:border-[#C18B58] dark:border-[#342B22] dark:bg-[#221C17]"
                          >
                            {s === "ATTENDING"
                              ? tr("Coming")
                              : s === "TENTATIVE"
                              ? tr("Maybe")
                              : tr("Not Coming")}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function EventAttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F1E9] dark:bg-[#14110E]">
          <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
        </div>
      }
    >
      <EventAttendanceContent />
    </Suspense>
  );
}
