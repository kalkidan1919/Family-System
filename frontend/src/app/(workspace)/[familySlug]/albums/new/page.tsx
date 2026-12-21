"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Loader2, AlertCircle, Image as ImageIcon } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface VaultMemoryOption {
  id: string;
  title: string;
  media_type: string;
  media_url: string;
  thumbnail_url: string;
}

export default function CreateAlbumPage() {
  const router = useRouter();
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [vaultMemories, setVaultMemories] = useState<VaultMemoryOption[]>([]);
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [selectedCover, setSelectedCover] = useState("");
  const [selectedMemoryIds, setSelectedMemoryIds] = useState<string[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdAlbumId, setCreatedAlbumId] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function loadVault() {
      setLoadingMemories(true);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/`);
      if (!active) return;
      if (res.success && Array.isArray(res.data)) {
        setVaultMemories(res.data);
      }
      setLoadingMemories(false);
    }
    loadVault();
    return () => {
      active = false;
    };
  }, [slug]);

  const toggleSelectMemory = (id: string, mediaUrl: string) => {
    setSelectedMemoryIds((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      if (!selectedCover && mediaUrl && !prev.includes(id)) {
        setSelectedCover(mediaUrl);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(tr("Album title is required."));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload: Record<string, any> = {
      title: title.trim(),
      description: description.trim(),
    };
    if (selectedCover) payload.cover_media_url = selectedCover;
    if (selectedMemoryIds.length > 0) payload.initial_memory_ids = selectedMemoryIds;

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/albums/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setIsSubmitting(false);
    if (!res.success || !res.data?.id) {
      setError(tr(res.error?.message || "Failed to create album."));
      return;
    }

    setCreatedAlbumId(res.data.id);
    setTimeout(() => {
      router.push(`/${slug}/albums/${res.data.id}`);
    }, 600);
  };

  return (
    <div className="bg-[#F6F1E9] text-[#2B2B2B] rounded-2xl">
      <div className="border-b border-[#EAE3D6] bg-white px-6 py-4 md:px-10 rounded-t-2xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/albums`}
              className="rounded-lg p-1.5 text-[#736B5E] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B]">
                {tr("Create Family Album")}
              </h1>
              <p className="text-xs text-[#736B5E]">
                {tr("Organize uploaded memories into a named collection")}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-6 py-8 md:px-10">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {createdAlbumId ? (
          <div className="rounded-3xl border border-[#EAE3D6] bg-white p-10 text-center shadow-lg">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#4A7C59]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B]">
              {tr("Album Created Successfully!")}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs text-[#736B5E]">
              &ldquo;{title}&rdquo; {tr("has been saved. Redirecting to your album...")}
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-8 rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-sm md:p-8"
          >
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B]">
                  {tr("Album Title")} *
                </label>
                <input
                  type="text"
                  required
                  placeholder={tr("e.g. Family Reunion 2026")}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-[#2B2B2B] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B]">
                  {tr("Album Description")}
                </label>
                <textarea
                  rows={3}
                  placeholder={tr("Describe what belongs in this collection...")}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] p-3 text-xs text-[#2B2B2B] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Real Vault Memories Picker */}
            <div className="border-t border-[#EAE3D6] pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B]">
                    {tr("Include Existing Vault Memories")} ({selectedMemoryIds.length} {tr("selected")})
                  </label>
                  <p className="text-[11px] text-[#736B5E]">
                    {tr("Optional — you can also create an empty album first and add memories later")}
                  </p>
                </div>
              </div>

              {loadingMemories ? (
                <div className="mt-4 flex justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-[#C18B58]" />
                </div>
              ) : vaultMemories.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-[#D5CBB9] bg-[#FAF8F5] p-6 text-center text-xs text-[#736B5E]">
                  {tr("No memories in your vault yet. You can create this album now and upload memories into it afterward.")}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {vaultMemories.map((mem) => {
                    const isSelected = selectedMemoryIds.includes(mem.id);
                    const preview = mem.thumbnail_url || mem.media_url;
                    const isCover = selectedCover === preview && Boolean(preview);
                    return (
                      <div
                        key={mem.id}
                        onClick={() => toggleSelectMemory(mem.id, preview)}
                        className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 transition ${
                          isSelected
                            ? "border-[#C18B58] bg-[#FAF5EE]"
                            : "border-[#EAE3D6] bg-white hover:bg-[#FAF8F5]"
                        }`}
                      >
                        <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EAE3D6]">
                          {preview && mem.media_type === "IMAGE" ? (
                            <img src={preview} alt={mem.title} className="h-full w-full object-cover" />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-[#C18B58]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#2B2B2B]">
                            {mem.title}
                          </p>
                          <p className="text-[10px] text-[#C18B58]">
                            {isSelected ? `✓ ${tr("Included")}` : `+ ${tr("Tap to Add")}`}
                            {isCover ? ` • ${tr("Cover")}` : ""}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#EAE3D6] pt-5">
              <Link
                href={`/${slug}/albums`}
                className="rounded-xl border border-[#EAE3D6] bg-white px-4 py-2 text-xs font-semibold text-[#736B5E] hover:bg-[#FAF8F5]"
              >
                {tr("Cancel")}
              </Link>

              <button
                type="submit"
                disabled={isSubmitting || !title.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#A97544] disabled:opacity-50"
              >
                {isSubmitting ? tr("Creating Album...") : tr("Create Album")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
