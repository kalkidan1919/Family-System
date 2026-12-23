"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { apiRequest, BACKEND_URL } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface AdminVerificationItem {
  id: string;
  subject_type: string;
  document_type: string;
  status: "PENDING" | "VERIFIED" | "REJECTED" | "WITHDRAWN";
  issuing_country: string;
  document_number_last4: string;
  submission_note: string;
  submitted_by_email: string;
  submitted_by_name: string;
  family_name?: string;
  rejection_reason?: string;
  review_notes?: string;
  created_at: string;
  files: {
    id: string;
    original_filename: string;
    mime_type: string;
    file_size_bytes: number;
    download_url: string;
  }[];
}

export default function AdminVerificationsPage() {
  const { tr } = useLanguage();
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [items, setItems] = useState<AdminVerificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest<AdminVerificationItem[]>(
      `/api/v1/platform-admin/verifications/?status=${statusFilter}`
    );
    if (res.success && Array.isArray(res.data)) {
      setItems(res.data);
    } else {
      setErrorMsg(res.error?.message || tr("Failed to load verification queue."));
    }
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleReview = async (id: string, decision: "VERIFIED" | "REJECTED") => {
    const reason = (rejectReasons[id] || "").trim();
    if (decision === "REJECTED" && reason.length < 5) {
      setErrorMsg(tr("Please enter a clear rejection reason (at least 5 characters)."));
      return;
    }
    setActionBusyId(id);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/platform-admin/verifications/${id}/review/`, {
      method: "POST",
      body: JSON.stringify({ decision, rejection_reason: reason }),
    });
    setActionBusyId(null);
    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Failed to record verification decision."));
      return;
    }
    await loadQueue();
  };

  const inspectDocument = async (fileUrl: string, filename: string) => {
    const token = typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : "";
    const res = await fetch(`${BACKEND_URL}${fileUrl}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!res.ok) {
      setErrorMsg(tr("Failed to fetch protected verification document."));
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#C18B58]">
            <ShieldCheck className="w-4 h-4" />
            <span>{tr("Compliance & Trust")}</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">
            {tr("Identity & Document Verification Queue")}
          </h1>
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-1">
            {tr("Review optional official documents submitted by users. Every file access and decision is audit-logged.")}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {["PENDING", "VERIFIED", "REJECTED", "ALL"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg font-semibold border transition ${
                statusFilter === st
                  ? "bg-[#C18B58] text-white border-[#C18B58]"
                  : "bg-white dark:bg-[#18181B] text-[#5A5A5A] dark:text-[#A1A1AA] border-[#EAE3D6] dark:border-[#2D2D34]"
              }`}
            >
              {tr(st)}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#C18B58]" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#18181B] p-12 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
          {tr("No verification submissions in this filter.")}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#18181B] p-6 space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {item.document_type.replaceAll("_", " ")}
                    </span>
                    <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-[#FAF5EE] dark:bg-[#231D17] text-[#9C6635] dark:text-[#E4BD88]">
                      {item.subject_type.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
                    {item.submitted_by_name} ({item.submitted_by_email})
                    {item.family_name ? ` · ${item.family_name}` : ""}
                    {item.document_number_last4 ? ` · ID ****${item.document_number_last4}` : ""}
                  </p>
                  {item.submission_note && (
                    <p className="mt-2 text-[#2B2B2B] dark:text-[#E4E4E7] italic">
                      &ldquo;{item.submission_note}&rdquo;
                    </p>
                  )}
                </div>

                <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold text-[11px] bg-[#FAF8F5] dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34]">
                  {item.status === "VERIFIED" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : item.status === "REJECTED" ? (
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  {item.status}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {item.files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => inspectDocument(f.download_url, f.original_filename)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#141417] px-3 py-1.5 font-medium hover:border-[#C18B58]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#C18B58]" />
                    <span>{f.original_filename}</span>
                  </button>
                ))}
              </div>

              {item.status === "PENDING" && (
                <div className="pt-3 border-t border-[#EAE3D6] dark:border-[#2D2D34] flex flex-col sm:flex-row sm:items-center gap-3">
                  <input
                    type="text"
                    value={rejectReasons[item.id] || ""}
                    onChange={(e) =>
                      setRejectReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder={tr("Rejection reason (required if rejecting)...")}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#141417]"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusyId === item.id}
                      onClick={() => handleReview(item.id, "VERIFIED")}
                      className="px-4 py-2 rounded-lg bg-[#4A7C59] hover:bg-[#3e694b] text-white font-semibold disabled:opacity-60"
                    >
                      {tr("Approve (Verified)")}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === item.id}
                      onClick={() => handleReview(item.id, "REJECTED")}
                      className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-60"
                    >
                      {tr("Reject")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
