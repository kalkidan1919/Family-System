"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Sparkles, Camera, Loader2, QrCode } from "lucide-react";
import { apiRequest } from "@/services/api";

export default function EventMemoryStreamPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";

  const [eventData, setEventData] = useState<any>(null);
  const [memories, setMemories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !eventId) return;
    let mounted = true;
    async function load() {
      setLoading(true);
      const evRes = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`);
      if (!mounted) return;
      if (evRes.success && evRes.data) {
        setEventData(evRes.data);
        const memRes = await apiRequest(
          `/api/v1/families/by-slug/${slug}/memories/?event=${encodeURIComponent(evRes.data.id)}`
        );
        if (mounted && memRes.success && Array.isArray(memRes.data)) {
          setMemories(memRes.data);
        }
      }
      setLoading(false);
    }
    load();
    return () => {
      mounted = false;
    };
  }, [slug, eventId]);

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#2B2B2B]">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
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
                {eventData?.title || "Celebration Memory Stream"}
              </h1>
            </div>
          </div>

          <Link
            href={`/${slug}/events/${eventId}/qr`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
          >
            <QrCode className="h-4 w-4" />
            <span>Open Guest Upload QR</span>
          </Link>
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
              Share the Event QR Card so guests and family members can upload photos to this stream.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {memories.map((m) => (
              <div key={m.id} className="overflow-hidden rounded-2xl border border-[#EAE3D6] bg-white shadow-sm">
                {m.media_url && (
                  <img src={m.media_url} alt={m.title || "Event memory"} className="h-52 w-full object-cover" />
                )}
                <div className="p-4">
                  <p className="font-serif text-sm font-bold text-[#2B2B2B]">{m.title || "Shared Memory"}</p>
                  {m.caption && <p className="mt-1 text-xs text-[#736B5E]">{m.caption}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
