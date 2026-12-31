"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Calendar as CalendarIcon,
  MapPin,
  QrCode,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Upload,
  Search,
  Loader2,
  AlertCircle,
  UserCheck,
  Navigation,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import {
  ETHIOPIAN_CITIES,
  buildOsmEmbedUrl,
  buildVenueNavigationUrl,
  findEthiopianCityFallback,
  getTodayLocalIso,
  gregorianToEthiopian,
} from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

interface LocationSuggestion {
  place_id: string;
  name: string;
  display_name: string;
  address: string;
  city: string;
  country: string;
  latitude: string | null;
  longitude: string | null;
}

interface HostUser {
  id?: string;
  full_name: string;
  email: string;
}

export default function CreateEventPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { t, tr } = useLanguage();

  const todayIso = useMemo(() => getTodayLocalIso(), []);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Basics, Gregorian + Auto Ethiopian Date, Cover Upload
  const [title, setTitle] = useState("");
  const [titleAmharic, setTitleAmharic] = useState("");
  const [category, setCategory] = useState("reunion");
  const [date, setDate] = useState(todayIso);
  const [startTime, setStartTime] = useState("11:00");
  const [endTime, setEndTime] = useState("17:00");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);

  // Step 2: Real Location Search & Auto Host
  const [locationQuery, setLocationQuery] = useState("");
  const [locationResults, setLocationResults] = useState<LocationSuggestion[]>([]);
  const [searchingLocation, setSearchingLocation] = useState(false);
  const [venueName, setVenueName] = useState("");
  const [city, setCity] = useState("Addis Ababa");
  const [country, setCountry] = useState("Ethiopia");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<string | null>(null);
  const [longitude, setLongitude] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState("");
  const [hostUser, setHostUser] = useState<HostUser | null>(null);

  // Step 3: QR Settings
  const [enableQrGuestUpload, setEnableQrGuestUpload] = useState(true);
  const [requireModeration, setRequireModeration] = useState(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [createdEventSlug, setCreatedEventSlug] = useState("");
  const [createdEventTitle, setCreatedEventTitle] = useState("");

  // Auto-calculated Ethiopian date from Gregorian date
  const ethiopianInfo = useMemo(() => gregorianToEthiopian(date), [date]);

  // Load current user automatically as event host
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("kinkeep_user");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.email) {
            setHostUser({
              id: parsed.id,
              full_name: parsed.full_name || parsed.email,
              email: parsed.email,
            });
          }
        }
      } catch {
        // ignore invalid cached JSON
      }
    }
    async function loadMe() {
      const res = await apiRequest<{ user: HostUser }>("/api/v1/auth/me");
      if (res.success && res.data?.user) {
        setHostUser({
          id: res.data.user.id,
          full_name: res.data.user.full_name || res.data.user.email,
          email: res.data.user.email,
        });
      }
    }
    loadMe();
  }, []);

  // Debounced real location search
  useEffect(() => {
    const q = locationQuery.trim();
    if (!slug || q.length < 2) {
      setLocationResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingLocation(true);
      const res = await apiRequest<LocationSuggestion[]>(
        `/api/v1/families/by-slug/${slug}/events/locations/search/?q=${encodeURIComponent(q)}`
      );
      setSearchingLocation(false);
      if (res.success && Array.isArray(res.data)) {
        setLocationResults(res.data);
      } else {
        setLocationResults([]);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [locationQuery, slug]);

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingCover(true);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/cover/upload/`, {
        method: "POST",
        body: formData,
      });
      setUploadingCover(false);
      if (!res.success || !res.data?.url) {
        setErrorMsg(tr(res.error?.message || "Failed to upload event picture."));
        return;
      }
      setCoverUrl(res.data.url);
    } catch {
      setUploadingCover(false);
      setErrorMsg(tr("Network error while uploading event picture."));
    }
  };

  const handleSelectLocation = (loc: LocationSuggestion) => {
    setVenueName(loc.name);
    setAddress(loc.address);
    setCity(loc.city || loc.name);
    setCountry(loc.country || "");
    setLatitude(loc.latitude);
    setLongitude(loc.longitude);
    setPlaceId(loc.place_id);
    setLocationQuery(loc.display_name);
    setLocationResults([]);
  };

  const handleDateChange = (val: string) => {
    setErrorMsg(null);
    if (val && val < todayIso) {
      setErrorMsg(t("events.pastDateError", "Past dates cannot be selected. Choose today or a future date."));
      return;
    }
    setDate(val);
  };

  const handleNext = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (step === 1) {
      if (!title.trim()) {
        setErrorMsg(t("events.requiredTitleDate", "Event title and start date/time are required."));
        return;
      }
      if (!date || date < todayIso) {
        setErrorMsg(t("events.pastDateError", "Past dates cannot be selected. Choose today or a future date."));
        return;
      }
      if (startTime && endTime && endTime <= startTime) {
        setErrorMsg(tr("End time must be after start time."));
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!venueName.trim()) {
        setErrorMsg(tr("Please search and select a venue location (or enter a venue name)."));
        return;
      }
      setStep(3);
      return;
    }

    setIsSubmitting(true);
    const eventTypeMap: Record<string, string> = {
      holiday: "HOLIDAY",
      wedding: "WEDDING",
      birthday: "BIRTHDAY",
      reunion: "REUNION",
      graduation: "GRADUATION",
      memorial: "MEMORIAL",
    };

    const tzOffsetMinutes = -new Date().getTimezoneOffset();
    const sign = tzOffsetMinutes >= 0 ? "+" : "-";
    const absH = String(Math.floor(Math.abs(tzOffsetMinutes) / 60)).padStart(2, "0");
    const absM = String(Math.abs(tzOffsetMinutes) % 60).padStart(2, "0");
    const tzSuffix = `${sign}${absH}:${absM}`;

    const payload: Record<string, any> = {
      title: title.trim(),
      title_amharic: titleAmharic.trim(),
      event_type: eventTypeMap[category] || "REUNION",
      start_datetime: `${date}T${startTime || "10:00"}:00${tzSuffix}`,
      end_datetime: endTime ? `${date}T${endTime}:00${tzSuffix}` : null,
      ethiopian_date: ethiopianInfo?.formattedAmharic || "",
      location_name: venueName.trim(),
      location_address: address.trim(),
      location_city: city.trim() || "Addis Ababa",
      location_country: country.trim() || "Ethiopia",
      location_latitude: latitude ? Number(latitude).toFixed(6) : null,
      location_longitude: longitude ? Number(longitude).toFixed(6) : null,
      location_place_id: placeId,
      description: description.trim(),
      cover_image_url: coverUrl,
      enable_guest_uploads: enableQrGuestUpload,
      require_guest_upload_moderation: requireModeration,
    };

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!res.success || !res.data) {
      setIsSubmitting(false);
      const details = res.error?.details;
      const firstDetail =
        details && typeof details === "object"
          ? Object.values(details).flat()[0]
          : null;
      setErrorMsg(
        (firstDetail ? String(firstDetail) : null) ||
          res.error?.message ||
          "Could not create event. Please check your inputs."
      );
      return;
    }

    const created = res.data;
    const eventSlugOrId = created.slug || created.id;

    // Auto-generate a real QR token if guest uploads are enabled and cache it for immediate viewing
    if (enableQrGuestUpload) {
      const qrRes = await apiRequest(
        `/api/v1/families/by-slug/${slug}/events/${created.id}/qr-tokens/`,
        {
          method: "POST",
          body: JSON.stringify({
            label: `${created.title} QR`,
            expires_in_days: 30,
            max_uploads: 300,
          }),
        }
      );
      if (qrRes.success && qrRes.data?.qr_token && typeof window !== "undefined") {
        localStorage.setItem(
          `kinkeep_event_qr_${created.id}`,
          qrRes.data.qr_token
        );
      }
    }

    setIsSubmitting(false);
    setCreatedEventSlug(eventSlugOrId);
    setCreatedEventTitle(created.title);
    setIsSuccess(true);
  };

  const navUrl = buildVenueNavigationUrl({
    latitude,
    longitude,
    venueName,
    address,
    city,
  });

  const fallbackCityCenter = useMemo(
    () => findEthiopianCityFallback(`${venueName} ${city} ${address}`),
    [venueName, city, address]
  );

  const hasExactCoords =
    Boolean(latitude) &&
    Boolean(longitude) &&
    !Number.isNaN(Number(latitude)) &&
    !Number.isNaN(Number(longitude));

  const mapEmbedUrl = hasExactCoords
    ? buildOsmEmbedUrl(Number(latitude), Number(longitude), true, 0.01, 0.008)
    : buildOsmEmbedUrl(fallbackCityCenter.latitude, fallbackCityCenter.longitude, false, 0.08, 0.06);

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-5 sm:px-7">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/events`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#B9AA95] transition hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("events.newTitle", "Create Family Event")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Step")} {step} {tr("of")} 3:{" "}
                {step === 1
                  ? tr("Event Details, Calendar & Picture")
                  : step === 2
                  ? tr("Venue Map & Host Account")
                  : tr("QR Portal & Permissions")}
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition ${
                  step === s
                    ? "bg-brand text-white"
                    : step > s
                    ? "bg-[#4A7C59] text-white"
                    : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#736B5E] dark:text-[#A1A1AA]"
                }`}
              >
                {step > s ? <CheckCircle2 className="h-4 w-4" /> : s}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl py-8">
        {isSuccess ? (
          <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm sm:p-12">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Event Created Successfully!")}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              &ldquo;{createdEventTitle}&rdquo; {tr("is now saved in your family events list with its picture, Ethiopian & Gregorian date, venue navigation, and QR code.")}
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={`/${slug}/events/${createdEventSlug}/qr`}
                className="inline-flex items-center gap-2 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-5 py-2.5 text-xs font-semibold text-brand-ink hover:bg-[#F3EAD9]"
              >
                <QrCode className="h-4 w-4" />
                <span>{tr("View & Download QR Card")}</span>
              </Link>
              <Link
                href={`/${slug}/events/${createdEventSlug}`}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                <span>{tr("Open Event Details")}</span>
              </Link>
              <Link
                href={`/${slug}/events`}
                className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                <span>{tr("Back to Events Tab")}</span>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleNext} className="space-y-8">
            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {step === 1 && (
              <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  1. {tr("Event Basics, Calendar & Picture")}
                </h2>
                <p className="mt-0.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Pick today or any future Gregorian date — the Ethiopian calendar date updates automatically.")}
                </p>

                <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Event Title (English)")} *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={tr("e.g. Family Reunion Dinner")}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Amharic Title (optional)")}
                    </label>
                    <input
                      type="text"
                      data-keyboard-mode="amharic"
                      placeholder={tr("e.g. የቤተሰብ መሰብሰቢያ")}
                      value={titleAmharic}
                      onChange={(e) => setTitleAmharic(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Category")} *
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    >
                      <option value="reunion">{tr("Family Homecoming & Reunion")}</option>
                      <option value="holiday">{tr("Holiday / Traditional Feast")}</option>
                      <option value="wedding">{tr("Traditional Wedding / Melse")}</option>
                      <option value="birthday">{tr("Milestone Birthday")}</option>
                      <option value="graduation">{tr("Graduation")}</option>
                      <option value="memorial">{tr("Memorial / Tazya")}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Date (Gregorian — Today or Future Only)")} *
                    </label>
                    <input
                      type="date"
                      required
                      min={todayIso}
                      value={date}
                      onChange={(e) => handleDateChange(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2 rounded-xl border border-[#C18B58]/30 bg-[#FAF5EE] dark:bg-[#241E17] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <CalendarIcon className="h-4 w-4 text-brand-ink" />
                      <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Ethiopian Calendar Date (Auto-calculated):")}</span>
                    </div>
                    <div className="text-xs font-bold text-brand-ink">
                      {ethiopianInfo
                        ? `${ethiopianInfo.formattedAmharic} · ${ethiopianInfo.formattedEnglish}`
                        : tr("Select a valid Gregorian date")}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Start Time")} *
                    </label>
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("End Time")}
                    </label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Event Description & Notes")}
                    </label>
                    <textarea
                      rows={3}
                      placeholder={tr("Share schedule highlights, dress code, or arrival instructions...")}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* Upload Event Cover / Profile Picture */}
                <div className="mt-6 border-t border-[#EAE3D6] dark:border-[#242429] pt-5">
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Event Profile / Cover Picture")}
                  </label>
                  <p className="mt-0.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Upload a PNG, JPG, or WebP picture (up to 5 MB) for this event card and banner.")}
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverFileChange}
                    className="hidden"
                  />

                  <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
                    {coverUrl ? (
                      <div className="relative h-32 w-52 overflow-hidden rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F]">
                        <img
                          src={resolveMediaUrl(coverUrl)}
                          alt="Event cover preview"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setCoverUrl("")}
                          className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white hover:bg-black"
                          title={tr("Remove picture")}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-5 py-4 text-xs font-semibold text-brand-ink transition hover:bg-[#F3EAD9] disabled:opacity-50"
                    >
                      {uploadingCover ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{tr("Uploading picture...")}</span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4" />
                          <span>{coverUrl ? tr("Change Event Picture") : tr("Upload Event Picture")}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  2. {tr("Real Venue Location & Event Host")}
                </h2>
                <p className="mt-0.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Search for a real venue so attendees can navigate directly to the event. The host is linked automatically to your account.")}
                </p>

                {/* Real Location Search */}
                <div className="mt-6 relative">
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Search Real Venue / Location")} *
                  </label>
                  <div className="relative mt-1.5">
                    <Search className="absolute left-3.5 top-3 h-4 w-4 text-faint" />
                    <input
                      type="text"
                      placeholder={tr("Type a hotel, hall, landmark, or street...")}
                      value={locationQuery}
                      onChange={(e) => setLocationQuery(e.target.value)}
                      className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] py-2.5 pl-10 pr-10 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                    {searchingLocation && (
                      <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-brand-ink" />
                    )}
                  </div>

                  {locationResults.length > 0 && (
                    <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-lg">
                      {locationResults.map((loc) => (
                        <button
                          key={loc.place_id}
                          type="button"
                          onClick={() => handleSelectLocation(loc)}
                          className="flex w-full items-start gap-2.5 border-b border-[#F2ECE1] dark:border-[#242429] px-4 py-2.5 text-left text-xs hover:bg-[#FAF5EE] dark:hover:bg-[#241E17]"
                        >
                          <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-ink" />
                          <div>
                            <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{loc.name}</p>
                            <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] line-clamp-2">{loc.display_name}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Venue Name")} *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={tr("Selected venue name")}
                      value={venueName}
                      onChange={(e) => setVenueName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("City / Region")}
                    </label>
                    <input
                      type="text"
                      placeholder={tr("e.g. Addis Ababa")}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Full Address")}
                    </label>
                    <input
                      type="text"
                      placeholder={tr("Full street address or coordinates")}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mr-1">
                    {tr("Quick Ethiopia city map:")}
                  </span>
                  {ETHIOPIAN_CITIES.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        setCity(c.name);
                        setCountry("Ethiopia");
                        setLatitude(String(c.latitude));
                        setLongitude(String(c.longitude));
                        if (!venueName.trim()) setVenueName(c.name);
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-[12px] transition ${
                        city === c.name
                          ? "border-[#C18B58] bg-[#FAF5EE] font-semibold text-brand-ink"
                          : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>

                {mapEmbedUrl && (
                  <div className="mt-5 overflow-hidden rounded-xl border border-[#EAE3D6] dark:border-[#242429]">
                    <iframe
                      title={tr("Selected venue map preview")}
                      src={mapEmbedUrl}
                      className="h-48 w-full border-0"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2 text-xs">
                      <span className="text-[#736B5E] dark:text-[#A1A1AA]">
                        {hasExactCoords
                          ? `${tr("Coordinates:")} ${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}`
                          : `${tr("Ethiopia-centered map:")} ${fallbackCityCenter.name}`}
                      </span>
                      {navUrl && (
                        <a
                          href={navUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>{tr("Test Navigation Link")}</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Automatic Event Host from Logged-in User */}
                <div className="mt-6 border-t border-[#EAE3D6] dark:border-[#242429] pt-5">
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Event Host (Automatically linked to your account)")}
                  </label>
                  <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF5EE] dark:bg-[#241E17] px-4 py-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                      <UserCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {hostUser?.full_name || "Authenticated Family Member"}
                      </p>
                      <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                        {hostUser?.email || "Automatically assigned from your signed-in account"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  3. QR Code &amp; Guest Upload Settings
                </h2>
                <p className="mt-0.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Adera automatically generates a functional, downloadable, and printable QR code for this event.")}
                </p>

                <div className="mt-6 space-y-4">
                  <div className="flex items-start justify-between rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4">
                    <div className="flex gap-3">
                      <QrCode className="mt-0.5 h-5 w-5 text-brand-ink" />
                      <div>
                        <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Enable Guest QR Upload Portal")}
                        </h4>
                        <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                          {tr("Generates a unique QR token link so attendees can scan and upload photos.")}
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableQrGuestUpload}
                      onChange={(e) => setEnableQrGuestUpload(e.target.checked)}
                      className="h-4 w-4 rounded text-brand-ink focus:ring-[#C18B58]"
                    />
                  </div>

                  <div className="flex items-start justify-between rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4">
                    <div className="flex gap-3">
                      <ShieldCheck className="mt-0.5 h-5 w-5 text-brand-ink" />
                      <div>
                        <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Require Host Moderation Before Public Stream")}
                        </h4>
                        <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                          {tr("Guest uploads wait in the review inbox until approved by a host.")}
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={requireModeration}
                      onChange={(e) => setRequireModeration(e.target.checked)}
                      className="h-4 w-4 rounded text-brand-ink focus:ring-[#C18B58]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Form Nav Buttons */}
            <div className="flex items-center justify-between">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((step - 1) as 1 | 2 | 3)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Previous Step")}
                </button>
              ) : (
                <div />
              )}

              <button
                type="submit"
                disabled={isSubmitting || uploadingCover}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
              >
                {isSubmitting ? (
                  <span>{tr("Publishing Event...")}</span>
                ) : step === 3 ? (
                  <span>{tr("Publish & Generate QR")}</span>
                ) : (
                  <span>{tr("Continue to Step")} {step + 1}</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
