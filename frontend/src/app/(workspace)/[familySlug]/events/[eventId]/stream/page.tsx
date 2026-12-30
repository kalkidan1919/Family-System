"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Sparkles,
  Camera,
  Loader2,
  QrCode,
  Plus,
  RefreshCw,
  FileText,
  Volume2,
  Film,
  Calendar,
  ShieldCheck,
  Check,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

export default function EventMemoryStreamPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";
  const { t, tr } = useLanguage();

  const [eventData, setEventData] = useState<any>(null);
  const [memories, setMemories] = useState<any[]>([]);
  const [pendingUploads, setPendingUploads] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadStream = useCallback(async (isRefresh = false) => {
    if (!slug || !eventId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    const evRes = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`);
    if (evRes.success && evRes.data) {
      setEventData(evRes.data);
      const [memRes, modRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/?event_id=${encodeURIComponent(evRes.data.id)}`),
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/?event_id=${encodeURIComponent(evRes.data.id)}`),
      ]);
      if (memRes.success && Array.isArray(memRes.data)) {
        setMemories(memRes.data);
      } else {
        setMemories([]);
      }
      if (modRes.success && Array.isArray(modRes.data)) {
        setPendingUploads(modRes.data);
      } else {
        setPendingUploads([]);
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, [slug, eventId]);

  useEffect(() => {
    loadStream(false);
  }, [loadStream]);

  const handleModerate = async (memoryId: string, action: "APPROVE" | "REJECT") => {
    setBusyId(memoryId);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/${memoryId}/`, {
      method: "POST",
      body: JSON.stringify({
        action,
        notes: action === "APPROVE" ? "Approved in event stream" : "Rejected in event stream",
      }),
    });
    setBusyId(null);
    if (res.success) {
      setPendingUploads((prev) => prev.filter((item) => item.id !== memoryId));
      if (action === "APPROVE" && res.data) {
        setMemories((prev) => [res.data, ...prev]);
      }
    }
  };

  const handleApproveAll = async () => {
    for (const item of [...pendingUploads]) {
      await handleModerate(item.id, "APPROVE");
    }
  };

  const ethDate =
    eventData?.ethiopian_date ||
    (eventData?.start_datetime ? gregorianToEthiopian(eventData.start_datetime)?.formattedAmharic : "");

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/events/${eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tr("Event Memory Stream")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {eventData?.title || tr("Event Memory Stream")}
              </h1>
              {eventData && (
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] flex items-center gap-1.5 mt-0.5">
                  <Calendar className="h-3 w-3 text-brand-ink" />
                  <span>
                    {new Date(eventData.start_datetime).toLocaleDateString()}
                    {ethDate ? ` · ${ethDate}` : ""}
                    {eventData.location_name ? ` · ${eventData.location_name}` : ""}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadStream(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6]"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-brand-ink ${refreshing ? "animate-spin" : ""}`} />
              <span>{tr("Refresh")}</span>
            </button>
            {eventData?.id && (
              <Link
                href={`/${slug}/memories/upload?event=${encodeURIComponent(eventData.id)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] px-3.5 py-2 text-xs font-semibold text-brand-ink hover:bg-[#F3EAD9]"
              >
                <Plus className="h-4 w-4" />
                <span>{tr("Upload Memory")}</span>
              </Link>
            )}
            <Link
              href={`/${slug}/events/${eventId}/qr`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <QrCode className="h-4 w-4" />
              <span>{tr("Open Guest Upload QR")}</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8 space-y-6">
        {/* Pending QR Guest Uploads Waiting Approval */}
        {!loading && pendingUploads.length > 0 && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
                  <ShieldCheck className="h-4 w-4" />
                  <span>{pendingUploads.length} · {tr("Guest QR Uploads Waiting Approval")}</span>
                </div>
                <p className="text-xs text-amber-900 mt-0.5">
                  {tr("Photos uploaded via this event's QR code stay here until you approve them into the gallery.")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleApproveAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#3B6448]"
              >
                <Check className="h-4 w-4" />
                <span>{tr("Approve All")} ({pendingUploads.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pendingUploads.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-2xl border border-amber-200 bg-white dark:bg-[#141417] shadow-sm">
                  <div className="h-44 w-full bg-[#EAE3D6] flex items-center justify-center overflow-hidden">
                    {m.thumbnail_url || m.media_url ? (
                      <img src={resolveMediaUrl(m.thumbnail_url || m.media_url)} alt={m.title} className="h-full w-full object-cover" />
                    ) : (
                      <Camera className="h-8 w-8 text-brand-ink" />
                    )}
                  </div>
                  <div className="p-4 text-xs space-y-2">
                    <p className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{m.uploader_name || tr("Family Member")}</p>
                    <p className="text-[#736B5E] dark:text-[#A1A1AA] line-clamp-2">{m.description || m.title}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleModerate(m.id, "APPROVE")}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#4A7C59] py-2 font-semibold text-white hover:bg-[#3B6448] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{tr("Approve & Publish")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleModerate(m.id, "REJECT")}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 px-3 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>{tr("Reject")}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
          </div>
        ) : memories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D5CBB9] bg-white dark:bg-[#141417] p-12 text-center">
            <Camera className="mx-auto h-10 w-10 text-[#C18B58]/60" />
            <h3 className="mt-3 font-serif text-lg font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {pendingUploads.length > 0
                ? tr("Guest photos are waiting approval above")
                : tr("No event memories uploaded yet")}
            </h3>
            {eventData?.id && (
              <div className="mt-5 flex justify-center gap-3">
                <Link
                  href={`/${slug}/memories/upload?event=${encodeURIComponent(eventData.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
                >
                  <Plus className="h-4 w-4" />
                  <span>{tr("Add Memory to Event")}</span>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {memories.map((m) => {
              const type = (m.media_type || "IMAGE").toUpperCase();
              const isImg =
                type === "IMAGE" ||
                (type === "DOCUMENT" && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(m.media_url || ""));
              return (
                <Link
                  key={m.id}
                  href={`/${slug}/memories/${m.id}`}
                  className="group overflow-hidden rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm transition hover:border-[#C18B58] hover:shadow-md"
                >
                  <div className="h-52 w-full bg-[#EAE3D6] flex items-center justify-center overflow-hidden">
                    {isImg && m.media_url ? (
                      <img
                        src={resolveMediaUrl(m.media_url)}
                        alt={m.title || "Event memory"}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : type === "VIDEO" && m.media_url ? (
                      <Film className="h-10 w-10 text-brand-ink" />
                    ) : type === "AUDIO" ? (
                      <Volume2 className="h-10 w-10 text-brand-ink" />
                    ) : (
                      <FileText className="h-10 w-10 text-brand-ink" />
                    )}
                  </div>
                  <div className="p-4">
                    <p className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] group-hover:text-brand-ink">
                      {m.title || "Shared Memory"}
                    </p>
                    {m.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{m.description}</p>
                    )}
                    <div className="mt-3 flex items-center justify-between text-[12px] text-faint">
                      <span>{tr("By")} {m.uploader_name || tr("Family Member")}</span>
                      <span className="font-semibold text-brand-ink">{tr("Open")} &rarr;</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
