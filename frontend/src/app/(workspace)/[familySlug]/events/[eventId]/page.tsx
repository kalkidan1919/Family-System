"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Users,
  QrCode,
  Camera,
  CheckCircle2,
  ChevronRight,
  Navigation,
  UserCheck,
  Trash2,
  Loader2,
  AlertCircle,
  Check,
  X as XIcon,
  ShieldCheck,
  Plus,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { buildOsmEmbedUrl, buildVenueNavigationUrl, findEthiopianCityFallback, gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

export default function EventDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const [eventData, setEventData] = useState<any>(null);
  const [guests, setGuests] = useState<any[]>([]);
  const [guestbook, setGuestbook] = useState<any[]>([]);
  const [eventMemories, setEventMemories] = useState<any[]>([]);
  const [pendingGuestUploads, setPendingGuestUploads] = useState<any[]>([]);
  const [moderationBusyId, setModerationBusyId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rsvpStatus, setRsvpStatus] = useState<"ATTENDING" | "DECLINED" | "TENTATIVE" | null>(null);
  const [rosterTab, setRosterTab] = useState<"ATTENDING" | "PENDING" | "TENTATIVE" | "DECLINED">("ATTENDING");
  const [rsvpSaving, setRsvpSaving] = useState(false);
  const [showRsvpFeedback, setShowRsvpFeedback] = useState(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!slug || !eventId) return;
    let mounted = true;
    async function loadAll() {
      setLoading(true);
      setErrorMsg(null);
      const [evRes, guestsRes, gbRes, meRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guestbook/`),
        apiRequest(`/api/v1/auth/me`),
      ]);
      if (!mounted) return;
      setLoading(false);

      if (!evRes.success || !evRes.data) {
        setErrorMsg(tr(evRes.error?.message || "Event not found."));
        return;
      }
      setEventData(evRes.data);

      const [memRes, modRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/?event_id=${encodeURIComponent(evRes.data.id)}`),
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/?event_id=${encodeURIComponent(evRes.data.id)}`),
      ]);
      if (!mounted) return;
      if (memRes.success && Array.isArray(memRes.data)) {
        setEventMemories(memRes.data);
      }
      if (modRes.success && Array.isArray(modRes.data)) {
        setPendingGuestUploads(modRes.data);
      }

      const guestList = guestsRes.success && Array.isArray(guestsRes.data) ? guestsRes.data : [];
      setGuests(guestList);

      if (gbRes.success && Array.isArray(gbRes.data)) {
        setGuestbook(gbRes.data);
      }

      const user = meRes.success && meRes.data?.user ? meRes.data.user : null;
      setCurrentUser(user);
      if (user?.email) {
        const myGuest = guestList.find(
          (g: any) => (g.email || "").toLowerCase() === user.email.toLowerCase()
        );
        if (myGuest?.rsvp_status) {
          setRsvpStatus(myGuest.rsvp_status);
        }
      }
    }
    loadAll();
    return () => {
      mounted = false;
    };
  }, [slug, eventId]);

  const handleRsvpChange = async (nextStatus: "ATTENDING" | "DECLINED" | "TENTATIVE") => {
    if (!currentUser?.email) {
      setRsvpError(tr("Please sign in to save your RSVP."));
      return;
    }
    setRsvpError(null);
    setRsvpSaving(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`, {
      method: "POST",
      body: JSON.stringify({
        full_name: currentUser.full_name || currentUser.email,
        email: currentUser.email,
        rsvp_status: nextStatus,
        party_size: 1,
      }),
    });
    setRsvpSaving(false);
    if (res.success && res.data) {
      setRsvpStatus(nextStatus);
      setShowRsvpFeedback(true);
      setTimeout(() => setShowRsvpFeedback(false), 2500);
      // Refresh guest list
      const guestsRes = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/guests/`);
      if (guestsRes.success && Array.isArray(guestsRes.data)) {
        setGuests(guestsRes.data);
      }
    } else {
      setRsvpError(tr(res.error?.message || "Failed to save RSVP. Please try again."));
    }
  };

  const handleModerateUpload = async (memoryId: string, action: "APPROVE" | "REJECT") => {
    setModerationBusyId(memoryId);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/${memoryId}/`, {
      method: "POST",
      body: JSON.stringify({
        action,
        notes: action === "APPROVE" ? "Approved from event details" : "Rejected from event details",
      }),
    });
    setModerationBusyId(null);
    if (res.success) {
      setPendingGuestUploads((prev) => prev.filter((item) => item.id !== memoryId));
      if (action === "APPROVE" && res.data) {
        setEventMemories((prev) => [res.data, ...prev]);
      }
    }
  };

  const handleApproveAllGuestUploads = async () => {
    for (const item of [...pendingGuestUploads]) {
      await handleModerateUpload(item.id, "APPROVE");
    }
  };

  const handleDeleteEvent = async () => {
    if (!confirm(tr("Delete this event? This cannot be undone."))) return;
    setDeleting(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`, {
      method: "DELETE",
    });
    setDeleting(false);
    if (res.success) {
      router.push(`/${slug}/events`);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to delete event."));
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F1E9] dark:bg-[#0B0B0D]">
        <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
      </div>
    );
  }

  if (errorMsg || !eventData) {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] p-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-white dark:bg-[#141417] p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
          <h2 className="mt-3 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {errorMsg || "Event not found"}
          </h2>
          <Link
            href={`/${slug}/events`}
            className="mt-5 inline-block rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white"
          >
            {tr("Back to Events")}
          </Link>
        </div>
      </div>
    );
  }

  const start = eventData.start_datetime ? new Date(eventData.start_datetime) : new Date();
  const end = eventData.end_datetime ? new Date(eventData.end_datetime) : null;
  const eth = gregorianToEthiopian(start);
  const ethiopianDate = eventData.ethiopian_date || eth?.formattedAmharic || "";
  const gregorianDate = start.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const timeRange = end
    ? `${start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} – ${end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
    : start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  const attendingGuests = guests.filter((g) => g.rsvp_status === "ATTENDING");
  const maybeGuests = guests.filter((g) => g.rsvp_status === "TENTATIVE");
  const waitingGuests = guests.filter((g) => !g.rsvp_status || g.rsvp_status === "PENDING");
  const declinedGuests = guests.filter((g) => g.rsvp_status === "DECLINED");
  const attendingCount = attendingGuests.length;
  const maybeCount = maybeGuests.length;
  const waitingCount = waitingGuests.length;
  const declinedCount = declinedGuests.length;
  const rosterByTab =
    rosterTab === "ATTENDING"
      ? attendingGuests
      : rosterTab === "PENDING"
      ? waitingGuests
      : rosterTab === "TENTATIVE"
      ? maybeGuests
      : declinedGuests;

  const navUrl = buildVenueNavigationUrl({
    latitude: eventData.location_latitude,
    longitude: eventData.location_longitude,
    venueName: eventData.location_name,
    address: eventData.location_address,
    city: eventData.location_city,
  });

  const hasCoords =
    eventData.location_latitude !== null &&
    eventData.location_latitude !== undefined &&
    eventData.location_longitude !== null &&
    eventData.location_longitude !== undefined;

  const latNum = hasCoords ? Number(eventData.location_latitude) : null;
  const lngNum = hasCoords ? Number(eventData.location_longitude) : null;
  const hasValidCoords = latNum !== null && lngNum !== null && !Number.isNaN(latNum) && !Number.isNaN(lngNum);
  const fallbackEthiopiaCenter = findEthiopianCityFallback(
    `${eventData.location_city || ""} ${eventData.location_name || ""}`
  );
  const mapEmbedUrl = hasValidCoords
    ? buildOsmEmbedUrl(latNum!, lngNum!, true, 0.01, 0.008)
    : buildOsmEmbedUrl(fallbackEthiopiaCenter.latitude, fallbackEthiopiaCenter.longitude, false, 0.07, 0.05);

  const hostName = eventData.host?.full_name || eventData.host_name || "Family Host";
  const hostEmail = eventData.host?.email || eventData.host_email || "";

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
      {/* Top Breadcrumb Nav */}
      <div className="rounded-t-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            <Link href={`/${slug}/events`} className="hover:text-brand-ink">
              {tr("Events")}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate max-w-[200px] sm:max-w-none">
              {eventData.title}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/${slug}/events/${eventData.slug || eventId}/qr`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-3.5 py-1.5 text-xs font-semibold text-brand-ink hover:bg-[#F3EAD9]"
            >
              <QrCode className="h-4 w-4" />
              <span>{tr("Event QR Card")}</span>
            </Link>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteEvent}
              className="inline-flex items-center gap-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#9A3B3B] hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{tr("Delete")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="relative h-72 w-full bg-[#343434] md:h-80">
        {eventData.cover_image_url ? (
          <img
            src={resolveMediaUrl(eventData.cover_image_url)}
            alt={eventData.title}
            className="h-full w-full object-cover opacity-85"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#3D352B] to-[#2B2B2B]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

        <div className="absolute bottom-6 left-6 right-6 mx-auto max-w-7xl md:bottom-8 md:left-10 md:right-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white capitalize">
              {tr((eventData.event_type || "reunion").toLowerCase().replace(/^./, (c: string) => c.toUpperCase()))}
            </span>
            {ethiopianDate && (
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                {ethiopianDate}
              </span>
            )}
            <span className="rounded-full bg-[#4A7C59] px-2.5 py-1 text-[12px] font-semibold text-white capitalize">
              {(eventData.status || "upcoming").toLowerCase()}
            </span>
          </div>

          <h1 className="mt-2 font-serif text-2xl font-bold text-white md:text-4xl">
            {eventData.title}
          </h1>
          {eventData.title_amharic && (
            <p className="mt-0.5 text-sm font-medium text-[#F6F1E9]/90 md:text-base">
              {eventData.title_amharic}
            </p>
          )}
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="sticky top-0 z-20 rounded-b-2xl border border-t-0 border-[#EAE3D6] dark:border-[#242429] bg-white/95 px-5 shadow-sm backdrop-blur-sm sm:px-7">
        <div className="mx-auto flex max-w-7xl items-center gap-6 kk-tabs text-xs font-semibold">
          <span className="border-b-2 border-[#C18B58] py-3.5 text-brand-ink">
            {tr("Overview & Venue")}
          </span>
          <Link
            href={`/${slug}/events/${eventData.slug || eventId}/attendance`}
            className="py-3.5 text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            {tr("RSVP Attendance")} ({attendingCount})
          </Link>
          <Link
            href={`/${slug}/events/${eventData.slug || eventId}/qr`}
            className="py-3.5 text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            {tr("Event QR Code")}
          </Link>
          <Link
            href={`/${slug}/events/${eventData.slug || eventId}/stream`}
            className="inline-flex items-center gap-1.5 py-3.5 text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            <span>{tr("Guest Photo Stream")} ({eventMemories.length})</span>
            {(pendingGuestUploads.length > 0 || (eventData.pending_memories_count || 0) > 0) && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                {pendingGuestUploads.length || eventData.pending_memories_count} {tr("pending")}
              </span>
            )}
          </Link>
          <Link
            href={`/${slug}/events/${eventData.slug || eventId}/guestbook`}
            className="py-3.5 text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          >
            {tr("Guestbook")} ({guestbook.length})
          </Link>
        </div>
      </div>

      {/* Content Layout */}
      <div className="mx-auto max-w-7xl py-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main 2-Col Content */}
          <div className="space-y-8 lg:col-span-2">
            {/* Overview & Dates */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("About This Event")}
              </h2>
              <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
                {eventData.description || tr("No additional description provided for this occasion.")}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 sm:grid-cols-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <CalendarIcon className="mt-0.5 h-4 w-4 text-brand-ink" />
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Gregorian Date")}</p>
                    <p className="text-[#736B5E] dark:text-[#A1A1AA]">{gregorianDate}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <CalendarIcon className="mt-0.5 h-4 w-4 text-brand-ink" />
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Ethiopian Calendar")}</p>
                    <p className="text-brand-ink font-medium">
                      {ethiopianDate} {eventData.ethiopian_date_english ? `(${eventData.ethiopian_date_english})` : ""}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Venue Map & Navigation */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Venue & Navigation")}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {eventData.location_name || "Venue TBA"}
                    {eventData.location_address ? ` · ${eventData.location_address}` : ""}
                  </p>
                </div>
                {navUrl && (
                  <a
                    href={navUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{tr("Navigate to Venue")}</span>
                  </a>
                )}
              </div>

              <div className="mt-4 overflow-hidden rounded-xl border border-[#EAE3D6] dark:border-[#242429]">
                <iframe
                  title={tr("Event venue map")}
                  src={mapEmbedUrl}
                  className="h-64 w-full border-0"
                />
                {!hasValidCoords && (
                  <p className="bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Showing Ethiopia city map centered on")} {fallbackEthiopiaCenter.name}
                    {eventData.location_name ? ` · ${eventData.location_name}` : ""}
                  </p>
                )}
              </div>
            </div>

            {/* Event Photos & QR Guest Uploads */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Event Guest Photos")} ({eventMemories.length})
                  </h2>
                  <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Photos shared for this gathering via the Event QR Portal—separate from your multi-generational Family Memory Vault.")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/${slug}/memories/upload?event=${encodeURIComponent(eventData.id)}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#C18B58]/40 bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1.5 text-xs font-semibold text-brand-ink hover:bg-[#F3EAD9]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tr("Add Photo")}</span>
                  </Link>
                  <Link
                    href={`/${slug}/events/${eventData.slug || eventId}/stream`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink hover:text-[#A97544]"
                  >
                    <span>{tr("Full Stream")}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {pendingGuestUploads.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <ShieldCheck className="h-4 w-4 text-amber-700" />
                      <span>{pendingGuestUploads.length} {tr("Guest QR Uploads Awaiting Approval")}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleApproveAllGuestUploads}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#4A7C59] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3B6448]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{tr("Approve All")}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pendingGuestUploads.map((m: any) => (
                      <div key={m.id} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white dark:bg-[#141417] p-2.5 text-xs">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EAE3D6] flex items-center justify-center">
                          {m.media_type === "VIDEO" && m.media_url ? (
                            <video src={resolveMediaUrl(m.media_url)} className="h-full w-full object-cover" muted />
                          ) : m.thumbnail_url || (m.media_type === "IMAGE" && m.media_url) ? (
                            <img src={resolveMediaUrl(m.thumbnail_url || m.media_url)} alt={m.title} className="h-full w-full object-cover" />
                          ) : (
                            <Camera className="h-5 w-5 text-brand-ink" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{m.uploader_name || tr("Event Guest")}</p>
                          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] truncate">{m.description || m.title}</p>
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={moderationBusyId === m.id}
                              onClick={() => handleModerateUpload(m.id, "APPROVE")}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#4A7C59] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#3B6448] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>{tr("Approve")}</span>
                            </button>
                            <button
                              type="button"
                              disabled={moderationBusyId === m.id}
                              onClick={() => handleModerateUpload(m.id, "REJECT")}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <XIcon className="h-3 w-3" />
                              <span>{tr("Reject")}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {eventMemories.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  <Camera className="mx-auto h-6 w-6 text-[#C18B58]/70" />
                  <p className="mt-2">
                    {pendingGuestUploads.length > 0
                      ? tr("Approve the pending guest uploads above to publish them to the event gallery.")
                      : tr("No published event photos yet. Share the Event QR Card or upload a photo directly.")}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {eventMemories.slice(0, 6).map((m: any) => (
                    <Link
                      key={m.id}
                      href={`/${slug}/memories/${m.id}`}
                      className="group overflow-hidden rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] hover:border-[#C18B58] transition"
                    >
                      <div className="h-32 w-full bg-[#EAE3D6] overflow-hidden flex items-center justify-center">
                        {m.media_type === "VIDEO" && m.media_url ? (
                          <video src={resolveMediaUrl(m.media_url)} className="h-full w-full object-cover" muted />
                        ) : m.thumbnail_url || (m.media_type === "IMAGE" && m.media_url) ? (
                          <img
                            src={resolveMediaUrl(m.thumbnail_url || m.media_url)}
                            alt={m.title || "Event photo"}
                            className="h-full w-full object-cover group-hover:scale-105 transition"
                          />
                        ) : (
                          <Camera className="h-6 w-6 text-brand-ink" />
                        )}
                      </div>
                      <div className="p-2 text-[12px]">
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{m.title || tr("Shared Photo")}</p>
                        <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] truncate">{m.uploader_name || tr("Family")}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Guestbook Recent Wishes */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Guestbook & Wishes")} ({guestbook.length})
                  </h2>
                  <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Messages and blessings shared by family members")}
                  </p>
                </div>
                <Link
                  href={`/${slug}/events/${eventData.slug || eventId}/guestbook`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink hover:text-[#A97544]"
                >
                  <span>{tr("Open Guestbook")}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {guestbook.length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("No guestbook entries yet. Be the first to leave a wish!")}
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {guestbook.slice(0, 3).map((entry: any) => (
                    <div key={entry.id} className="rounded-xl border border-[#F2ECE1] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 text-xs">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{entry.author_name}</p>
                      <p className="mt-1 text-[#736B5E] dark:text-[#A1A1AA]">{entry.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* User RSVP Action Card */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Your RSVP Status")}
              </h3>
              <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Let the host know if you will attend.")}
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={rsvpSaving}
                  onClick={() => handleRsvpChange("ATTENDING")}
                  className={`rounded-xl py-2.5 text-center text-xs font-semibold transition ${
                    rsvpStatus === "ATTENDING"
                      ? "bg-[#4A7C59] text-white shadow-sm"
                      : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#1C1C22]"
                  }`}
                >
                  ✓ {tr("Attending")}
                </button>
                <button
                  type="button"
                  disabled={rsvpSaving}
                  onClick={() => handleRsvpChange("TENTATIVE")}
                  className={`rounded-xl py-2.5 text-center text-xs font-semibold transition ${
                    rsvpStatus === "TENTATIVE"
                      ? "bg-brand text-white shadow-sm"
                      : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#1C1C22]"
                  }`}
                >
                  {tr("Maybe")}
                </button>
                <button
                  type="button"
                  disabled={rsvpSaving}
                  onClick={() => handleRsvpChange("DECLINED")}
                  className={`rounded-xl py-2.5 text-center text-xs font-semibold transition ${
                    rsvpStatus === "DECLINED"
                      ? "bg-[#9A3B3B] text-white shadow-sm"
                      : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#1C1C22]"
                  }`}
                >
                  {tr("Declined")}
                </button>
              </div>

              {showRsvpFeedback && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#EAF3EC] p-2.5 text-xs text-[#3F6B4C] dark:text-[#7BC894]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{tr("RSVP saved!")}</span>
                </div>
              )}
              {rsvpError && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{rsvpError}</span>
                </div>
              )}

              <div className="mt-5 border-t border-[#F2ECE1] dark:border-[#242429] pt-4 space-y-3 text-xs">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Guest Attendance Breakdown")}
                </p>

                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: "ATTENDING" as const, label: tr("Coming"), count: attendingCount, cls: "text-[#3F6B4C] dark:text-[#7BC894]" },
                    { id: "PENDING" as const, label: tr("Pending"), count: waitingCount, cls: "text-amber-700 dark:text-amber-400" },
                    { id: "TENTATIVE" as const, label: tr("Maybe"), count: maybeCount, cls: "text-brand-ink" },
                    { id: "DECLINED" as const, label: tr("Not Coming"), count: declinedCount, cls: "text-[#9A3B3B]" },
                  ].map((tab) => {
                    const active = rosterTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRosterTab(tab.id)}
                        className={`cursor-pointer flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                            : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] hover:border-[#C18B58]/60"
                        }`}
                      >
                        <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tab.label}</span>
                        <span className={`font-bold ${tab.cls}`}>{tab.count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Guest List for Selected Status */}
                <div className="rounded-xl border border-[#F2ECE1] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 max-h-44 overflow-y-auto space-y-1.5">
                  {rosterByTab.length === 0 ? (
                    <p className="py-2 text-center text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("No guests in this status yet.")}
                    </p>
                  ) : (
                    rosterByTab.map((g: any) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#141417] px-2.5 py-1.5 text-[12px] border border-[#EAE3D6]/70 dark:border-[#242429]"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                            {g.full_name}
                          </p>
                          {g.email && (
                            <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] truncate">
                              {g.email}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-brand-ink">
                          ×{g.party_size || 1}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <Link
                href={`/${slug}/events/${eventData.slug || eventId}/attendance?status=${rosterTab.toLowerCase()}`}
                className="mt-4 block w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] py-2 text-center text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6] dark:hover:bg-[#242429]"
              >
                {tr("Invite Guests by Email & Manage Attendance")}
              </Link>
            </div>

            {/* Schedule & Location Quick Info */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Schedule & Venue Summary")}
              </h3>
              <div className="mt-4 space-y-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 text-brand-ink flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {eventData.location_name || tr("Venue TBA")}
                    </p>
                    {eventData.location_address && <p className="mt-0.5">{eventData.location_address}</p>}
                    <p className="text-[12px] text-faint">
                      {[eventData.location_city, eventData.location_country].filter(Boolean).join(", ")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 text-brand-ink flex-shrink-0" />
                  <span>{timeRange}</span>
                </div>
              </div>
            </div>

            {/* Event Host (Automatic from Creator Account) */}
            <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Event Host")}
              </h3>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div className="text-xs">
                  <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{hostName}</p>
                  {hostEmail && <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{hostEmail}</p>}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
