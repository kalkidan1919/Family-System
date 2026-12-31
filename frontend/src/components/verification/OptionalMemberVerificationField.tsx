"use client";

import React, { useState } from "react";
import { ShieldCheck, ChevronDown, ChevronUp, Upload, X, FileText, Loader2, Sparkles } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export interface OptionalMemberDocDraft {
  documentType: string;
  documentNumberLast4: string;
  note: string;
  file: File | null;
}

export const EMPTY_MEMBER_DOC_DRAFT: OptionalMemberDocDraft = {
  documentType: "BIRTH_CERTIFICATE",
  documentNumberLast4: "",
  note: "",
  file: null,
};

export async function submitOptionalMemberVerification({
  familySlug,
  targetPersonId,
  subjectType = "GENEALOGY_RECORD",
  doc,
  extraNote,
}: {
  familySlug: string;
  targetPersonId?: string | null;
  subjectType?: "GENEALOGY_RECORD" | "USER_IDENTITY" | "SUCCESSION_EVIDENCE";
  doc: OptionalMemberDocDraft;
  extraNote?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!doc.file) return { ok: true };
  const fd = new FormData();
  fd.append("subject_type", subjectType);
  fd.append("document_type", doc.documentType || "BIRTH_CERTIFICATE");
  fd.append("family_slug", familySlug);
  if (targetPersonId) fd.append("target_person_id", targetPersonId);
  if (doc.documentNumberLast4.trim()) fd.append("document_number_last4", doc.documentNumberLast4.trim());
  const combinedNote = [extraNote, doc.note.trim()].filter(Boolean).join(" — ");
  if (combinedNote) fd.append("submission_note", combinedNote);
  fd.append("files", doc.file);

  const res = await apiRequest("/api/v1/verification/submissions/", {
    method: "POST",
    body: fd,
  });
  if (!res.success) {
    return { ok: false, error: res.error?.message || "Document upload failed." };
  }
  return { ok: true };
}

export interface ScannedDocFields {
  first_name?: string;
  father_name?: string;
  grandfather_name?: string;
  amharic_name?: string;
  gender?: string;
  birth_date?: string;
  birth_year?: string;
  birth_place?: string;
  document_number_last4?: string;
  detected_document_type?: string;
}

export function OptionalMemberVerificationField({
  value,
  onChange,
  alwaysExpanded = false,
  enableScan = false,
  onScanExtracted,
}: {
  value: OptionalMemberDocDraft;
  onChange: (next: OptionalMemberDocDraft) => void;
  alwaysExpanded?: boolean;
  enableScan?: boolean;
  onScanExtracted?: (extracted: ScannedDocFields) => void;
}) {
  const { tr } = useLanguage();
  const [expanded, setExpanded] = useState(alwaysExpanded || Boolean(value.file));
  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isExpanded = alwaysExpanded || expanded;

  const runDocumentScan = async (file: File, docType: string) => {
    if (!enableScan) return;
    setScanning(true);
    setScanFeedback(null);
    const fd = new FormData();
    fd.append("file", file);
    if (docType) fd.append("document_type", docType);

    const res = await apiRequest<{ scanned: boolean; extracted: ScannedDocFields; message?: string }>(
      "/api/v1/verification/scan-document/",
      {
        method: "POST",
        body: fd,
      }
    );
    setScanning(false);

    if (res.success && res.data) {
      const ext = res.data.extracted || {};
      if (ext.detected_document_type && !alwaysExpanded) {
        onChange({
          ...value,
          file,
          documentType: ext.detected_document_type,
          documentNumberLast4: ext.document_number_last4 || value.documentNumberLast4,
        });
      } else if (ext.document_number_last4) {
        onChange({
          ...value,
          file,
          documentType: ext.detected_document_type || docType || value.documentType,
          documentNumberLast4: ext.document_number_last4,
        });
      }
      if (onScanExtracted) {
        onScanExtracted(ext);
      }
      setScanFeedback({
        ok: Boolean(res.data.scanned && Object.keys(ext).length > 0),
        text: tr(res.data.message || "Document scanned."),
      });
    } else {
      setScanFeedback({
        ok: false,
        text: tr(res.error?.message || "Could not scan document automatically. You can fill the form manually below."),
      });
    }
  };

  return (
    <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 text-xs">
      {alwaysExpanded ? (
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#C18B58] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-semibold text-sm text-[#2B2B2B] dark:text-[#FAFAFA] block">
                {tr("Upload Official Document (National ID, Passport, or Birth Certificate)")}
              </span>
              <span className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] block mt-0.5">
                {tr("Upload your document first — our system scans visible details to auto-fill the form below, and you can fill or edit any remaining fields.")}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#C18B58] shrink-0" />
            <div className="min-w-0">
              <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] block">
                {tr("Optional: Supporting Document Verification")}
              </span>
              <span className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] block truncate">
                {value.file
                  ? `${value.file.name} (${tr("ready to attach")})`
                  : tr("Attach a birth/marriage certificate or ID now, or skip and verify later.")}
              </span>
            </div>
          </div>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0" />
          )}
        </button>
      )}

      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-[#EAE3D6] dark:border-[#242429] space-y-3">
          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
            {tr("Documents are stored in isolated private storage and reviewed only by authorized admins—never visible to ordinary members or the public.")}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Document Type")}
              </label>
              <select
                value={value.documentType}
                onChange={(e) => onChange({ ...value, documentType: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                <option value="NATIONAL_ID_FAYDA">{tr("National ID / Fayda")}</option>
                <option value="PASSPORT">{tr("Passport")}</option>
                <option value="BIRTH_CERTIFICATE">{tr("Birth Certificate")}</option>
                <option value="KEBELE_ID">{tr("Kebele ID")}</option>
                <option value="MARRIAGE_CERTIFICATE">{tr("Marriage Certificate")}</option>
                <option value="DEATH_CERTIFICATE">{tr("Death Certificate")}</option>
                <option value="OTHER_OFFICIAL">{tr("Other Official Document")}</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Reviewer Note (Optional)")}
              </label>
              <input
                type="text"
                value={value.note}
                onChange={(e) => onChange({ ...value, note: e.target.value })}
                placeholder={tr("Optional context for relationship or identity verification...")}
                className="w-full px-2.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C18B58] bg-white dark:bg-[#141417] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] cursor-pointer transition">
                <Upload className="w-3.5 h-3.5 text-[#C18B58]" />
                <span>{value.file ? tr("Change Document") : tr("Upload Document (PDF, JPG, PNG)")}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    onChange({ ...value, file: f });
                    if (f && enableScan) {
                      void runDocumentScan(f, value.documentType);
                    }
                  }}
                />
              </label>

              {enableScan && value.file && (
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => value.file && void runDocumentScan(value.file, value.documentType)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C18B58] text-white text-xs font-semibold hover:bg-[#A97544] disabled:opacity-60 transition"
                >
                  {scanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{scanning ? tr("Scanning...") : tr("Scan & Auto-Fill")}</span>
                </button>
              )}
            </div>

            {value.file && (
              <div className="flex items-center gap-2 text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                <FileText className="w-3.5 h-3.5 text-brand-ink" />
                <span className="truncate max-w-[180px]">{value.file.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    onChange({ ...value, file: null });
                    setScanFeedback(null);
                  }}
                  className="text-red-600 hover:text-red-700"
                  aria-label={tr("Remove document")}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {scanFeedback && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] ${
                scanFeedback.ok
                  ? "border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                  : "border-amber-200 dark:border-amber-900/50 bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300"
              }`}
            >
              {scanFeedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
