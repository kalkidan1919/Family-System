"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  MapPin,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Loader2,
  Navigation,
  Users,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { buildVenueNavigationUrl } from "@/lib/ethiopianCalendar";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";

interface RsvpGuest {
  id: string;
  full_name: string;
  email: string;
  rsvp_status: "PENDING" | "ATTENDING" | "TENTATIVE" | "DECLINED";
  party_size: number;
  dietary_notes: string;
  personal_message: string;
  responded_at: string | null;
}

interface RsvpEvent {
  id: string;
  title: string;
  title_amharic: string;
  event_type: string;
  start_datetime: string;
  end_datetime: string | null;
  ethiopian_date: string;
  ethiopian_date_english: string;
  location_name: string;
  location_address: string;
  location_city: string;
  location_country: string;
  location_latitude: string | null;
  location_longitude: string | null;
  description: string;
  family_name: string;
  host_name: string;
}

export default function PublicEventRsvpPage() {
  const params = useParams();
  const router = useRouter();
  const token = (params?.token as string) || "";
  const { tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState<RsvpGuest | null>(null);
  const [event, setEvent] = useState<RsvpEvent | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedStatus, setSavedStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setErrorMsg("Missing invitation token.");
      return;
    }
    let mounted = true;
    async function inspect() {
      setLoading(true);
      setErrorMsg(null);
      const res = await apiRequest<{ guest: RsvpGuest; event: RsvpEvent }>(
        `/api/v1/event-rsvp/public/${encodeURIComponent(token)}/`
      );
      if (!mounted) return;
      setLoading(false);
      if (!res.success || !res.data) {
        setErrorMsg(
          res.error?.message || "This event invitation link is invalid or no longer active."
        );
        return;
      }
      setGuest(res.data.guest);
      setEvent(res.data.event);
      setNote(res.data.guest.dietary_notes || "");
    }
    inspect();
    return () => {
      mounted = false;
    };
  }, [token]);

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const handleRespond = async (nextStatus: "ATTENDING" | "TENTATIVE" | "DECLINED") => {
    setSubmitting(true);
    setErrorMsg(null);
    setSavedStatus(null);
    const res = await apiRequest<{ guest: RsvpGuest; event: RsvpEvent }>(
      `/api/v1/event-rsvp/public/${encodeURIComponent(token)}/respond/`,
      {
        method: "POST",
        body: JSON.stringify({
          rsvp_status: nextStatus,
          dietary_notes: note.trim(),
        }),
      }
    );
    setSubmitting(false);
    if (!res.success || !res.data) {
      setErrorMsg(res.error?.message || "Unable to save your response right now.");
      return;
    }
    setGuest(res.data.guest);
    setSavedStatus(nextStatus);
  };

  const formattedDate = event?.start_datetime
    ? new Date(event.start_datetime).toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  const navUrl = event
    ? buildVenueNavigationUrl({
        latitude: event.location_latitude,
        longitude: event.location_longitude,
        venueName: event.location_name,
        address: event.location_address,
        city: event.location_city,
      })
    : null;

  const reservedSeats = Math.max(1, Number(guest?.party_size || 1));

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#1D150F] text-[#2B2B2B] dark:bg-[#0B0B0D] dark:text-[#F4EDE2]">
      {/* Crisp Warm Ethiopian Gathering Backdrop with Dark Vignette (non-distracting behind elevated card) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/assets/images/heritage-coffee.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#1B140E]/60 via-[#1B140E]/45 to-[#1B140E]/75 dark:from-[#0B0B0D]/70 dark:via-[#0B0B0D]/55 dark:to-[#0B0B0D]/80"
      />

      <header className="relative z-10 border-b border-[#EAE3D6]/90 bg-white/85 px-4 py-3.5 backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/85 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              aria-label={tr("Go back")}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#5A5A5A] transition-colors hover:border-[#C18B58] hover:text-[#2B2B2B] dark:border-[#2D2D34] dark:bg-[#1A1A1F] dark:text-[#D4D4DC] dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#C18B58]" />
              <span>{tr("Back")}</span>
            </button>

            <Link href="/" className="flex items-center gap-2">
              <KinKeepLogoMark className="h-7 w-7" />
              <span className="font-serif text-lg font-bold">{tr("Adera")}</span>
            </Link>
          </div>

          <PreferenceControls compact />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-2xl px-4 py-8 sm:py-12">
        {loading ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white/95 p-12 text-center shadow-lg backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/95">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#C18B58]" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Loading event invitation...")}
            </p>
          </div>
        ) : !event || !guest ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white/95 p-10 text-center shadow-lg backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/95">
            <AlertCircle className="mx-auto h-9 w-9 text-[#9A3B3B]" />
            <h1 className="mt-3 font-serif text-xl font-bold">{tr("Invitation Unavailable")}</h1>
            <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {errorMsg || tr("This invitation link is invalid.")}
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tr("Return Home")}</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-[#EAE3D6] bg-white/95 shadow-[0_20px_60px_rgba(36,27,18,0.12)] backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/95 dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
            {/* Warm Heritage Accent Banner inside Card */}
            <div className="bg-gradient-to-r from-[#241B12] via-[#312316] to-[#3B2A1A] px-6 py-6 text-white sm:px-8 sm:py-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-[#E4BD88] border border-white/15">
                  <Sparkles className="h-3 w-3" />
                  <span>
                    {event.family_name} · {tr("Event Invitation")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C18B58]/25 px-3 py-1 text-[11px] font-semibold text-[#F7E5CE] border border-[#C18B58]/40">
                  <Users className="h-3 w-3 text-[#E4BD88]" />
                  <span>
                    {reservedSeats === 1
                      ? tr("1 Seat Reserved (Set by Host)")
                      : `${reservedSeats} ${tr("Seats Reserved (Set by Host)")}`}
                  </span>
                </span>
              </div>

              <h1 className="mt-3 font-serif text-2xl font-bold leading-snug text-white sm:text-3xl">
                {event.title}
              </h1>
              {event.title_amharic && (
                <p className="mt-1 text-sm font-medium text-[#EADBC8]">
                  {event.title_amharic}
                </p>
              )}

              <p className="mt-3 text-xs text-[#EAE3D6]/90">
                {tr("Hello")} <strong className="text-white">{guest.full_name}</strong>,{" "}
                <strong className="text-[#E4BD88]">{event.host_name}</strong>{" "}
                {tr("invited you to this gathering.")}
              </p>
            </div>

            <div className="p-6 sm:p-8">
              {guest.personal_message && (
                <blockquote className="mb-5 rounded-xl border-l-4 border-[#C18B58] bg-[#FAF5EE] px-4 py-3 text-xs italic text-[#4A4338] dark:bg-[#1F1A15] dark:text-[#E5DACB]">
                  &ldquo;{guest.personal_message}&rdquo;
                </blockquote>
              )}

              <div className="space-y-3 rounded-2xl border border-[#EAE3D6] bg-[#FAF8F5] p-4 text-xs dark:border-[#2D2620] dark:bg-[#1A1612]">
                <div className="flex items-start gap-2.5">
                  <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#C18B58]" />
                  <div>
                    <p className="font-semibold">{formattedDate}</p>
                    {event.ethiopian_date && (
                      <p className="text-[11px] font-medium text-[#C18B58]">{event.ethiopian_date}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-start justify-between gap-2.5 border-t border-[#EAE3D6]/70 pt-2.5 dark:border-[#2D2620]">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#C18B58]" />
                    <div>
                      <p className="font-semibold">{event.location_name || tr("Venue TBA")}</p>
                      <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                        {[event.location_address, event.location_city, event.location_country]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                  </div>
                  {navUrl && (
                    <a
                      href={navUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#C18B58] border border-[#EAE3D6] hover:border-[#C18B58] dark:bg-[#141417] dark:border-[#2D2620]"
                    >
                      <Navigation className="h-3 w-3" />
                      <span>{tr("Directions")}</span>
                    </a>
                  )}
                </div>
              </div>

              {event.description && (
                <p className="mt-4 whitespace-pre-line text-xs leading-relaxed text-[#736B5E] dark:text-[#B9AA95]">
                  {event.description}
                </p>
              )}

              {errorMsg && (
                <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {(savedStatus || guest.rsvp_status !== "PENDING") && (
                <div
                  className={`mt-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                    guest.rsvp_status === "ATTENDING"
                      ? "border-emerald-200 bg-[#EAF3EC] text-[#3B6448]"
                      : guest.rsvp_status === "DECLINED"
                      ? "border-red-200 bg-red-50 text-[#9A3B3B]"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {guest.rsvp_status === "ATTENDING" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : guest.rsvp_status === "DECLINED" ? (
                    <XCircle className="h-4 w-4 shrink-0" />
                  ) : (
                    <HelpCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {guest.rsvp_status === "ATTENDING"
                      ? tr("Your response: Coming (Attending)")
                      : guest.rsvp_status === "DECLINED"
                      ? tr("Your response: Not Coming (Declined)")
                      : tr("Your response: Maybe")}
                  </span>
                </div>
              )}

              <div className="mt-6 space-y-4 border-t border-[#EAE3D6] pt-6 dark:border-[#242429]">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    {tr("Note for Host (Optional)")}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={tr("e.g. Dietary needs, fasting food, or arrival time")}
                    className="w-full rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs focus:border-[#C18B58] focus:outline-none dark:border-[#342B22] dark:bg-[#1E1A16]"
                  />
                </div>

                <div>
                  <p className="mb-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Will you be coming?")}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRespond("ATTENDING")}
                      className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-xs font-semibold transition ${
                        guest.rsvp_status === "ATTENDING"
                          ? "bg-[#4A7C59] text-white shadow-sm"
                          : "border border-[#4A7C59]/40 bg-[#EAF3EC] text-[#3B6448] hover:bg-[#DCEDE0]"
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{tr("Accept — I'm Coming")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRespond("TENTATIVE")}
                      className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-xs font-semibold transition ${
                        guest.rsvp_status === "TENTATIVE"
                          ? "bg-[#C18B58] text-white shadow-sm"
                          : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                      }`}
                    >
                      <HelpCircle className="h-4 w-4" />
                      <span>{tr("Maybe")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRespond("DECLINED")}
                      className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-xs font-semibold transition ${
                        guest.rsvp_status === "DECLINED"
                          ? "bg-[#9A3B3B] text-white shadow-sm"
                          : "border border-red-200 bg-red-50 text-[#9A3B3B] hover:bg-red-100"
                      }`}
                    >
                      <XCircle className="h-4 w-4" />
                      <span>{tr("Decline — Not Coming")}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
