"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Layers,
  Plus,
  Play,
  ChevronRight,
  ChevronLeft,
  X,
  Loader2,
  AlertCircle,
  FileText,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbumPhoto {
  id: string;
  title: string;
  mediaType: string;
  imageUrl: string;
  date: string;
  location: string;
  people: string[];
}

export default function AlbumDetailPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const albumId = (params?.albumId as string) || "";

  const [albumData, setAlbumData] = useState<any>(null);
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSlideshowOpen, setIsSlideshowOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    if (!slug || !albumId) return;
    let active = true;
    async function loadAlbum() {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/albums/${albumId}/`);
      if (!active) return;
      if (res.success && res.data) {
        setAlbumData(res.data);
        const rawMemories = Array.isArray(res.data.memories) ? res.data.memories : [];
        setPhotos(
          rawMemories.map((m: any) => ({
            id: m.id,
            title: m.title || "Memory",
            mediaType: m.media_type || "IMAGE",
            imageUrl: m.thumbnail_url || m.media_url || "",
            date: m.taken_at
              ? new Date(m.taken_at + "T00:00:00").toLocaleDateString()
              : m.taken_year
              ? `${m.taken_year}`
              : "Date not set",
            location: m.location_name || "",
            people: Array.isArray(m.linked_persons)
              ? m.linked_persons.map((p: any) => `${p.first_name || ""} ${p.father_name || ""}`.trim())
              : [],
          }))
        );
      } else {
        setError(tr(res.error?.message || "Album not found."));
      }
      setLoading(false);
    }
    loadAlbum();
    return () => {
      active = false;
    };
  }, [slug, albumId]);

  if (loading) {
    return (
      <div className="flex min-h-[380px] items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417]">
        <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
      </div>
    );
  }

  if (error || !albumData) {
    return (
      <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-12 text-center shadow-sm">
        <AlertCircle className="mx-auto h-10 w-10 text-[#9A3B3B]" />
        <h2 className="mt-3 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Album Not Found")}</h2>
        <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{error || tr("Unable to load this album.")}</p>
        <Link
          href={`/${slug}/albums`}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{tr("Back to Albums")}</span>
        </Link>
      </div>
    );
  }

  const bannerImage = albumData.cover_media_url || photos[0]?.imageUrl || "";

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      <div className="rounded-t-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/albums`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <span>{tr("Family Albums")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{albumData.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {photos.length > 0 && (
              <button
                onClick={() => {
                  setSlideIndex(0);
                  setIsSlideshowOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6]"
              >
                <Play className="h-3.5 w-3.5 text-brand-ink" />
                <span>{tr("Slideshow")}</span>
              </button>
            )}
            <Link
              href={`/${slug}/memories/upload`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{tr("Add Photos")}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Album Banner */}
      <div className="relative h-56 w-full rounded-b-2xl bg-[#2B2B2B] md:h-64 overflow-hidden">
        {bannerImage && (
          <img
            src={resolveMediaUrl(bannerImage)}
            alt={albumData.title}
            className="h-full w-full object-cover opacity-75"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
        <div className="absolute bottom-6 left-6 right-6 mx-auto max-w-7xl md:bottom-8 md:left-10 md:right-10">
          <span className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white">
            {photos.length} {tr("Items")}
          </span>
          <h2 className="mt-2 font-serif text-2xl font-bold text-white md:text-3xl">
            {albumData.title}
          </h2>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        {albumData.description && (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm mb-8">
            <p className="text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">{albumData.description}</p>
          </div>
        )}

        {photos.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#D5CBB9] bg-white/80 p-12 text-center">
            <Layers className="mx-auto h-10 w-10 text-[#C18B58]/70" />
            <h3 className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("No Memories in This Album Yet")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Upload a memory and assign it to this album, or use Batch Select in the Memory Vault.")}
            </p>
            <Link
              href={`/${slug}/memories/upload`}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>{tr("Upload Memory")}</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
            {photos.map((photo) => (
              <Link
                key={photo.id}
                href={`/${slug}/memories/${photo.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm transition hover:shadow-md"
              >
                <div className="relative h-60 w-full bg-[#EAE3D6] flex items-center justify-center overflow-hidden">
                  {photo.imageUrl && photo.mediaType === "IMAGE" ? (
                    <img
                      src={resolveMediaUrl(photo.imageUrl)}
                      alt={photo.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <FileText className="h-10 w-10 text-brand-ink" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition" />
                  <span className="absolute bottom-2.5 left-3 text-[12px] font-medium text-white opacity-0 group-hover:opacity-100 transition">
                    {photo.date}
                    {photo.location ? ` · ${photo.location}` : ""}
                  </span>
                </div>

                <div className="p-4">
                  <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] group-hover:text-brand-ink transition">
                    {photo.title}
                  </h3>
                  {photo.people.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {photo.people.map((p, i) => (
                        <span
                          key={i}
                          className="rounded-full bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] px-2 py-0.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Slideshow Modal */}
      {isSlideshowOpen && photos.length > 0 && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
          <div className="flex items-center justify-between px-8 py-5">
            <span className="font-serif text-lg font-bold">
              {albumData.title} &bull; Slideshow ({slideIndex + 1}/{photos.length})
            </span>
            <button aria-label={tr("Close")}
              onClick={() => setIsSlideshowOpen(false)}
              className="rounded-full bg-white/10 p-2 hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex-1 flex items-center justify-center px-16">
            {photos[slideIndex]?.imageUrl ? (
              <img
                src={resolveMediaUrl(photos[slideIndex].imageUrl)}
                alt={photos[slideIndex].title}
                className="max-h-[75vh] max-w-full object-contain rounded-xl"
              />
            ) : (
              <FileText className="h-16 w-16 text-brand-ink" />
            )}
            <button aria-label={tr("Previous")}
              onClick={() => setSlideIndex((i) => (i - 1 + photos.length) % photos.length)}
              className="absolute left-6 rounded-full bg-white/15 p-3 hover:bg-white/25"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button aria-label={tr("Next")}
              onClick={() => setSlideIndex((i) => (i + 1) % photos.length)}
              className="absolute right-6 rounded-full bg-white/15 p-3 hover:bg-white/25"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>
          <div className="py-4 text-center text-sm font-serif">
            {photos[slideIndex]?.title}
          </div>
        </div>
      )}
    </div>
  );
}
