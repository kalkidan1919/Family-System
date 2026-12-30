"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Users,
  QrCode,
  Plus,
  Search,
  Sparkles,
  ChevronRight,
  Camera,
  CalendarDays,
  List,
  Navigation,
  UserCheck,
  Loader2,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { buildVenueNavigationUrl, gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

interface FamilyEvent {
  id: string;
  slug: string;
  title: string;
  titleAmharic?: string;
  category: "holiday" | "wedding" | "birthday" | "reunion" | "memorial" | "graduation" | "celebration";
  status: "upcoming" | "past" | "happening_today";
  dateFormatted: string;
  ethiopianDate: string;
  ethiopianDateEnglish: string;
  time: string;
  location: string;
  address: string;
  city: string;
  country: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  attendeesCount: number;
  rsvpdYesCount: number;
  memoryUploadsCount: number;
  qrEnabled: boolean;
  coverImage: string;
  hostName: string;
  hostEmail: string;
  description: string;
}

export default function FamilyEventsPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "upcoming" | "past">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");

  useEffect(() => {
    if (!slug) return;
    let mounted = true;
    async function fetchEvents() {
      setLoading(true);
      setErrorMsg(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/`);
      if (!mounted) return;
      setLoading(false);

      if (!res.success) {
        setErrorMsg(tr(res.error?.message || "Could not load family events."));
        setEvents([]);
        return;
      }

      const rawList = Array.isArray(res.data) ? res.data : [];
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      const mapped: FamilyEvent[] = rawList.map((e: any) => {
        const typeLower = (e.event_type || "reunion").toLowerCase();
        const cat = (
          ["holiday", "wedding", "birthday", "reunion", "memorial", "graduation", "celebration"].includes(typeLower)
            ? typeLower
            : "reunion"
        ) as FamilyEvent["category"];

        const start = e.start_datetime ? new Date(e.start_datetime) : new Date();
        const end = e.end_datetime ? new Date(e.end_datetime) : null;
        const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
        const isPast = e.status === "COMPLETED" || e.status === "CANCELLED" || startDay < todayStart;
        const isToday = startDay.getTime() === todayStart.getTime();
        const eth = gregorianToEthiopian(start);

        const startTimeStr = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
        const endTimeStr = end ? end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";

        return {
          id: e.id,
          slug: e.slug || e.id,
          title: e.title,
          titleAmharic: e.title_amharic || "",
          category: cat,
          status: isPast ? "past" : isToday ? "happening_today" : "upcoming",
          dateFormatted: start.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
          ethiopianDate: e.ethiopian_date || eth?.formattedAmharic || "",
          ethiopianDateEnglish: e.ethiopian_date_english || eth?.formattedEnglish || "",
          time: endTimeStr ? `${startTimeStr} – ${endTimeStr}` : startTimeStr,
          location: e.location_name || e.location_address || "Venue TBA",
          address: e.location_address || "",
          city: e.location_city || "",
          country: e.location_country || "",
          latitude: e.location_latitude,
          longitude: e.location_longitude,
          attendeesCount: e.guest_count || 0,
          rsvpdYesCount: e.attending_count || 0,
          memoryUploadsCount: e.memories_count || 0,
          qrEnabled: Boolean(e.enable_guest_uploads),
          coverImage: resolveMediaUrl(e.cover_image_url),
          hostName: e.host?.full_name || e.host_name || "Family Host",
          hostEmail: e.host?.email || e.host_email || "",
          description: e.description || "",
        };
      });
      setEvents(mapped);
    }
    fetchEvents();
    return () => {
      mounted = false;
    };
  }, [slug]);

  const upcomingCount = events.filter((e) => e.status !== "past").length;
  const pastCount = events.filter((e) => e.status === "past").length;

  const filteredEvents = events.filter((evt) => {
    if (activeTab === "upcoming" && evt.status === "past") return false;
    if (activeTab === "past" && evt.status !== "past") return false;
    if (selectedCategory !== "all" && evt.category !== selectedCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = evt.title.toLowerCase().includes(q);
      const matchAmharic = evt.titleAmharic?.toLowerCase().includes(q);
      const matchCity = evt.city.toLowerCase().includes(q);
      const matchVenue = evt.location.toLowerCase().includes(q);
      const matchHost = evt.hostName.toLowerCase().includes(q);
      if (!matchTitle && !matchAmharic && !matchCity && !matchVenue && !matchHost) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]">
      {/* Top Header */}
      <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-6 shadow-sm sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-brand-ink uppercase">
              <Sparkles className="h-4 w-4" />
              <span>{t("nav.events", "Events")}</span>
            </div>
            <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#F4EDE2] md:text-3xl">
              {t("events.title", "Family Events & Gatherings")}
            </h1>
            <p className="mt-1 text-sm text-[#736B5E] dark:text-[#B9AA95]">
              {t("events.subtitle", "Plan ceremonies, graduations, weddings, and collect guest photos with a private QR portal.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/${slug}/events/new`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{t("events.createNew", "Create Event")}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto max-w-7xl py-8">
        {/* Controls Bar: Tabs, Search, View Switcher */}
        <div className="flex flex-col gap-4 border-b border-[#EAE3D6] dark:border-[#242429] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 rounded-xl bg-[#EFE9DF] p-1 dark:bg-[#1C1C22]">
            <button
              onClick={() => setActiveTab("all")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === "all"
                  ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                  : "text-[#665E52] hover:text-[#2B2B2B] dark:text-[#A1A1AA] dark:hover:text-white"
              }`}
            >
              {tr("All Occasions")} ({events.length})
            </button>
            <button
              onClick={() => setActiveTab("upcoming")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === "upcoming"
                  ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                  : "text-[#665E52] hover:text-[#2B2B2B] dark:text-[#A1A1AA] dark:hover:text-white"
              }`}
            >
              {tr("Upcoming")} ({upcomingCount})
            </button>
            <button
              onClick={() => setActiveTab("past")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                activeTab === "past"
                  ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                  : "text-[#665E52] hover:text-[#2B2B2B] dark:text-[#A1A1AA] dark:hover:text-white"
              }`}
            >
              {tr("Past Archive")} ({pastCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-faint" />
              <input
                type="text"
                placeholder={tr("Search events, venues, hosts...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-9 pr-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] transition focus:border-[#C18B58] focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-1">
              <button
                onClick={() => setViewMode("cards")}
                title={tr("Grid Cards")}
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "cards" ? "bg-[#F6F1E9] dark:bg-[#0B0B0D] text-brand-ink" : "text-[#736B5E] dark:text-[#A1A1AA]"
                }`}
              >
                <CalendarDays className="h-4 w-4" />
              </button>
              <button
                onClick={() => setViewMode("list")}
                title={tr("List View")}
                className={`rounded-lg p-1.5 transition ${
                  viewMode === "list" ? "bg-[#F6F1E9] dark:bg-[#0B0B0D] text-brand-ink" : "text-[#736B5E] dark:text-[#A1A1AA]"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Category Filter Dropdown */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="events-category-filter"
              className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]"
            >
              {tr("Category:")}
            </label>
            <select
              id="events-category-filter"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
            >
              <option value="all">{tr("All Event Types")}</option>
              <option value="holiday">{tr("Holidays (በዓላት)")}</option>
              <option value="wedding">{tr("Weddings (ሰርግ)")}</option>
              <option value="birthday">{tr("Milestone Birthdays (ልደት)")}</option>
              <option value="reunion">{tr("Reunions (መገናኛ)")}</option>
              <option value="graduation">{tr("Graduations (ምረቃ)")}</option>
              <option value="memorial">{tr("Memorials (መታሰቢያ)")}</option>
            </select>
          </div>
          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Events coordinate upcoming gatherings, venue directions, RSVPs, and live guest QR photo feeds.")}
          </p>
        </div>

        {errorMsg && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Events Grid / List */}
        {loading ? (
          <div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white/80 p-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Loading family events...")}</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="mt-12 rounded-2xl border border-dashed border-[#D5CBB9] bg-white/70 p-12 text-center">
            <CalendarIcon className="mx-auto h-12 w-12 text-[#C18B58]/60" />
            <h3 className="mt-3 font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {events.length === 0 ? tr("No family events created yet") : tr("No matching events")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {events.length === 0
                ? tr("Create your first real family occasion with date conversion, venue map navigation, and a scannable guest QR code.")
                : tr("Try adjusting your search query or filter tags.")}
            </p>
            {events.length === 0 && (
              <Link
                href={`/${slug}/events/new`}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
              >
                <Plus className="h-4 w-4" />
                <span>{tr("Create First Event")}</span>
              </Link>
            )}
          </div>
        ) : viewMode === "cards" ? (
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredEvents.map((evt) => {
              const navUrl = buildVenueNavigationUrl({
                latitude: evt.latitude,
                longitude: evt.longitude,
                venueName: evt.location,
                address: evt.address,
                city: evt.city,
              });
              return (
                <div
                  key={evt.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                >
                  {/* Event Cover Image */}
                  <div className="relative h-48 w-full bg-[#EAE3D6]">
                    {evt.coverImage ? (
                      <img
                        src={evt.coverImage}
                        alt={evt.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F3EAD9] to-[#E6D7BE]">
                        <CalendarIcon className="h-12 w-12 text-[#C18B58]/60" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

                    <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] backdrop-blur-sm">
                      <span className="capitalize">{tr(evt.category)}</span>
                    </div>

                    {evt.qrEnabled && (
                      <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[12px] font-medium text-white shadow-sm">
                        <QrCode className="h-3.5 w-3.5" />
                        <span>{tr("QR Active")}</span>
                      </div>
                    )}

                    <div className="absolute bottom-3 left-3 right-3 text-white">
                      <p className="text-[12px] font-medium text-[#F6F1E9]/95">
                        {evt.ethiopianDate}
                      </p>
                      <p className="text-xs font-semibold">{evt.dateFormatted}</p>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-2">
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] group-hover:text-brand-ink transition">
                        {evt.title}
                      </h3>
                      {evt.titleAmharic && (
                        <p className="text-xs font-medium text-brand-ink">
                          {evt.titleAmharic}
                        </p>
                      )}
                    </div>

                    {evt.description && (
                      <p className="line-clamp-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                        {evt.description}
                      </p>
                    )}

                    <div className="mt-4 space-y-2 border-t border-[#F2ECE1] dark:border-[#242429] pt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-brand-ink flex-shrink-0" />
                        <span>{evt.time}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-brand-ink flex-shrink-0" />
                          <span className="truncate">
                            {evt.location}{evt.city && !evt.location.includes(evt.city) ? `, ${evt.city}` : ""}
                          </span>
                        </div>
                        {navUrl && (
                          <a
                            href={navUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FAF5EE] dark:bg-[#241E17] px-2 py-0.5 text-[11px] font-semibold text-brand-ink hover:bg-[#F3EAD9]"
                          >
                            <Navigation className="h-3 w-3" />
                            <span>{tr("Directions")}</span>
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-3.5 w-3.5 text-brand-ink flex-shrink-0" />
                        <span className="truncate">{tr("Hosted by")} {evt.hostName}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-brand-ink" />
                          <span>{evt.rsvpdYesCount} {tr("Attending")} ({evt.attendeesCount})</span>
                        </div>
                        <div className="flex items-center gap-1 text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                          <Camera className="h-3.5 w-3.5 text-brand-ink" />
                          <span>{evt.memoryUploadsCount} {tr("uploads")}</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions Bar */}
                    <div className="mt-5 flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-4">
                      <Link
                        href={`/${slug}/events/${evt.slug}/qr`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] transition hover:bg-[#EAE3D6]"
                      >
                        <QrCode className="h-3.5 w-3.5 text-brand-ink" />
                        <span>{tr("Event QR")}</span>
                      </Link>

                      <Link
                        href={`/${slug}/events/${evt.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink transition hover:text-[#A97544]"
                      >
                        <span>{tr("Manage Event")}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-8 divide-y divide-[#EAE3D6] dark:divide-[#242429] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417]">
            {filteredEvents.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between transition hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                <div className="flex items-start gap-4">
                  <div className="relative h-16 w-20 flex-shrink-0 overflow-hidden rounded-xl bg-[#EAE3D6]">
                    {evt.coverImage ? (
                      <img src={evt.coverImage} alt={evt.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <CalendarIcon className="h-6 w-6 text-[#C18B58]/60" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-brand-ink">
                        {evt.category}
                      </span>
                      <span className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
                        {evt.dateFormatted} · {evt.ethiopianDate}
                      </span>
                    </div>
                    <Link
                      href={`/${slug}/events/${evt.slug}`}
                      className="mt-0.5 block font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-brand-ink"
                    >
                      {evt.title}
                    </Link>
                    <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Host:")} {evt.hostName} • {evt.location}{evt.city ? `, ${evt.city}` : ""} • {evt.rsvpdYesCount} attending
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Link
                    href={`/${slug}/events/${evt.slug}/qr`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#EAE3D6] dark:border-[#242429] px-3 py-1.5 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6]"
                  >
                    <QrCode className="h-3.5 w-3.5 text-brand-ink" />
                    <span>QR</span>
                  </Link>
                  <Link
                    href={`/${slug}/events/${evt.slug}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-dark"
                  >
                    <span>{tr("View Hub")}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
