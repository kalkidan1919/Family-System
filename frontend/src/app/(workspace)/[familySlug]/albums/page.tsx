"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Layers,
  Plus,
  Search,
  ChevronRight,
  ArrowLeft,
  FolderOpen,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbumItem {
  id: string;
  slug: string;
  title: string;
  coverImage: string;
  itemCount: number;
  description: string;
  createdAt: string;
}

export default function FamilyAlbumsPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!slug) return;
    let mounted = true;
    async function loadAlbums() {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/albums/`);
      if (!mounted) return;
      if (res.success && Array.isArray(res.data)) {
        const live: AlbumItem[] = res.data.map((a: any) => ({
          id: a.id,
          slug: a.slug || a.id,
          title: a.title,
          coverImage:
            a.cover_media_url ||
            a.memories?.[0]?.thumbnail_url ||
            a.memories?.[0]?.media_url ||
            "",
          itemCount: a.memory_count ?? (Array.isArray(a.memories) ? a.memories.length : 0),
          description: a.description || "",
          createdAt: a.created_at ? new Date(a.created_at).toLocaleDateString() : "",
        }));
        setAlbums(live);
      } else {
        setAlbums([]);
        if (!res.success) {
          setError(tr(res.error?.message || "Unable to load family albums."));
        }
      }
      setLoading(false);
    }
    loadAlbums();
    return () => {
      mounted = false;
    };
  }, [slug]);

  const filteredAlbums = albums.filter((alb) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      alb.title.toLowerCase().includes(q) ||
      alb.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-6 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#B9AA95] transition hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <Layers className="h-4 w-4" />
                <span>{t("nav.albums", "Albums")}</span>
              </div>
              <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#F4EDE2] md:text-3xl">
                {t("albums.title", "Family Photo Albums")}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/albums/new`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{t("albums.createNew", "New Album")}</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D6] dark:border-[#242429] pb-6">
          <div className="relative min-w-[260px] sm:min-w-[320px]">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-faint" />
            <input
              type="text"
              placeholder={tr("Search albums by name or description...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-10 pr-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] focus:border-[#C18B58] focus:outline-none"
            />
          </div>

          <span className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
            {filteredAlbums.length} {filteredAlbums.length === 1 ? tr("Album") : tr("Albums")}
          </span>
        </div>

        {/* Loading / Empty / Albums Grid */}
        {loading ? (
          <div className="mt-8 flex justify-center p-12">
            <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
          </div>
        ) : filteredAlbums.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D5CBB9] bg-white/80 p-12 text-center">
            <FolderOpen className="mx-auto h-12 w-12 text-[#C18B58]/70" />
            <h3 className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {albums.length === 0 ? "No Albums Created Yet" : "No Matching Albums"}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {albums.length === 0
                ? "Group uploaded photos, documents, and event moments into named family albums."
                : "Try a different search keyword to find your album."}
            </p>
            <Link
              href={`/${slug}/albums/new`}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{tr("Create First Album")}</span>
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAlbums.map((album) => (
              <Link
                key={album.id}
                href={`/${slug}/albums/${album.id}`}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <div className="relative h-56 w-full bg-[#EAE3D6] flex items-center justify-center">
                  {album.coverImage ? (
                    <img
                      src={resolveMediaUrl(album.coverImage)}
                      alt={album.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <Layers className="h-12 w-12 text-[#C18B58]/60" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                  <div className="absolute right-3.5 top-3.5 flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm backdrop-blur-sm">
                    <span>{album.itemCount} {tr("items")}</span>
                  </div>

                  <div className="absolute bottom-3 left-4 right-4 text-white">
                    {album.createdAt && (
                      <p className="text-[12px] font-medium text-[#F6F1E9]/90">
                        {tr("Created")} {album.createdAt}
                      </p>
                    )}
                    <h3 className="font-serif text-lg font-bold leading-tight">
                      {album.title}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <p className="text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA] line-clamp-2">
                    {album.description || tr("Curated family photo and document collection.")}
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-3 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                    <span>{album.itemCount} {tr("preserved memories")}</span>
                    <div className="flex items-center gap-1 font-semibold text-brand-ink">
                      <span>{tr("Open Album")}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
