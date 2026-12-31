"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Loader2, XCircle } from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface Submission {
  id: string;
  subject_type: string;
  document_type: string;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  issuing_country: string;
  document_number_last4: string;
  submission_note: string;
  family_name: string;
  target_person_name: string;
  submitted_by_name: string;
  submitted_by_email: string;
  reviewed_by_email: string;
  reviewed_at: string | null;
  rejection_reason: string;
  created_at: string;
  files: { id: string; side_label: string; original_filename: string; download_url: string }[];
}

const FILTERS = ["PENDING", "VERIFIED", "REJECTED", "ALL"] as const;
const FILTER_LABELS: Record<(typeof FILTERS)[number], string> = {
  PENDING: "Waiting for review",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  ALL: "All",
};
const SUBJECT_LABELS: Record<string, string> = {
  USER_IDENTITY: "User identity",
  GENEALOGY_RECORD: "Family relationship record",
  SUCCESSION_EVIDENCE: "Succession evidence",
};
const DOCUMENT_LABELS: Record<string, string> = {
  NATIONAL_ID_FAYDA: "National ID / Fayda",
  PASSPORT: "Passport",
  KEBELE_ID: "Kebele ID",
  BIRTH_CERTIFICATE: "Birth Certificate",
  MARRIAGE_CERTIFICATE: "Marriage Certificate",
  DEATH_CERTIFICATE: "Death Certificate",
  COURT_OR_MEDICAL_RECORD: "Court / Medical Record",
  OTHER_OFFICIAL: "Other Official Document",
};
const MUTED = "text-[#736B5E] dark:text-[#A1A1AA]";

export default function AdminVerificationsPage() {
  const { tr } = useLanguage();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("PENDING");
  const [items, setItems] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(`/api/v1/platform-admin/verifications/?status=${filter}`);
    setLoading(false);
    if (res.success && Array.isArray(res.data)) setItems(res.data);
    else {
      setItems([]);
      setError(res.error?.message || "Could not load verification documents.");
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const openFile = async (url: string) => {
    setError("");
    // Opened before the request so the browser does not treat it as a blocked pop-up
    const tab = window.open("", "_blank");
    try {
      const token = localStorage.getItem("kinkeep_access_token");
      const res = await fetch(resolveMediaUrl(`${url}?inline=1`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error();
      const blobUrl = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = blobUrl;
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      tab?.close();
      setError("Could not open this document. Please try again.");
    }
  };

  const review = async (id: string, decision: "VERIFIED" | "REJECTED") => {
    setBusyId(id);
    setError("");
    const res = await apiRequest(`/api/v1/platform-admin/verifications/${id}/review/`, {
      method: "POST",
      body: JSON.stringify({ decision, rejection_reason: decision === "REJECTED" ? reason.trim() : "" }),
    });
    setBusyId("");
    if (!res.success) {
      setError(res.error?.message || "Could not save this decision.");
      return;
    }
    setRejectingId("");
    setReason("");
    load();
  };

  return (
    <div className="p-6 md:p-10">
      <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] md:text-3xl">
        {tr("Document verification")}
      </h1>
      <p className={`mt-1 text-xs ${MUTED}`}>
        {tr("Open each document before you decide. Every view and decision is recorded in the audit log.")}
      </p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={tr("Filter by status")}>
        {FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => {
              setError("");
              setFilter(value);
            }}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
              filter === value
                ? "border-[#9C6635] bg-[#9C6635] text-white"
                : `border-[#EAE3D6] bg-white dark:border-[#242429] dark:bg-[#141417] ${MUTED}`
            }`}
          >
            {tr(FILTER_LABELS[value])}
          </button>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-6 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {tr(error)}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
        </div>
      ) : items.length === 0 ? (
        !error && (
          <p className={`mt-6 rounded-3xl border border-[#EAE3D6] bg-white p-12 text-center text-sm dark:border-[#242429] dark:bg-[#141417] ${MUTED}`}>
            {filter === "PENDING" ? tr("Nothing is waiting for review.") : tr("No documents here yet.")}
          </p>
        )
      ) : (
        <ul className="mt-6 space-y-4">
          {items.map((s) => (
            <li
              key={s.id}
              className="rounded-3xl border border-[#EAE3D6] bg-white p-6 text-xs shadow-sm dark:border-[#242429] dark:bg-[#141417]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr(DOCUMENT_LABELS[s.document_type] || s.document_type)}
                  </h2>
                  <p className={`mt-0.5 ${MUTED}`}>
                    {tr(SUBJECT_LABELS[s.subject_type] || s.subject_type)} · {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                    s.status === "VERIFIED"
                      ? "bg-[#EAF3EC] text-[#3B6A49] dark:bg-[#1E3325] dark:text-[#7BE0A3]"
                      : s.status === "REJECTED"
                      ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                      : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  }`}
                >
                  {tr(FILTER_LABELS[s.status])}
                </span>
              </div>

              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  [tr("Submitted by"), `${s.submitted_by_name} (${s.submitted_by_email})`],
                  [tr("Family"), s.family_name],
                  [tr("About"), s.target_person_name],
                  [
                    tr("Issued in"),
                    s.issuing_country + (s.document_number_last4 ? ` · •••• ${s.document_number_last4}` : ""),
                  ],
                ]
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt className={MUTED}>{label}</dt>
                      <dd className="mt-0.5 break-words font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{value}</dd>
                    </div>
                  ))}
              </dl>
              {s.submission_note && (
                <p className="mt-4 rounded-xl bg-[#FAF8F5] p-3 leading-relaxed dark:bg-[#1A1A1F]">{s.submission_note}</p>
              )}
              {s.rejection_reason && (
                <p className="mt-4 text-red-700 dark:text-red-300">
                  {tr("Reason:")} {s.rejection_reason}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#EAE3D6] pt-5 dark:border-[#242429]">
                {s.files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => openFile(f.download_url)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#EAE3D6] px-3 py-2 font-semibold hover:border-[#C18B58] dark:border-[#2D2D34]"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-brand-ink" />
                    <span className="truncate">{f.original_filename}</span>
                  </button>
                ))}
                {s.status === "PENDING" && rejectingId !== s.id && (
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => {
                        setReason("");
                        setRejectingId(s.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/30"
                    >
                      <XCircle className="h-4 w-4" />
                      {tr("Reject")}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => review(s.id, "VERIFIED")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 font-semibold text-white hover:bg-[#3B6A49] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {tr("Verify")}
                    </button>
                  </div>
                )}
              </div>

              {rejectingId === s.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    review(s.id, "REJECTED");
                  }}
                  className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
                >
                  <label className="flex-1 font-semibold">
                    <span className="mb-1.5 block">{tr("Tell them what to fix")}</span>
                    <input
                      autoFocus
                      required
                      minLength={5}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full rounded-xl border border-[#EAE3D6] bg-white p-2.5 font-normal dark:border-[#2D2D34] dark:bg-[#1A1A1F]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setRejectingId("")}
                    className="rounded-xl border border-[#EAE3D6] px-4 py-2.5 font-semibold dark:border-[#2D2D34]"
                  >
                    {tr("Cancel")}
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === s.id}
                    className="rounded-xl bg-[#9A3B3B] px-4 py-2.5 font-semibold text-white hover:bg-[#802E2E] disabled:opacity-50"
                  >
                    {tr("Reject document")}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
