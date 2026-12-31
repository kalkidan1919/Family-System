"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Volume2,
  FileText,
  Film,
  Plus,
  Loader2,
  Sparkles,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { StorageQuotaBanner } from "@/components/billing/StorageQuotaBanner";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function StorageAllocationPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [storageData, setStorageData] = useState<any>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function loadStorage() {
      setLoading(true);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/storage/`);
      if (!active) return;
      if (res.success && res.data) {
        setStorageData(res.data);
      }
      setLoading(false);
    }
    loadStorage();
    return () => {
      active = false;
    };
  }, [slug]);

  const usedBytes = Number(storageData?.storage_used_bytes || 0);
  const limitBytes = Number(storageData?.storage_limit_bytes || 1024 * 1024 * 1024);
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const limitGb = storageData?.storage_limit_gb ?? 1;

  const breakdown = storageData?.media_breakdown || {};
  const imageStats = breakdown.IMAGE || { count: 0, size_bytes: 0 };
  const audioStats = breakdown.AUDIO || { count: 0, size_bytes: 0 };
  const docStats = breakdown.DOCUMENT || { count: 0, size_bytes: 0 };
  const videoStats = breakdown.VIDEO || { count: 0, size_bytes: 0 };

  const pct = (bytes: number) =>
    limitBytes > 0 ? Math.min(100, Math.round((bytes / limitBytes) * 1000) / 10) : 0;

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] rounded-2xl">
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/billing`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#B9AA95] transition hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
                <span>{t("nav.billing", "Subscription")}</span>
              </div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("billing.storageTitle", "Storage Analytics")}
              </h1>
            </div>
          </div>

          <Link
            href={`/${slug}/memories/upload`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
          >
            <Plus className="h-4 w-4" />
            <span>{t("memories.uploadNew", "Upload Memory")}</span>
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-5xl py-8 space-y-8">
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-14">
            <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
          </div>
        ) : (
          <>
            <StorageQuotaBanner slug={slug} storageData={storageData} />
            {/* Live Storage Gauge Card */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Total Vault Utilization")} ({storageData?.plan_name || "Free Heritage"})
                  </span>
                  <h2 className="mt-1 font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {formatSize(usedBytes)}{" "}
                    <span className="text-base font-normal text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("used of")} {limitGb} GB
                    </span>
                  </h2>
                </div>
                <span className="w-fit rounded-full bg-[#EAF3EC] px-3.5 py-1 text-xs font-bold text-[#3F6B4C] dark:text-[#7BC894]">
                  {formatSize(remainingBytes)} {tr("Remaining Free")}
                </span>
              </div>

              {/* Dynamic Segmented Progress Bar */}
              <div className="mt-6">
                <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[#EAE3D6]">
                  <div
                    className="bg-[#C18B58]"
                    style={{ width: `${pct(imageStats.size_bytes)}%` }}
                    title={`Photos: ${formatSize(imageStats.size_bytes)}`}
                  />
                  <div
                    className="bg-[#4A7C59]"
                    style={{ width: `${pct(audioStats.size_bytes)}%` }}
                    title={`Audio: ${formatSize(audioStats.size_bytes)}`}
                  />
                  <div
                    className="bg-[#7B5E7B]"
                    style={{ width: `${pct(docStats.size_bytes)}%` }}
                    title={`Documents: ${formatSize(docStats.size_bytes)}`}
                  />
                  <div
                    className="bg-[#B8860B]"
                    style={{ width: `${pct(videoStats.size_bytes)}%` }}
                    title={`Video: ${formatSize(videoStats.size_bytes)}`}
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-6 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-[#C18B58]" />
                    <span>{tr("Photographs")} ({formatSize(imageStats.size_bytes)})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-[#4A7C59]" />
                    <span>{tr("Audio Memoirs")} ({formatSize(audioStats.size_bytes)})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-[#7B5E7B]" />
                    <span>{tr("Documents & Certificates")} ({formatSize(docStats.size_bytes)})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-[#B8860B]" />
                    <span>{tr("Videos")} ({formatSize(videoStats.size_bytes)})</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Real Media Breakdown Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink">
                  <Camera className="h-5 w-5" />
                </div>
                <p className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {formatSize(imageStats.size_bytes)}
                </p>
                <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Photographs")}</p>
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{imageStats.count} {tr("uploaded file(s)")}</p>
              </div>

              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
                  <Volume2 className="h-5 w-5" />
                </div>
                <p className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {formatSize(audioStats.size_bytes)}
                </p>
                <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Audio Memoirs")}</p>
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{audioStats.count} {tr("recording(s)")}</p>
              </div>

              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#7B5E7B]">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {formatSize(docStats.size_bytes)}
                </p>
                <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Documents & PDFs")}</p>
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{docStats.count} {tr("file(s)")}</p>
              </div>

              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-5 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAF5EE] dark:bg-[#241E17] text-[#B8860B]">
                  <Film className="h-5 w-5" />
                </div>
                <p className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {formatSize(videoStats.size_bytes)}
                </p>
                <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Videos")}</p>
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{videoStats.count} {tr("video(s)")}</p>
              </div>
            </div>

            {/* Expand Storage CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-3xl border border-[#C18B58]/30 bg-white dark:bg-[#141417] p-6 shadow-sm">
              <div>
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Need More Family Archive Space?")}
                </h3>
                <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Upgrade to Family Roots (25 GB), Dynasty Legacy (100 GB), or Ancestral Archive (1 TB) via Chapa.")}
                </p>
              </div>
              <Link
                href={`/${slug}/billing/plans`}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
              >
                <Sparkles className="h-4 w-4" />
                <span>{tr("Upgrade Storage Tier")}</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
