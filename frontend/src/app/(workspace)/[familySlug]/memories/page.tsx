"use client";

import React, { Suspense, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Sparkles,
  Search,
  Plus,
  Grid,
  ShieldAlert,
  Trash2,
  MapPin,
  Layers,
  FileText,
  Volume2,
  Film,
  Loader2,
  FolderPlus,
  FolderOpen,
  ChevronRight,
  Download,
  AlertCircle,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";
import { StorageQuotaBanner } from "@/components/billing/StorageQuotaBanner";

interface VaultMemory {
  id: string;
  title: string;
  description: string;
  type: "photo" | "document" | "audio" | "video";
  mediaUrl: string;
  imageUrl: string;
  dateGregorian: string;
  dateEthiopian: string;
  era: "pre-1970" | "1970s-1990s" | "2000s-2010s" | "2020s-Present" | "undated";
  location: string;
  taggedPeople: string[];
  albumNames: string[];
  eventId?: string | null;
  eventTitle?: string | null;
  uploader: string;
}

interface AlbumOption {
  id: string;
  slug: string;
  title: string;
  coverImage: string;
  itemCount: number;
  description: string;
  createdAt: string;
}

function classifyEra(takenAt?: string | null, takenYear?: number | null): VaultMemory["era"] {
  const year = takenYear || (takenAt ? new Date(takenAt + "T00:00:00").getFullYear() : null);
  if (!year || Number.isNaN(year)) return "undated";
  if (year < 1970) return "pre-1970";
  if (year < 2000) return "1970s-1990s";
  if (year < 2020) return "2000s-2010s";
  return "2020s-Present";
}

function mapBackendMemory(m: any): VaultMemory {
  const typeMap: Record<string, VaultMemory["type"]> = {
    IMAGE: "photo",
    PHOTO: "photo",
    DOCUMENT: "document",
    AUDIO: "audio",
    VIDEO: "video",
  };
  const localEth = m.taken_at ? gregorianToEthiopian(m.taken_at) : null;
  const dateEthiopian =
    m.ethiopian_date?.formatted_amharic || localEth?.formattedAmharic || "";
  const dateGregorian = m.taken_at
    ? new Date(m.taken_at + "T00:00:00").toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : m.taken_year
    ? `${m.taken_year}`
    : "Date not set";

  return {
    id: m.id,
    title: m.title || "Untitled Memory",
    description: m.description || "",
    type: typeMap[(m.media_type || "").toUpperCase()] || "photo",
    mediaUrl: m.media_url || "",
    imageUrl: m.thumbnail_url || m.media_url || "",
    dateGregorian,
    dateEthiopian,
    era: classifyEra(m.taken_at, m.taken_year),
    location: m.location_name || "",
    taggedPeople: Array.isArray(m.linked_persons)
      ? m.linked_persons
          .map((p: any) => `${p.first_name || ""} ${p.father_name || ""}`.trim())
          .filter(Boolean)
      : [],
    albumNames: Array.isArray(m.albums) ? m.albums.map((a: any) => a.title).filter(Boolean) : [],
    eventId: m.event_id || null,
    eventTitle: m.event_title || null,
    uploader: m.uploader_name || "Family Member",
  };
}

function FamilyMemoriesVaultContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const initialTab = searchParams.get("tab") === "albums" ? "albums" : "vault";
  const [viewTab, setViewTab] = useState<"vault" | "albums">(initialTab);
  const [albumSearchQuery, setAlbumSearchQuery] = useState("");
  const [memories, setMemories] = useState<VaultMemory[]>([]);
  useEffect(() => {
    setViewTab(searchParams.get("tab") === "albums" ? "albums" : "vault");
  }, [searchParams]);

  const [albums, setAlbums] = useState<AlbumOption[]>([]);
  const [moderationCount, setModerationCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);

  const [activeType, setActiveType] = useState<string>("all");
  const [selectedEra, setSelectedEra] = useState<string>("all");
  const [selectedPerson, setSelectedPerson] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetAlbumId, setTargetAlbumId] = useState<string>("");
  const [isBatchWorking, setIsBatchWorking] = useState(false);

  const loadVaultData = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);

    try {
      const [memRes, albumRes, modRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/albums/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/`),
      ]);

      if (memRes.success && Array.isArray(memRes.data)) {
        setMemories(memRes.data.map(mapBackendMemory));
      } else {
        setMemories([]);
        if (!memRes.success) {
          setError(tr(memRes.error?.message || "Unable to load memories for this family."));
        }
      }

      if (albumRes.success && Array.isArray(albumRes.data)) {
        const albumList: AlbumOption[] = albumRes.data.map((a: any) => ({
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
        setAlbums(albumList);
        if (albumList.length > 0) {
          setTargetAlbumId((prev) => prev || albumList[0].id);
        }
      } else {
        setAlbums([]);
      }

      if (modRes.success && Array.isArray(modRes.data)) {
        setModerationCount(modRes.data.length);
      } else {
        setModerationCount(0);
      }
    } catch {
      setError(tr("Network error while loading the Memory Vault."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadVaultData();
  }, [loadVaultData]);

  const peopleOptions = Array.from(
    new Set(memories.flatMap((m) => m.taggedPeople))
  ).sort((a, b) => a.localeCompare(b));

  const filteredMemories = memories.filter((m) => {
    if (activeType !== "all" && m.type !== activeType) return false;
    if (selectedEra !== "all" && m.era !== selectedEra) return false;
    if (selectedPerson !== "all" && !m.taggedPeople.includes(selectedPerson)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = m.title.toLowerCase().includes(q);
      const matchDesc = m.description.toLowerCase().includes(q);
      const matchLoc = m.location.toLowerCase().includes(q);
      const matchPeople = m.taggedPeople.some((p) => p.toLowerCase().includes(q));
      if (!matchTitle && !matchDesc && !matchLoc && !matchPeople) return false;
    }
    return true;
  });

  const toggleSelectMemory = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBatchAddToAlbum = async () => {
    if (!targetAlbumId || selectedIds.length === 0) return;
    setIsBatchWorking(true);
    setBatchMessage(null);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/albums/${targetAlbumId}/add-memories/`,
      {
        method: "POST",
        body: JSON.stringify({ memory_ids: selectedIds }),
      }
    );
    setIsBatchWorking(false);
    if (res.success) {
      setBatchMessage(res.message || "Selected memories added to album.");
      setSelectedIds([]);
      setIsSelectMode(false);
      await loadVaultData();
    } else {
      setBatchMessage(res.error?.message || "Failed to add selected memories to album.");
    }
  };

  const handleBatchTrash = async () => {
    if (selectedIds.length === 0) return;
    setIsBatchWorking(true);
    setBatchMessage(null);
    let movedCount = 0;
    for (const id of selectedIds) {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/${id}/`, {
        method: "DELETE",
      });
      if (res.success) movedCount += 1;
    }
    setIsBatchWorking(false);
    setBatchMessage(`Moved ${movedCount} item(s) to Archive Trash.`);
    setSelectedIds([]);
    setIsSelectMode(false);
    await loadVaultData();
  };

  const handleBatchDownload = () => {
    const chosen = memories.filter((m) => selectedIds.includes(m.id) && m.mediaUrl);
    chosen.forEach((m) => {
      const a = document.createElement("a");
      a.href = m.mediaUrl;
      a.download = m.title || "memory";
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  };

  const filteredAlbums = albums.filter((alb) => {
    if (!albumSearchQuery.trim()) return true;
    const q = albumSearchQuery.toLowerCase();
    return (
      alb.title.toLowerCase().includes(q) ||
      alb.description.toLowerCase().includes(q)
    );
  });

  const typeCounts = {
    all: memories.length,
    photo: memories.filter((m) => m.type === "photo").length,
    document: memories.filter((m) => m.type === "document").length,
    audio: memories.filter((m) => m.type === "audio").length,
    video: memories.filter((m) => m.type === "video").length,
  };

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-6 sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
              <Sparkles className="h-4 w-4" />
              <span>{tr("Memories & Albums")}</span>
            </div>
            <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#F4EDE2] md:text-3xl">
              {tr("Family Memory Vault & Albums")}
            </h1>
            <p className="mt-1 text-sm text-[#736B5E] dark:text-[#B9AA95]">
              {tr("Unified family media vault—browse individual photos, official documents, elder audio & videos, or organize them into curated albums.")}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Link
              href={`/${slug}/albums/new`}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#EAE3D6] dark:hover:bg-[#2D241C]"
            >
              <Layers className="h-4 w-4 text-[#C18B58]" />
              <span>{t("albums.createNew", "+ New Album")}</span>
            </Link>
            <Link
              href={`/${slug}/memories/moderation`}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#EAE3D6] dark:hover:bg-[#2D241C]"
            >
              <ShieldAlert className="h-4 w-4 text-brand-ink" />
              <span>{t("memories.moderationQueue", "Review Inbox")} ({moderationCount})</span>
            </Link>
            <Link
              href={`/${slug}/memories/upload`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Plus className="h-4 w-4" />
              <span>{t("memories.uploadNew", "Upload Memory")}</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl py-8">
        <StorageQuotaBanner slug={slug} className="mb-6" />

        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {batchMessage && (
          <div className="mb-6 rounded-2xl border border-[#C18B58]/30 bg-[#FAF5EE] dark:bg-[#241E17] px-4 py-3 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
            {batchMessage}
          </div>
        )}

        {/* Unified Memories <-> Albums Switcher */}
        <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] dark:border-[#242429] pb-4">
          <button
            type="button"
            onClick={() => setViewTab("vault")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              viewTab === "vault"
                ? "bg-[#C18B58] text-white shadow-sm"
                : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>{tr("All Media Vault")} ({memories.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewTab("albums")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              viewTab === "albums"
                ? "bg-[#C18B58] text-white shadow-sm"
                : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{tr("Curated Albums")} ({albums.length})</span>
          </button>
        </div>

        {viewTab === "albums" ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[260px] sm:min-w-[320px]">
                <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[#A89F91]" />
                <input
                  type="text"
                  placeholder={tr("Search albums by name or description...")}
                  value={albumSearchQuery}
                  onChange={(e) => setAlbumSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-10 pr-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <Link
                href={`/${slug}/albums/new`}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C18B58] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                <Plus className="h-4 w-4" />
                <span>{tr("Create New Album")}</span>
              </Link>
            </div>

            {loading ? (
              <div className="mt-8 flex justify-center p-12">
                <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
              </div>
            ) : filteredAlbums.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#D5CBB9] bg-white/80 dark:bg-[#141417]/80 p-12 text-center">
                <FolderOpen className="mx-auto h-12 w-12 text-[#C18B58]/70" />
                <h3 className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {albums.length === 0 ? tr("No Albums Created Yet") : tr("No Matching Albums")}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {albums.length === 0
                    ? tr("Group uploaded photos, documents, and event moments from your Media Vault into curated family albums.")
                    : tr("Try a different search keyword to find your album.")}
                </p>
                <Link
                  href={`/${slug}/albums/new`}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
                >
                  <Plus className="h-4 w-4" />
                  <span>{tr("Create First Album")}</span>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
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

                      <div className="absolute right-3.5 top-3.5 flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#2B2B2B] shadow-sm backdrop-blur-sm">
                        <span>{album.itemCount} {tr("items")}</span>
                      </div>

                      <div className="absolute bottom-3 left-4 right-4 text-white">
                        {album.createdAt && (
                          <p className="text-[11px] font-medium text-[#F6F1E9]/90">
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

                      <div className="mt-5 flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-3 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                        <span>{album.itemCount} {tr("preserved memories")}</span>
                        <div className="flex items-center gap-1 font-semibold text-[#C18B58]">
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
        ) : (
          <>
        {/* Controls Bar: Type Tabs, Eras, People, Search */}
        <div className="flex flex-col gap-4 border-b border-[#EAE3D6] dark:border-[#242429] pb-6 xl:flex-row xl:items-center xl:justify-between">
          {/* Media Type Tabs */}
          <div className="flex w-full items-center gap-1 kk-tabs rounded-xl bg-[#EFE9DF] p-1 dark:bg-[#1C1C22] sm:w-fit">
            {[
              { id: "all", label: `${tr("All Media")} (${typeCounts.all})` },
              { id: "photo", label: `${tr("Photos")} (${typeCounts.photo})` },
              { id: "document", label: `${tr("Documents")} (${typeCounts.document})` },
              { id: "audio", label: `${tr("Audio")} (${typeCounts.audio})` },
              { id: "video", label: `${tr("Videos")} (${typeCounts.video})` },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveType(item.id)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeType === item.id
                    ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                    : "text-[#665E52] hover:text-[#2B2B2B] dark:text-[#A1A1AA] dark:hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Search & Person Selector */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 xl:flex-none">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-faint" />
              <input
                type="text"
                placeholder={tr("Search captions, places, or people...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] py-2 pl-9 pr-4 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder-[#A89F91] focus:border-[#C18B58] focus:outline-none"
              />
            </div>

            <select
              value={selectedPerson}
              onChange={(e) => setSelectedPerson(e.target.value)}
              className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
            >
              <option value="all">{tr("Tagged: All Relatives")}</option>
              {peopleOptions.map((personName) => (
                <option key={personName} value={personName}>
                  {personName}
                </option>
              ))}
            </select>

            <button
              onClick={() => {
                setIsSelectMode(!isSelectMode);
                setSelectedIds([]);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isSelectMode
                  ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink"
                  : "border-[#EAE3D6] dark:border-[#242429] bg-white text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              }`}
            >
              {isSelectMode ? tr("Cancel Select") : tr("Batch Select")}
            </button>
          </div>
        </div>

        {/* Era Filter Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">{tr("Historical Era:")}</span>
          {[
            { id: "all", label: tr("All Eras") },
            { id: "pre-1970", label: tr("Pre-1970 (ቀደምት ዘመን)") },
            { id: "1970s-1990s", label: "1970s–1990s" },
            { id: "2000s-2010s", label: "2000s–2010s" },
            { id: "2020s-Present", label: "2020s–Present" },
          ].map((era) => (
            <button
              key={era.id}
              onClick={() => setSelectedEra(era.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedEra === era.id
                  ? "bg-brand text-white"
                  : "border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] text-[#736B5E] dark:text-[#A1A1AA] hover:border-[#C18B58]"
              }`}
            >
              {era.label}
            </button>
          ))}

          <div className="ml-auto">
            <Link
              href={`/${slug}/memories/trash`}
              className="inline-flex items-center gap-1 text-xs text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#9A3B3B]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{tr("Archive Trash")}</span>
            </Link>
          </div>
        </div>

        {/* Batch Selection Action Bar */}
        {isSelectMode && selectedIds.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C18B58]/30 bg-[#FAF5EE] dark:bg-[#241E17] p-4 text-xs">
            <span className="font-semibold text-brand-ink">
              {selectedIds.length} item{selectedIds.length === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {albums.length > 0 && (
                <>
                  <select
                    value={targetAlbumId}
                    onChange={(e) => setTargetAlbumId(e.target.value)}
                    className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-2.5 py-1.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    {albums.map((alb) => (
                      <option key={alb.id} value={alb.id}>
                        {alb.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBatchWorking}
                    onClick={handleBatchAddToAlbum}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] disabled:opacity-50"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-brand-ink" />
                    <span>{tr("Add to Album")}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleBatchDownload}
                className="inline-flex items-center gap-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                <Download className="h-3.5 w-3.5 text-brand-ink" />
                <span>{tr("Download Selected")}</span>
              </button>
              <button
                type="button"
                disabled={isBatchWorking}
                onClick={handleBatchTrash}
                className="rounded-xl bg-[#9A3B3B] px-3 py-1.5 font-semibold text-white hover:bg-[#802E2E] disabled:opacity-50"
              >
                {tr("Move to Trash")}
              </button>
            </div>
          </div>
        )}

        {/* Loading / Empty / Memories Gallery Grid */}
        {loading ? (
          <div className="mt-10 flex flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/80 p-14 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-3 text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("Loading your family Memory Vault...")}
            </p>
          </div>
        ) : filteredMemories.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D5CBB9] bg-white/80 p-12 text-center">
            <Grid className="mx-auto h-12 w-12 text-[#C18B58]/70" />
            <h3 className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {memories.length === 0
                ? tr("Your Family Memory Vault Is Empty")
                : tr("No Memories Match Your Current Filters")}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {memories.length === 0
                ? tr("Upload real family photographs, certificates, audio memoirs, or videos to start building your living archive.")
                : tr("Try clearing the search query, era pill, or media type filter to view other vault items.")}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              {memories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveType("all");
                    setSelectedEra("all");
                    setSelectedPerson("all");
                    setSearchQuery("");
                  }}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Reset Filters")}
                </button>
              )}
              <Link
                href={`/${slug}/memories/upload`}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
              >
                <Plus className="h-4 w-4" />
                <span>{tr("Upload First Memory")}</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMemories.map((mem) => {
              const isSelected = selectedIds.includes(mem.id);
              const isImagePreview =
                mem.type === "photo" ||
                (mem.type === "document" && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(mem.imageUrl));
              return (
                <div
                  key={mem.id}
                  onClick={() => {
                    if (isSelectMode) toggleSelectMemory(mem.id);
                  }}
                  className={`group flex flex-col overflow-hidden rounded-2xl border bg-white dark:bg-[#141417] shadow-sm transition hover:shadow-md ${
                    isSelected ? "border-[#C18B58] ring-2 ring-[#C18B58]/30" : "border-[#EAE3D6] dark:border-[#242429]"
                  } ${isSelectMode ? "cursor-pointer" : ""}`}
                >
                  {/* Media Thumbnail / Preview */}
                  <div className="relative h-64 w-full overflow-hidden bg-[#EAE3D6]">
                    {isImagePreview && mem.imageUrl ? (
                      <img
                        src={resolveMediaUrl(mem.imageUrl)}
                        alt={mem.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#FAF5EE] to-[#EAE3D6] text-[#8E6137]">
                        {mem.type === "document" && <FileText className="h-12 w-12" />}
                        {mem.type === "audio" && <Volume2 className="h-12 w-12" />}
                        {mem.type === "video" && <Film className="h-12 w-12" />}
                        <span className="mt-2 text-[12px] font-semibold uppercase tracking-wider">
                          {mem.type}
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />

                    {/* Badge top left */}
                    <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] backdrop-blur-sm">
                      {mem.type === "photo" && <span>{tr("Photo")}</span>}
                      {mem.type === "document" && <span>{tr("Document")}</span>}
                      {mem.type === "audio" && <span>{tr("Audio Memo")}</span>}
                      {mem.type === "video" && <span>{tr("Video")}</span>}
                    </div>

                    {/* Selection Checkbox */}
                    {isSelectMode && (
                      <div className="absolute right-3 top-3">
                        <div
                          className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${
                            isSelected
                              ? "border-[#C18B58] bg-brand text-white"
                              : "border-white bg-black/40 text-transparent"
                          }`}
                        >
                          ✓
                        </div>
                      </div>
                    )}

                    {/* Date badge bottom */}
                    <div className="absolute bottom-3 left-3 text-white">
                      {mem.dateEthiopian && (
                        <p className="text-[12px] font-medium text-[#F6F1E9]/95">
                          {mem.dateEthiopian}
                        </p>
                      )}
                      <p className="text-xs font-semibold">{mem.dateGregorian}</p>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <Link
                      href={`/${slug}/memories/${mem.id}`}
                      className="block font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] group-hover:text-brand-ink transition"
                    >
                      {mem.title}
                    </Link>
                    {mem.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                        {mem.description}
                      </p>
                    )}

                    {mem.location && (
                      <div className="mt-3 flex items-center gap-1.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                        <MapPin className="h-3.5 w-3.5 text-brand-ink flex-shrink-0" />
                        <span className="truncate">{mem.location}</span>
                      </div>
                    )}

                    {mem.eventId && mem.eventTitle && (
                      <Link
                        href={`/${slug}/events/${mem.eventId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/30 px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink hover:underline"
                      >
                        {tr("Event:")} {mem.eventTitle}
                      </Link>
                    )}

                    {/* Tagged Relatives */}
                    {mem.taggedPeople.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {mem.taggedPeople.map((person, idx) => (
                          <span
                            key={idx}
                            className="rounded-full bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#242429] px-2.5 py-0.5 text-[11px] font-medium text-[#736B5E] dark:text-[#A1A1AA]"
                          >
                            {person}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Footer Meta */}
                    <div className="mt-auto pt-5">
                      <div className="flex items-center justify-between border-t border-[#F2ECE1] dark:border-[#242429] pt-3 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                        <span className="truncate max-w-[60%]">
                          {mem.albumNames.length > 0 ? mem.albumNames.join(", ") : `By ${mem.uploader}`}
                        </span>
                        <Link
                          href={`/${slug}/memories/${mem.id}`}
                          className="font-semibold text-brand-ink hover:text-[#A97544]"
                        >
                          View Details &rarr;
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}

export default function FamilyMemoriesVaultPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[360px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
        </div>
      }
    >
      <FamilyMemoriesVaultContent />
    </Suspense>
  );
}
