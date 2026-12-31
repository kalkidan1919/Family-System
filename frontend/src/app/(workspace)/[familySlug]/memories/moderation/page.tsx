"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Check,
  Eye,
  AlertCircle,
  Loader2,
  FileText,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface PendingSubmission {
  id: string;
  title: string;
  imageUrl: string;
  mediaType: string;
  uploaderName: string;
  eventTitle: string;
  submittedAt: string;
  note?: string;
  status: "pending" | "approved" | "rejected";
}

export default function GuestPhotoModerationPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const [submissions, setSubmissions] = useState<PendingSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePreview, setActivePreview] = useState<PendingSubmission | null>(null);

  const [denied, setDenied] = useState(false);

  const loadModerationQueue = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    setDenied(false);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/`);
    if (res.success && Array.isArray(res.data)) {
      const live: PendingSubmission[] = res.data.map((m: any) => ({
        id: m.id,
        title: m.title || "Guest Upload",
        imageUrl: m.thumbnail_url || m.media_url || "",
        mediaType: m.media_type || "IMAGE",
        uploaderName: m.uploader_name || "Guest Contributor",
        eventTitle: m.event_title || "Event QR Upload",
        submittedAt: m.created_at ? new Date(m.created_at).toLocaleString() : "Recently",
        note: m.description || "",
        status: "pending",
      }));
      setSubmissions(live);
    } else {
      setSubmissions([]);
      if (res.error?.code === "FORBIDDEN" || res.error?.code === "PERMISSION_DENIED") {
        setDenied(true);
      } else {
        setError(tr(res.error?.message || "Could not load the review queue. Please try again."));
      }
    }
    setLoading(false);
  }, [slug, tr]);

  useEffect(() => {
    loadModerationQueue();
  }, [loadModerationQueue]);

  const handleApprove = async (id: string) => {
    setError(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/${id}/`, {
      method: "POST",
      body: JSON.stringify({
        action: "APPROVE",
        notes: "Approved by family moderator",
      }),
    });
    if (!res.success) {
      setError(tr(res.error?.message || "Failed to approve submission."));
      return;
    }
    setSubmissions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: "approved" } : s))
    );
  };

  const handleReject = async (id: string) => {
    setError(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/moderation/${id}/`, {
      method: "POST",
      body: JSON.stringify({
        action: "REJECT",
        notes: "Declined by family moderator",
      }),
    });
    if (!res.success) {
      setError(tr(res.error?.message || "Failed to reject submission."));
      return;
    }
    setSubmissions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: "rejected" } : s))
    );
  };

  const handleApproveAll = async () => {
    setError(null);
    for (const sub of submissions) {
      if (sub.status === "pending") {
        await handleApprove(sub.id);
      }
    }
  };

  const pendingCount = submissions.filter((s) => s.status === "pending").length;

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{tr("Memory Quality Safeguards")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Guest Upload Moderation Queue")}
              </h1>
            </div>
          </div>

          {pendingCount > 0 && (
            <button
              onClick={handleApproveAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#3D6649]"
            >
              <Check className="h-4 w-4" />
              <span>{tr("Approve All")} ({pendingCount})</span>
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl py-8">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Intro Banner */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm">
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Review Submissions from Event QR Portals")}
          </h2>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Guest uploads submitted through Event QR codes wait here until a family moderator approves them for the Memory Vault.")}
          </p>
        </div>

        {/* Loading / Empty / Submissions List */}
        {loading ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/80 p-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Checking moderation queue...")}</p>
          </div>
        ) : denied ? (
          <div className="mt-8 rounded-3xl border border-[#EAE3D6] bg-white p-12 text-center dark:border-[#342B22] dark:bg-[#1D1814]">
            <ShieldCheck className="mx-auto h-10 w-10 text-brand-ink" />
            <h3 className="mt-3 font-serif text-lg font-bold">{tr("Only reviewers can open this queue")}</h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Ask a family owner or admin if you need to review guest uploads.")}</p>
            <Link href={`/${slug}/memories`} className="mt-5 inline-block rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-dark">
              {tr("Return to Memory Vault")}
            </Link>
          </div>
        ) : error && submissions.length === 0 ? null : submissions.length === 0 || pendingCount === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#D5CBB9] bg-white/70 p-12 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#3F6B4C] dark:text-[#7BC894]" />
            <h3 className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Moderation Queue Is Clear")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("There are no pending guest uploads waiting for review right now.")}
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
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-col gap-5 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:flex-row md:items-center md:justify-between"
              >
                <div className="flex items-start gap-4">
                  <div
                    onClick={() => setActivePreview(sub)}
                    className="relative flex h-24 w-28 flex-shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-[#EAE3D6] group"
                  >
                    {sub.imageUrl ? (
                      <img
                        src={resolveMediaUrl(sub.imageUrl)}
                        alt={sub.title}
                        className="h-full w-full object-cover group-hover:scale-105 transition"
                      />
                    ) : (
                      <FileText className="h-8 w-8 text-brand-ink" />
                    )}
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Eye className="h-5 w-5 text-white" />
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {sub.uploaderName}
                      </span>
                      <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink">
                        {sub.mediaType}
                      </span>
                      <span className="text-[12px] text-faint">{sub.submittedAt}</span>
                    </div>

                    <p className="mt-0.5 text-xs text-brand-ink">
                      {sub.title} &bull; {sub.eventTitle}
                    </p>

                    {sub.note && (
                      <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">&ldquo;{sub.note}&rdquo;</p>
                    )}
                  </div>
                </div>

                {/* Status / Buttons */}
                <div className="flex items-center gap-3">
                  {sub.status === "approved" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F6B4C] dark:text-[#7BC894]">
                      <CheckCircle2 className="h-4 w-4" />
                      {tr("Approved & Live")}
                    </span>
                  ) : sub.status === "rejected" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A3B3B]">
                      <XCircle className="h-4 w-4" />
                      {tr("Discarded")}
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleReject(sub.id)}
                        className="rounded-xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-2 text-xs font-semibold text-[#9A3B3B] hover:bg-[#F9E2E2]"
                      >
                        {tr("Reject")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApprove(sub.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#3D6649]"
                      >
                        <Check className="h-4 w-4" />
                        <span>{tr("Approve to Vault")}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox Preview Modal */}
      {activePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-3xl bg-white dark:bg-[#141417] p-4 shadow-2xl">
            <div className="flex h-96 w-full items-center justify-center bg-[#1E1E1E] rounded-2xl overflow-hidden sm:h-[480px]">
              {activePreview.imageUrl ? (
                <img
                  src={resolveMediaUrl(activePreview.imageUrl)}
                  alt={activePreview.title}
                  className="max-h-full w-auto object-contain"
                />
              ) : (
                <FileText className="h-14 w-14 text-brand-ink" />
              )}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[#EAE3D6] dark:border-[#242429] pt-3">
              <div>
                <p className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {activePreview.uploaderName} &mdash; {activePreview.title}
                </p>
                {activePreview.note && (
                  <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{activePreview.note}</p>
                )}
              </div>
              <button
                onClick={() => setActivePreview(null)}
                className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white"
              >
                {tr("Close Preview")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
