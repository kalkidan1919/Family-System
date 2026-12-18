"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
  respondedAt?: string;
}

export default function EventAttendancePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const [eventTitle, setEventTitle] = useState("Event Attendance");
  const [guests, setGuests] = useState<GuestRsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newStatus, setNewStatus] = useState<"ATTENDING" | "TENTATIVE" | "DECLINED" | "PENDING">("ATTENDING");
  const [newPartySize, setNewPartySize] = useState(1);
  const [adding, setAdding] = useState(false);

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
      respondedAt: g.responded_at
        ? new Date(g.responded_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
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

  const handleUpdateRsvp = async (guestId: string, rsvp_status: string) => {
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/events/${eventId}/guests/${guestId}/rsvp/`,
      {
        method: "PATCH",
        body: JSON.stringify({ rsvp_status }),
      }
    );
    if (res.success && res.data) {
      setGuests((prev) => prev.map((g) => (g.id === guestId ? mapGuest(res.data) : g)));
    }
  };

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`, {
      method: "POST",
      body: JSON.stringify({
        full_name: newName.trim(),
        email: newEmail.trim(),
        rsvp_status: newStatus,
        party_size: newPartySize,
      }),
    });
    setAdding(false);
    if (res.success && res.data) {
      setGuests((prev) => {
        const exists = prev.some((x) => x.id === res.data.id);
        return exists ? prev.map((x) => (x.id === res.data.id ? mapGuest(res.data) : x)) : [...prev, mapGuest(res.data)];
      });
      setNewName("");
      setNewEmail("");
      setNewPartySize(1);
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
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B]">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/events/${eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B]">
                {tr("RSVP & Attendance Tracking")}
              </h1>
              <p className="text-xs text-[#736B5E]">
                {eventTitle} · {tr("Total Attending Headcount:")} {totalHeadcount}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] hover:bg-[#EAE3D6]"
          >
            {copiedLink ? <Check className="h-4 w-4 text-[#4A7C59]" /> : <Copy className="h-4 w-4 text-[#C18B58]" />}
            <span>{copiedLink ? tr("Event Link Copied") : tr("Copy Event Link")}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-8 md:px-10 space-y-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E]">{tr("Confirmed")}</span>
              <CheckCircle2 className="h-4 w-4 text-[#4A7C59]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#4A7C59]">{attendingCount}</p>
            <p className="mt-0.5 text-[11px] text-[#736B5E]">{totalHeadcount} {tr("total headcount")}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E]">{tr("Maybe")}</span>
              <HelpCircle className="h-4 w-4 text-[#C18B58]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#C18B58]">{maybeCount}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E]">{tr("Awaiting")}</span>
              <Clock className="h-4 w-4 text-[#736B5E]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#2B2B2B]">{pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#736B5E]">{tr("Declined")}</span>
              <Users className="h-4 w-4 text-[#9A3B3B]" />
            </div>
            <p className="mt-2 font-serif text-2xl font-bold text-[#9A3B3B]">{declinedCount}</p>
          </div>
        </div>

        {/* Add Guest Form */}
        <form
          onSubmit={handleAddGuest}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EAE3D6] bg-white p-5 shadow-sm sm:grid-cols-5"
        >
          <input
            type="text"
            required
            placeholder={tr("Guest full name *")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#C18B58] focus:outline-none"
          />
          <input
            type="email"
            placeholder={tr("Email (optional)")}
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#C18B58] focus:outline-none"
          />
          <select
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as any)}
            className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#C18B58] focus:outline-none"
          >
            <option value="ATTENDING">{tr("Attending")}</option>
            <option value="TENTATIVE">{tr("Maybe")}</option>
            <option value="PENDING">{tr("Pending")}</option>
            <option value="DECLINED">{tr("Declined")}</option>
          </select>
          <input
            type="number"
            min={1}
            max={20}
            value={newPartySize}
            onChange={(e) => setNewPartySize(Number(e.target.value) || 1)}
            className="rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#C18B58] focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{adding ? tr("Adding...") : tr("Add Guest")}</span>
          </button>
        </form>

        {/* Filter & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {["all", "attending", "maybe", "pending", "declined"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize ${
                  filterStatus === st
                    ? "bg-[#C18B58] text-white"
                    : "border border-[#EAE3D6] bg-white text-[#736B5E]"
                }`}
              >
                {tr(st.toUpperCase())}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A89F91]" />
            <input
              type="text"
              placeholder={tr("Search guest...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#EAE3D6] bg-white py-2 pl-9 pr-3 text-xs focus:border-[#C18B58] focus:outline-none"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-[#EAE3D6] bg-white shadow-sm">
          {loading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-6 w-6 animate-spin text-[#C18B58]" />
            </div>
          ) : filteredGuests.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#736B5E]">
              {tr("No guests in this event roster yet. Add a guest above or update your RSVP on the event page.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE3D6] bg-[#FAF8F5] text-[#736B5E]">
                  <tr>
                    <th className="py-3 pl-5 pr-3">{tr("Guest")}</th>
                    <th className="px-3 py-3">{tr("Party Size")}</th>
                    <th className="px-3 py-3">{tr("Status")}</th>
                    <th className="py-3 pl-3 pr-5 text-right">{tr("Update RSVP")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3D6]">
                  {filteredGuests.map((g) => (
                    <tr key={g.id}>
                      <td className="py-3.5 pl-5 pr-3">
                        <p className="font-semibold text-[#2B2B2B]">{g.name}</p>
                        {g.email && <p className="text-[11px] text-[#736B5E]">{g.email}</p>}
                      </td>
                      <td className="px-3 py-3.5">{g.partySize}</td>
                      <td className="px-3 py-3.5 capitalize font-semibold">{tr(g.status.toUpperCase())}</td>
                      <td className="py-3.5 pl-3 pr-5 text-right space-x-1">
                        {(["ATTENDING", "TENTATIVE", "DECLINED"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => handleUpdateRsvp(g.id, s)}
                            className="rounded-lg border border-[#EAE3D6] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-medium hover:border-[#C18B58]"
                          >
                            {s === "ATTENDING" ? tr("Attending") : s === "TENTATIVE" ? tr("Maybe") : tr("Declined")}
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
