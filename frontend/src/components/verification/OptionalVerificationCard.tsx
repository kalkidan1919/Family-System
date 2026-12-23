"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { apiRequest, BACKEND_URL } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface VerificationFile {
  id: string;
  side_label: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  download_url: string;
}

interface VerificationSubmission {
  id: string;
  subject_type: string;
  document_type: string;
  status: "PENDING" | "VERIFIED" | "REJECTED" | "WITHDRAWN";
  issuing_country: string;
  document_number_last4: string;
  submission_note: string;
  rejection_reason?: string;
  created_at: string;
  files: VerificationFile[];
}

export function OptionalVerificationCard({
  identityStatus,
  onStatusRefresh,
}: {
  identityStatus?: string;
  onStatusRefresh?: () => void;
}) {
  const { tr } = useLanguage();
  const [submissions, setSubmissions] = useState<VerificationSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [subjectType, setSubjectType] = useState("USER_IDENTITY");
  const [documentType, setDocumentType] = useState("NATIONAL_ID_FAYDA");
  const [last4, setLast4] = useState("");
  const [note, setNote] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<VerificationSubmission[]>("/api/v1/verification/submissions/");
    if (res.success && Array.isArray(res.data)) {
      setSubmissions(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (selectedFiles.length === 0) {
      setErrorMsg(tr("Please select at least one supporting file (PDF, JPG, PNG, or WebP)."));
      return;
    }

    setSubmitting(true);
    const fd = new FormData();
    fd.append("subject_type", subjectType);
    fd.append("document_type", documentType);
    fd.append("issuing_country", "Ethiopia");
    if (last4.trim()) fd.append("document_number_last4", last4.trim());
    if (note.trim()) fd.append("submission_note", note.trim());
    selectedFiles.forEach((f) => fd.append("files", f));

    const res = await apiRequest("/api/v1/verification/submissions/", {
      method: "POST",
      body: fd,
    });
    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Failed to submit verification document."));
      return;
    }
    setSuccessMsg(res.message || tr("Verification document uploaded and queued as Pending Review."));
    setSelectedFiles([]);
    setLast4("");
    setNote("");
    await loadSubmissions();
    onStatusRefresh?.();
  };

  const handleWithdraw = async (id: string) => {
    if (!confirm(tr("Withdraw this pending verification submission and delete its uploaded files?"))) return;
    const res = await apiRequest(`/api/v1/verification/submissions/${id}/`, { method: "DELETE" });
    if (res.success) {
      setSubmissions((prev) => prev.filter((s) => s.id !== id));
      onStatusRefresh?.();
    } else {
      setErrorMsg(res.error?.message || tr("Unable to withdraw submission."));
    }
  };

  const openProtectedFile = async (fileUrl: string, filename: string) => {
    const token = typeof window !== "undefined" ? localStorage.getItem("kinkeep_access_token") : "";
    const res = await fetch(`${BACKEND_URL}${fileUrl}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!res.ok) {
      setErrorMsg(tr("Unable to open protected document."));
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

  const currentStatus = (identityStatus || "UNVERIFIED").toUpperCase();

  return (
    <div className="bg-white dark:bg-[#1D1814] rounded-xl border border-[#EAE3D6] dark:border-[#342B22] p-6 sm:p-8 shadow-sm space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2 font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
          <ShieldCheck className="w-4 h-4 text-[#C18B58]" />
          <span>{tr("Optional Identity & Official Record Verification")}</span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            currentStatus === "VERIFIED"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : currentStatus === "PENDING"
              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              : currentStatus === "REJECTED"
              ? "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300"
              : "bg-[#F6F1E9] text-[#7A7A7A] dark:bg-[#2A231B] dark:text-[#B9AA95]"
          }`}
        >
          {tr(currentStatus)}
        </span>
      </div>

      <p className="text-[11px] text-[#736B5E] dark:text-[#B9AA95] leading-relaxed">
        {tr(
          "Submitting official documents (National ID, Passport, Birth or Marriage Certificate) is completely optional. Uploaded documents are encrypted in isolated private storage and visible only to you and authorized compliance reviewers—never to other family members or the public."
        )}
      </p>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3 pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Verification Purpose")}
            </label>
            <select
              value={subjectType}
              onChange={(e) => setSubjectType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E]"
            >
              <option value="USER_IDENTITY">{tr("Personal Identity")}</option>
              <option value="GENEALOGY_RECORD">{tr("Family Relationship Certificate")}</option>
              <option value="SUCCESSION_EVIDENCE">{tr("Succession Supporting Record")}</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Document Type")}
            </label>
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E]"
            >
              <option value="NATIONAL_ID_FAYDA">{tr("National ID / Fayda")}</option>
              <option value="PASSPORT">{tr("Passport")}</option>
              <option value="KEBELE_ID">{tr("Kebele ID")}</option>
              <option value="BIRTH_CERTIFICATE">{tr("Birth Certificate")}</option>
              <option value="MARRIAGE_CERTIFICATE">{tr("Marriage Certificate")}</option>
              <option value="DEATH_CERTIFICATE">{tr("Death Certificate")}</option>
              <option value="OTHER_OFFICIAL">{tr("Other Official Document")}</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Last 4 Digits (Optional)")}
            </label>
            <input
              type="text"
              maxLength={8}
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              placeholder="e.g. 4821"
              className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E]"
            />
          </div>
        </div>

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr("Optional context for the reviewer...")}
          className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] px-3.5 py-2 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-[#14110E] font-medium">
            <Upload className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>
              {selectedFiles.length > 0
                ? `${selectedFiles.length} ${tr("file(s) ready")}`
                : tr("Select Document (PDF, JPG, PNG)")}
            </span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
              className="hidden"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{tr("Submit for Review")}</span>
          </button>
        </div>
      </form>

      {!loading && submissions.length > 0 && (
        <div className="border-t border-[#EAE3D6] dark:border-[#342B22] pt-4 space-y-2.5">
          <p className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
            {tr("Your Private Submissions")} ({submissions.length})
          </p>
          {submissions.map((sub) => (
            <div
              key={sub.id}
              className="rounded-lg border border-[#EAE3D6] dark:border-[#342B22] p-3 space-y-2 bg-[#FAF8F5]/60 dark:bg-[#14110E]/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {sub.status === "VERIFIED" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : sub.status === "REJECTED" ? (
                    <XCircle className="w-4 h-4 text-red-600" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-600" />
                  )}
                  <span>{sub.document_type.replaceAll("_", " ")}</span>
                  <span className="text-[10px] rounded-full px-2 py-0.5 bg-white dark:bg-[#1D1814] border border-[#EAE3D6] dark:border-[#342B22]">
                    {tr(sub.status)}
                  </span>
                </div>
                {(sub.status === "PENDING" || sub.status === "REJECTED") && (
                  <button
                    type="button"
                    onClick={() => handleWithdraw(sub.id)}
                    className="text-[11px] text-red-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{tr("Withdraw")}</span>
                  </button>
                )}
              </div>

              {sub.rejection_reason && (
                <p className="text-[11px] text-red-600 dark:text-red-300">
                  {tr("Rejection reason")}: {sub.rejection_reason}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {sub.files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => openProtectedFile(f.download_url, f.original_filename)}
                    className="inline-flex items-center gap-1 rounded border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-2.5 py-1 text-[11px] hover:border-[#C18B58]"
                  >
                    <FileText className="w-3 h-3 text-[#C18B58]" />
                    <span>{f.original_filename}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
