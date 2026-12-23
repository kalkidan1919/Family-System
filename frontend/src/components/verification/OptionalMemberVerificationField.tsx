"use client";

import React, { useState } from "react";
import { ShieldCheck, ChevronDown, ChevronUp, Upload, X, FileText } from "lucide-react";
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

export function OptionalMemberVerificationField({
  value,
  onChange,
}: {
  value: OptionalMemberDocDraft;
  onChange: (next: OptionalMemberDocDraft) => void;
}) {
  const { tr } = useLanguage();
  const [expanded, setExpanded] = useState(Boolean(value.file));

  return (
    <div className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 text-xs">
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
            <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] block truncate">
              {value.file
                ? `${value.file.name} (${tr("ready to attach")})`
                : tr("Attach a birth/marriage certificate or ID now, or skip and verify later.")}
            </span>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#7A7A7A] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#7A7A7A] shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="mt-3 pt-3 border-t border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
          <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
            {tr("Documents are stored in isolated private storage and reviewed only by compliance admins—never visible to other members or the public.")}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Document Type")}
              </label>
              <select
                value={value.documentType}
                onChange={(e) => onChange({ ...value, documentType: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                <option value="BIRTH_CERTIFICATE">{tr("Birth Certificate")}</option>
                <option value="MARRIAGE_CERTIFICATE">{tr("Marriage Certificate")}</option>
                <option value="NATIONAL_ID_FAYDA">{tr("National ID / Fayda")}</option>
                <option value="KEBELE_ID">{tr("Kebele ID")}</option>
                <option value="PASSPORT">{tr("Passport")}</option>
                <option value="DEATH_CERTIFICATE">{tr("Death Certificate")}</option>
                <option value="OTHER_OFFICIAL">{tr("Other Official Document")}</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Last 4 Digits (Optional)")}
              </label>
              <input
                type="text"
                maxLength={8}
                value={value.documentNumberLast4}
                onChange={(e) => onChange({ ...value, documentNumberLast4: e.target.value })}
                placeholder="e.g. 4821"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              />
            </div>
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
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#C18B58]" />
              <span>{value.file ? tr("Change Document") : tr("Select Document (PDF, JPG, PNG)")}</span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  onChange({ ...value, file: f });
                }}
              />
            </label>

            {value.file && (
              <div className="flex items-center gap-2 text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                <FileText className="w-3.5 h-3.5 text-[#C18B58]" />
                <span className="truncate max-w-[180px]">{value.file.name}</span>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, file: null })}
                  className="text-red-600 hover:text-red-700"
                  aria-label={tr("Remove document")}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
