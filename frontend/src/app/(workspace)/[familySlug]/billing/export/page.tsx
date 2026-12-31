"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Archive, Loader2, ShieldCheck, CheckCircle2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function HeritageExportPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState<any>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function loadSummary() {
      setLoading(true);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/export/?summary=1`);
      if (!active) return;
      if (res.success && res.data) {
        setCounts(res.data);
      } else {
        setErrorMsg(tr(res.error?.message || "Only billing administrators can export the family archive."));
      }
      setLoading(false);
    }
    loadSummary();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleDownloadArchive = async () => {
    setIsDownloading(true);
    setErrorMsg(null);
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : null;
      const res = await fetch(`/api/v1/families/by-slug/${slug}/export/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) {
        setErrorMsg(tr("Failed to generate offline archive ZIP."));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `adera-${slug}-archive.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setLastExportedAt(new Date().toLocaleTimeString());
    } catch {
      setErrorMsg(tr("Network error while downloading archive ZIP."));
    } finally {
      setIsDownloading(false);
    }
  };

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
                {t("billing.exportTitle", "Family Heritage Export")}
              </h1>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl py-8 space-y-6">
        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {lastExportedAt && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>{tr("Live archive ZIP downloaded at")} {lastExportedAt}.</span>
          </div>
        )}

        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-6 shadow-sm md:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF5EE] dark:bg-[#221C17] px-3 py-1 text-[12px] font-semibold text-brand-ink">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{tr("You Own Your Family Data")}</span>
              </div>
              <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {tr("Export Live Workspace Backup (ZIP)")}
              </h2>
              <p className="text-xs leading-relaxed text-[#736B5E] dark:text-[#B9AA95]">
                {tr("Downloads a structured ZIP bundle directly from your database containing your family profile, genealogy records, stories, events, memory metadata, and albums.")}
              </p>
            </div>

            <button
              type="button"
              disabled={isDownloading || loading || Boolean(errorMsg && !counts)}
              onClick={handleDownloadArchive}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{tr("Packaging Archive...")}</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>{tr("Download Archive ZIP")}</span>
                </>
              )}
            </button>
          </div>

          {loading ? (
            <div className="mt-8 flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : counts ? (
            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#EAE3D6] dark:border-[#342B22] pt-6 sm:grid-cols-5">
              {[
                { label: tr("Tree Persons"), value: counts.persons_count ?? 0 },
                { label: tr("Family Stories"), value: counts.stories_count ?? 0 },
                { label: tr("Events"), value: counts.events_count ?? 0 },
                { label: tr("Vault Memories"), value: counts.memories_count ?? 0 },
                { label: tr("Albums"), value: counts.albums_count ?? 0 },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] p-4 text-center"
                >
                  <Archive className="mx-auto h-4 w-4 text-brand-ink" />
                  <p className="mt-2 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">{stat.value}</p>
                  <p className="text-[12px] text-[#736B5E] dark:text-[#B9AA95]">{stat.label}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
