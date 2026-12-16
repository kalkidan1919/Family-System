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
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";

export default function EventMemoryStreamPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const [eventData, setEventData] = useState<any>(null);
  const [memories, setMemories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadStream = useCallback(async (isRefresh = false) => {
    if (!slug || !eventId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    const evRes = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`);
    if (evRes.success && evRes.data) {
      setEventData(evRes.data);
      const memRes = await apiRequest(
        `/api/v1/families/by-slug/${slug}/memories/?event_id=${encodeURIComponent(evRes.data.id)}`
      );
      if (memRes.success && Array.isArray(memRes.data)) {
        setMemories(memRes.data);
      } else {
        setMemories([]);
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, [slug, eventId]);

  useEffect(() => {
    loadStream(false);
  }, [loadStream]);

  const ethDate =
    eventData?.ethiopian_date ||
    (eventData?.start_datetime ? gregorianToEthiopian(eventData.start_datetime)?.formattedAmharic : "");

  return (
    <div className="bg-[#F6F1E9] text-[#2B2B2B] rounded-2xl">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10 rounded-t-2xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/events/${eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C18B58]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Event Memory Stream</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B]">
                {eventData?.title || "Event Memory Stream"}
              </h1>
              {eventData && (
                <p className="text-[11px] text-[#736B5E] flex items-center gap-1.5 mt-0.5">
                  <Calendar className="h-3 w-3 text-[#C18B58]" />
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#2B2B2B] hover:bg-[#EAE3D6]"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#C18B58] ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            {eventData?.id && (
              <Link
                href={`/${slug}/memories/upload?event=${encodeURIComponent(eventData.id)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C18B58] bg-[#FAF5EE] px-3.5 py-2 text-xs font-semibold text-[#C18B58] hover:bg-[#F3EAD9]"
              >
                <Plus className="h-4 w-4" />
                <span>Upload Memory</span>
              </Link>
            )}
            <Link
              href={`/${slug}/events/${eventId}/qr`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
            >
              <QrCode className="h-4 w-4" />
              <span>Open Guest Upload QR</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-8 md:px-10">
        {loading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
          </div>
        ) : memories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D5CBB9] bg-white p-12 text-center">
            <Camera className="mx-auto h-10 w-10 text-[#C18B58]/60" />
            <h3 className="mt-3 font-serif text-lg font-semibold text-[#2B2B2B]">
              No event memories uploaded yet
            </h3>
            <p className="mt-1 text-xs text-[#736B5E]">
              Upload a memory directly or share the Event QR Card so guests can contribute photos to this stream.
            </p>
            {eventData?.id && (
              <div className="mt-5 flex justify-center gap-3">
                <Link
                  href={`/${slug}/memories/upload?event=${encodeURIComponent(eventData.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A97544]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Memory to Event</span>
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
                  className="group overflow-hidden rounded-2xl border border-[#EAE3D6] bg-white shadow-sm transition hover:border-[#C18B58] hover:shadow-md"
                >
                  <div className="h-52 w-full bg-[#EAE3D6] flex items-center justify-center overflow-hidden">
                    {isImg && m.media_url ? (
                      <img
                        src={m.media_url}
                        alt={m.title || "Event memory"}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : type === "VIDEO" && m.media_url ? (
                      <Film className="h-10 w-10 text-[#C18B58]" />
                    ) : type === "AUDIO" ? (
                      <Volume2 className="h-10 w-10 text-[#C18B58]" />
                    ) : (
                      <FileText className="h-10 w-10 text-[#C18B58]" />
                    )}
                  </div>
                  <div className="p-4">
                    <p className="font-serif text-sm font-bold text-[#2B2B2B] group-hover:text-[#C18B58]">
                      {m.title || "Shared Memory"}
                    </p>
                    {m.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#736B5E]">{m.description}</p>
                    )}
                    <div className="mt-3 flex items-center justify-between text-[11px] text-[#A89F91]">
                      <span>By {m.uploader_name || "Family Member"}</span>
                      <span className="font-semibold text-[#C18B58]">Open &rarr;</span>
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
