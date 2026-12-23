"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, HardDrive, Sparkles, Trash2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

export interface StorageSummaryData {
  plan_name?: string;
  plan_slug?: string;
  storage_used_bytes: number;
  storage_used_mb?: number;
  storage_used_gb?: number;
  storage_limit_bytes: number;
  storage_limit_gb?: number;
  usage_percentage?: number;
  is_near_limit?: boolean;
  is_storage_full?: boolean;
}

function formatStorageSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function StorageQuotaBanner({
  slug,
  storageData: externalData,
  alwaysShowSummary = false,
  className = "",
}: {
  slug: string;
  storageData?: StorageSummaryData | null;
  alwaysShowSummary?: boolean;
  className?: string;
}) {
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const [fetchedData, setFetchedData] = useState<StorageSummaryData | null>(null);

  useEffect(() => {
    if (externalData !== undefined || !slug) return;
    let active = true;
    apiRequest(`/api/v1/families/by-slug/${slug}/subscriptions/storage/`).then((res) => {
      if (active && res.success && res.data) {
        setFetchedData(res.data as StorageSummaryData);
      }
    });
    return () => {
      active = false;
    };
  }, [slug, externalData]);

  const data = externalData !== undefined ? externalData : fetchedData;
  if (!data) return null;

  const usedBytes = Number(data.storage_used_bytes || 0);
  const limitBytes = Number(data.storage_limit_bytes || 0);
  if (limitBytes <= 0) return null;

  const pct = Math.min(100, (usedBytes / limitBytes) * 100);
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const isFull = Boolean(data.is_storage_full) || usedBytes >= limitBytes;
  const isCritical = !isFull && pct >= 90;
  const isWarning = !isFull && !isCritical && (Boolean(data.is_near_limit) || pct >= 80);

  if (!isFull && !isCritical && !isWarning && !alwaysShowSummary) {
    return null;
  }

  const toneClasses = isFull
    ? "border-red-300 dark:border-red-800/70 bg-red-50/95 dark:bg-red-950/35 text-red-900 dark:text-red-100"
    : isCritical
      ? "border-orange-300 dark:border-orange-800/70 bg-orange-50/95 dark:bg-orange-950/30 text-orange-900 dark:text-orange-100"
      : isWarning
        ? "border-amber-300 dark:border-amber-800/60 bg-amber-50/95 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100"
        : "border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] text-[#2B2B2B] dark:text-[#F4EDE2]";

  const barColor = isFull
    ? "bg-red-600"
    : isCritical
      ? "bg-orange-500"
      : isWarning
        ? "bg-amber-500"
        : "bg-[#C18B58]";

  const headline = isFull
    ? tr("Storage Limit Reached (100% Full)")
    : isCritical
      ? tr("Critical Storage Warning (Over 90% Used)")
      : isWarning
        ? tr("Storage Quota Nearing Limit")
        : tr("Family Vault Storage");

  const explanation = isFull
    ? tr("Additional file uploads are paused until you upgrade your family subscription plan or permanently free up space in Archive Trash.")
    : isCritical || isWarning
      ? tr("Your family vault is filling up. Upgrade your subscription plan or clear unused files to avoid interrupted uploads.")
      : tr("Track used, remaining, and total allowance across photos, audio recordings, videos, and documents.");

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors ${toneClasses} ${className}`}>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {isFull || isCritical || isWarning ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <HardDrive className="h-4 w-4 shrink-0 text-[#C18B58]" />
            )}
            <span className="text-xs font-bold">{headline}</span>
            <span className="rounded-full bg-black/5 dark:bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold">
              {pct.toFixed(1)}% {tr("used")}
            </span>
          </div>

          <p className="text-xs opacity-90">{explanation}</p>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] font-semibold">
            <span>
              {tr("Used")}: {formatStorageSize(usedBytes)}
            </span>
            <span>
              {tr("Remaining")}: {formatStorageSize(remainingBytes)}
            </span>
            <span>
              {tr("Allowance")}: {formatStorageSize(limitBytes)}
            </span>
          </div>

          <div className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {access.canManageBilling && (
            <Link
              href={`/${slug}/billing/plans`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#A97544]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{tr("Upgrade Plan")}</span>
            </Link>
          )}
          <Link
            href={`/${slug}/memories/trash`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-white/80 dark:bg-black/20 px-3.5 py-2 text-xs font-semibold hover:bg-white dark:hover:bg-black/35"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{tr("Manage Trash")}</span>
          </Link>
          <Link
            href={`/${slug}/billing/storage`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-white/80 dark:bg-black/20 px-3.5 py-2 text-xs font-semibold hover:bg-white dark:hover:bg-black/35"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>{tr("Storage Details")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
