"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Info,
  Loader2,
  AlertCircle,
  FileText,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface TrashedItem {
  id: string;
  title: string;
  type: string;
  imageUrl: string;
  deletedAt: string;
  daysRemaining: number;
}

function computeDaysRemaining(trashedAt?: string | null): number {
  if (!trashedAt) return 30;
  const deletedMs = new Date(trashedAt).getTime();
  if (Number.isNaN(deletedMs)) return 30;
  const elapsedDays = Math.floor((Date.now() - deletedMs) / (1000 * 60 * 60 * 24));
  return Math.max(0, 30 - elapsedDays);
}

export default function ArchiveTrashPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const [trashItems, setTrashItems] = useState<TrashedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEmptyConfirm, setShowEmptyConfirm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTrash = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/trash/`);
    if (res.success && Array.isArray(res.data)) {
      const live: TrashedItem[] = res.data.map((m: any) => ({
        id: m.id,
        title: m.title || "Untitled memory",
        type: m.media_type ? m.media_type.toLowerCase() : "image",
        imageUrl: m.thumbnail_url || m.media_url || "",
        deletedAt: m.trashed_at ? new Date(m.trashed_at).toLocaleDateString() : "Recently",
        daysRemaining: computeDaysRemaining(m.trashed_at),
      }));
      setTrashItems(live);
    } else {
      setTrashItems([]);
      if (!res.success) {
        setError(tr(res.error?.message || "Unable to load Archive Trash."));
      }
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  const handleRestore = async (id: string) => {
    setBusyId(id);
    setError(null);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/memories/trash/${id}/restore/`,
      { method: "POST" }
    );
    setBusyId(null);
    if (!res.success) {
      setError(tr(res.error?.message || "Failed to restore memory."));
      return;
    }
    setTrashItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePermanentDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/memories/trash/${id}/purge/`,
      { method: "POST" }
    );
    setBusyId(null);
    if (!res.success) {
      setError(tr(res.error?.message || "Only family owners or admins can permanently delete memories."));
      return;
    }
    setTrashItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleEmptyTrash = async () => {
    setError(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/trash/`, {
      method: "POST",
      body: JSON.stringify({ action: "purge_all" }),
    });
    setShowEmptyConfirm(false);
    if (!res.success) {
      setError(tr(res.error?.message || "Only family owners or admins can permanently empty trash."));
      return;
    }
    setTrashItems([]);
  };

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9A3B3B]">
                <Trash2 className="h-3.5 w-3.5" />
                <span>{tr("Archive Trash & Retention")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Archive Trash")} ({trashItems.length})
              </h1>
            </div>
          </div>

          {trashItems.length > 0 && (
            <button
              onClick={() => setShowEmptyConfirm(true)}
              className="rounded-xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-2 text-xs font-semibold text-[#9A3B3B] hover:bg-[#F9E2E2]"
            >
              {tr("Empty Trash Now")}
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-5xl py-8">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Retention Policy Banner */}
        <div className="flex items-start gap-3 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
          <Info className="mt-0.5 h-5 w-5 text-brand-ink flex-shrink-0" />
          <div className="text-xs text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
            <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("30-Day Recovery Guarantee")}</p>
            <p className="mt-1">
              {tr("Items moved to the trash remain recoverable for 30 days before permanent purge. Restoring an item returns it directly to your Memory Vault.")}
            </p>
          </div>
        </div>

        {/* Loading / Empty / Trash List */}
        {loading ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/80 p-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Loading Archive Trash...")}</p>
          </div>
        ) : trashItems.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D5CBB9] bg-white/70 p-12 text-center">
            <Trash2 className="mx-auto h-12 w-12 text-faint" />
            <h3 className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Trash is Empty")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("No deleted memories are currently in the trash.")}
            </p>
            <Link
              href={`/${slug}/memories`}
              className="mt-5 inline-block rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              {tr("Return to Memory Vault")}
            </Link>
          </div>
        ) : (
          <div className="mt-8 space-y-4">
            {trashItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-4 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#EAE3D6]">
                    {item.imageUrl ? (
                      <img
                        src={resolveMediaUrl(item.imageUrl)}
                        alt={item.title}
                        className="h-full w-full object-cover opacity-80"
                      />
                    ) : (
                      <FileText className="h-6 w-6 text-brand-ink" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Deleted")} {item.deletedAt} &bull;{" "}
                      <span className="font-semibold text-[#9A3B3B]">
                        {item.daysRemaining} {tr("days left before purge")}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleRestore(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#4A7C59]/40 bg-[#EAF3EC] px-4 py-2 text-xs font-semibold text-[#3F6B4C] dark:text-[#7BC894] hover:bg-[#DCEDE0] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{tr("Restore to Vault")}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handlePermanentDelete(item.id)}
                    className="rounded-xl p-2 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FDF2F2] hover:text-[#9A3B3B] disabled:opacity-50"
                    title={tr("Delete permanently")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Empty Trash Confirmation Modal */}
      {showEmptyConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF2F2] text-[#9A3B3B]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Permanently Empty Trash?")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("This will permanently delete all items from your family storage. This action cannot be undone.")}
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowEmptyConfirm(false)}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                onClick={handleEmptyTrash}
                className="rounded-xl bg-[#9A3B3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#802E2E]"
              >
                {tr("Yes, Empty Trash")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
