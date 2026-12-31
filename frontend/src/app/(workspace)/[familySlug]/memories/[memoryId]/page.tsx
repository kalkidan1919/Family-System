"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Users,
  Download,
  Share2,
  Edit3,
  Layers,
  ChevronLeft,
  ChevronRight,
  Check,
  FileText,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

interface MemoryDetail {
  id: string;
  title: string;
  description: string;
  media_type: "IMAGE" | "DOCUMENT" | "AUDIO" | "VIDEO";
  media_url: string;
  thumbnail_url: string;
  event_id: string | null;
  event_title: string | null;
  linked_persons: Array<{ id: string; first_name: string; father_name?: string; birth_year?: number }>;
  albums: Array<{ id: string; title: string; slug: string }>;
  taken_at: string | null;
  taken_year: number | null;
  ethiopian_date?: {
    formatted_amharic?: string;
    formatted_english?: string;
  } | null;
  taken_at_is_approximate: boolean;
  location_name: string;
  uploader_name: string;
  created_at: string;
}

export default function MemoryDetailPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const memoryId = (params?.memoryId as string) || "";

  const [memory, setMemory] = useState<MemoryDetail | null>(null);
  const [siblingIds, setSiblingIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    if (!slug || !memoryId) return;
    async function loadMemory() {
      setLoading(true);
      setError(null);
      const [detailRes, listRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/${memoryId}/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/`),
      ]);

      if (detailRes.success && detailRes.data) {
        setMemory(detailRes.data);
      } else {
        setMemory(null);
        setError(tr(detailRes.error?.message || "Memory not found."));
      }

      if (listRes.success && Array.isArray(listRes.data)) {
        setSiblingIds(listRes.data.map((m: any) => m.id));
      }
      setLoading(false);
    }
    loadMemory();
  }, [slug, memoryId]);

  const handleCopyShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  const currentIdx = siblingIds.indexOf(memoryId);
  const prevId =
    siblingIds.length > 1 && currentIdx >= 0
      ? siblingIds[(currentIdx - 1 + siblingIds.length) % siblingIds.length]
      : null;
  const nextId =
    siblingIds.length > 1 && currentIdx >= 0
      ? siblingIds[(currentIdx + 1) % siblingIds.length]
      : null;

  if (loading) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-12 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
        <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Loading memory details...")}</p>
      </div>
    );
  }

  if (error || !memory) {
    return (
      <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-12 text-center shadow-sm">
        <AlertCircle className="mx-auto h-10 w-10 text-[#9A3B3B]" />
        <h2 className="mt-3 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {tr("Memory Unavailable")}
        </h2>
        <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{error || tr("This memory could not be loaded.")}</p>
        <Link
          href={`/${slug}/memories`}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{tr("Return to Memory Vault")}</span>
        </Link>
      </div>
    );
  }

  const localEth = memory.taken_at ? gregorianToEthiopian(memory.taken_at) : null;
  const ethAmharic = memory.ethiopian_date?.formatted_amharic || localEth?.formattedAmharic || "";
  const ethEnglish = memory.ethiopian_date?.formatted_english || localEth?.formattedEnglish || "";
  const gregorianText = memory.taken_at
    ? new Date(memory.taken_at + "T00:00:00").toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : memory.taken_year
    ? `${memory.taken_year}`
    : "Date not specified";

  const isImageDocument =
    memory.media_type === "DOCUMENT" &&
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(memory.media_url);

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <span>{tr("Memory Vault")}</span>
                {memory.albums[0] && (
                  <>
                    <span>/</span>
                    <span>{memory.albums[0].title}</span>
                  </>
                )}
              </div>
              <h1 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] sm:text-xl">
                {memory.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6]"
            >
              {copiedShare ? (
                <Check className="h-4 w-4 text-[#3F6B4C] dark:text-[#7BC894]" />
              ) : (
                <Share2 className="h-4 w-4 text-brand-ink" />
              )}
              <span>{copiedShare ? tr("Link Copied") : tr("Share")}</span>
            </button>

            <Link
              href={`/${slug}/memories/${memory.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
            >
              <Edit3 className="h-4 w-4 text-brand-ink" />
              <span>{tr("Edit Details")}</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main Visual Frame (2 cols) */}
          <div className="space-y-4 lg:col-span-2">
            <div className="relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-3xl border border-[#EAE3D6] bg-[#1E1E1E] p-4 shadow-md md:min-h-[560px]">
              {(memory.media_type === "IMAGE" || isImageDocument) && memory.media_url ? (
                <img
                  src={resolveMediaUrl(memory.media_url)}
                  alt={memory.title}
                  className="max-h-[520px] w-auto rounded-xl object-contain"
                />
              ) : memory.media_type === "VIDEO" && memory.media_url ? (
                <video
                  controls
                  src={resolveMediaUrl(memory.media_url)}
                  className="max-h-[520px] w-full rounded-xl"
                />
              ) : memory.media_type === "AUDIO" && memory.media_url ? (
                <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141417] p-6 text-center shadow-lg">
                  <p className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{memory.title}</p>
                  <audio controls src={resolveMediaUrl(memory.media_url)} className="mt-4 w-full" />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center p-8 text-center text-white">
                  <FileText className="h-14 w-14 text-brand-ink" />
                  <p className="mt-3 font-serif text-lg font-semibold">{memory.title}</p>
                  {memory.media_url && (
                    <a
                      href={resolveMediaUrl(memory.media_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
                    >
                      {tr("Open Document")}
                    </a>
                  )}
                </div>
              )}

              {prevId && (
                <Link aria-label={tr("Previous")}
                  href={`/${slug}/memories/${prevId}`}
                  className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white hover:bg-black/80 transition backdrop-blur-sm"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Link>
              )}
              {nextId && (
                <Link aria-label={tr("Next")}
                  href={`/${slug}/memories/${nextId}`}
                  className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white hover:bg-black/80 transition backdrop-blur-sm"
                >
                  <ChevronRight className="h-5 w-5" />
                </Link>
              )}
            </div>

            {/* Bottom Actions under Media */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-6 py-3.5 shadow-sm">
              {memory.media_url ? (
                <a
                  href={memory.media_url}
                  download={memory.title || "adera-memory"}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                >
                  <Download className="h-4 w-4 text-brand-ink" />
                  <span>{tr("Download Original File")}</span>
                </a>
              ) : (
                <span className="text-xs text-faint">{tr("No downloadable file attached")}</span>
              )}

              <div className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Uploaded by")} {memory.uploader_name} ·{" "}
                {new Date(memory.created_at).toLocaleDateString()}
              </div>
            </div>
          </div>

          {/* Right Sidebar: Context & Connections */}
          <div className="space-y-6">
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 text-[12px] font-semibold uppercase tracking-wider text-brand-ink">
                {tr(memory.media_type)}
              </span>
              <h2 className="mt-3 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {memory.title}
              </h2>

              <div className="mt-5 space-y-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                <div className="flex items-start gap-2.5">
                  <Calendar className="mt-0.5 h-4 w-4 text-brand-ink flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {gregorianText}
                      {memory.taken_at_is_approximate ? ` (${tr("Approximate")})` : ""}
                    </p>
                    {ethAmharic && (
                      <p className="text-[12px] text-faint">
                        {ethAmharic}
                        {ethEnglish ? ` • ${ethEnglish}` : ""}
                      </p>
                    )}
                  </div>
                </div>

                {memory.location_name && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 text-brand-ink flex-shrink-0" />
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{memory.location_name}</p>
                  </div>
                )}

                {memory.albums.length > 0 && (
                  <div className="flex items-start gap-2.5">
                    <Layers className="mt-0.5 h-4 w-4 text-brand-ink flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr("Album")}: {memory.albums[0].title}
                      </p>
                      <Link
                        href={`/${slug}/albums/${memory.albums[0].id}`}
                        className="text-[12px] text-brand-ink hover:underline"
                      >
                        {tr("Open Album")} &rarr;
                      </Link>
                    </div>
                  </div>
                )}

                {memory.event_id && memory.event_title && (
                  <div className="flex items-start gap-2.5">
                    <Calendar className="mt-0.5 h-4 w-4 text-brand-ink flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Event")}: {memory.event_title}</p>
                      <Link
                        href={`/${slug}/events/${memory.event_id}`}
                        className="text-[12px] text-brand-ink hover:underline"
                      >
                        {tr("View Event")} &rarr;
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {memory.description && (
                <div className="mt-5 border-t border-[#F2ECE1] dark:border-[#242429] pt-4 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
                  <p>{memory.description}</p>
                </div>
              )}
            </div>

            {/* Tagged Relatives */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand-ink" />
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Tagged Family Members")} ({memory.linked_persons.length})
                </h3>
              </div>

              {memory.linked_persons.length === 0 ? (
                <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("No relatives tagged yet. Click Edit Details to tag family members.")}
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {memory.linked_persons.map((person) => (
                    <Link
                      key={person.id}
                      href={`/${slug}/tree/person/${person.id}`}
                      className="flex items-center justify-between rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 transition hover:border-[#C18B58]"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {`${person.first_name || ""} ${person.father_name || ""}`.trim()}
                        </p>
                        {person.birth_year && (
                          <p className="text-[12px] text-brand-ink">{tr("Born")} {person.birth_year}</p>
                        )}
                      </div>
                      <span className="text-xs text-brand-ink font-semibold">{tr("View Profile")} &rarr;</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
