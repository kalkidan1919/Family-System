"use client";

import React, { useMemo, useState } from "react";
import { X, Loader2, UserPlus, Link2, AlertCircle } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  EMPTY_MEMBER_DOC_DRAFT,
  OptionalMemberDocDraft,
  OptionalMemberVerificationField,
  submitOptionalMemberVerification,
} from "@/components/verification/OptionalMemberVerificationField";

export type RelativeOptionKey =
  | "WIFE"
  | "HUSBAND"
  | "PARTNER"
  | "FATHER"
  | "MOTHER"
  | "SON"
  | "DAUGHTER"
  | "BROTHER"
  | "SISTER"
  | "UNCLE"
  | "AUNT"
  | "GRANDFATHER"
  | "GRANDMOTHER"
  | "GRANDCHILD"
  | "NEPHEW"
  | "NIECE"
  | "COUSIN";

interface MinimalPerson {
  id: string;
  first_name?: string;
  full_name?: string;
  gender?: string;
}

interface AddRelativeModalProps {
  familySlug: string;
  anchorPerson: {
    id: string;
    first_name: string;
    full_name: string;
    parents?: MinimalPerson[];
    children?: MinimalPerson[];
    siblings?: MinimalPerson[];
  };
  allPersons: MinimalPerson[];
  initialOption?: RelativeOptionKey;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const RELATION_OPTION_META: Record<
  RelativeOptionKey,
  {
    backendKind: string;
    defaultGender: "MALE" | "FEMALE" | "UNKNOWN";
    label: string;
    needsSide?: boolean;
    group: "SPOUSE" | "DIRECT" | "EXTENDED";
  }
> = {
  WIFE: { backendKind: "WIFE", defaultGender: "FEMALE", label: "Wife", group: "SPOUSE" },
  HUSBAND: { backendKind: "HUSBAND", defaultGender: "MALE", label: "Husband", group: "SPOUSE" },
  PARTNER: { backendKind: "PARTNER", defaultGender: "UNKNOWN", label: "Spouse / Partner (General)", group: "SPOUSE" },
  FATHER: { backendKind: "PARENT_OF", defaultGender: "MALE", label: "Father (Parent)", group: "DIRECT" },
  MOTHER: { backendKind: "PARENT_OF", defaultGender: "FEMALE", label: "Mother (Parent)", group: "DIRECT" },
  SON: { backendKind: "CHILD_OF", defaultGender: "MALE", label: "Son (Child)", group: "DIRECT" },
  DAUGHTER: { backendKind: "CHILD_OF", defaultGender: "FEMALE", label: "Daughter (Child)", group: "DIRECT" },
  BROTHER: { backendKind: "SIBLING_OF", defaultGender: "MALE", label: "Brother (Sibling)", group: "DIRECT" },
  SISTER: { backendKind: "SIBLING_OF", defaultGender: "FEMALE", label: "Sister (Sibling)", group: "DIRECT" },
  UNCLE: { backendKind: "UNCLE", defaultGender: "MALE", label: "Uncle", needsSide: true, group: "EXTENDED" },
  AUNT: { backendKind: "AUNT", defaultGender: "FEMALE", label: "Aunt", needsSide: true, group: "EXTENDED" },
  GRANDFATHER: { backendKind: "GRANDPARENT", defaultGender: "MALE", label: "Grandfather", needsSide: true, group: "EXTENDED" },
  GRANDMOTHER: { backendKind: "GRANDPARENT", defaultGender: "FEMALE", label: "Grandmother", needsSide: true, group: "EXTENDED" },
  GRANDCHILD: { backendKind: "GRANDCHILD", defaultGender: "UNKNOWN", label: "Grandchild (Grandson / Granddaughter)", group: "EXTENDED" },
  NEPHEW: { backendKind: "NEPHEW", defaultGender: "MALE", label: "Nephew (Sibling's Son)", group: "EXTENDED" },
  NIECE: { backendKind: "NIECE", defaultGender: "FEMALE", label: "Niece (Sibling's Daughter)", group: "EXTENDED" },
  COUSIN: { backendKind: "COUSIN", defaultGender: "UNKNOWN", label: "Cousin", needsSide: true, group: "EXTENDED" },
};

export function AddRelativeModal({
  familySlug,
  anchorPerson,
  allPersons,
  initialOption = "WIFE",
  onClose,
  onSuccess,
}: AddRelativeModalProps) {
  const { tr } = useLanguage();

  const [mode, setMode] = useState<"NEW" | "EXISTING">("NEW");
  const [optionKey, setOptionKey] = useState<RelativeOptionKey>(initialOption);
  const [targetPersonId, setTargetPersonId] = useState("");
  const [lineageSide, setLineageSide] = useState<"" | "PATERNAL" | "MATERNAL">("");
  const [intermediateId, setIntermediateId] = useState("");
  const [relationshipType, setRelationshipType] = useState("");
  const [explanation, setExplanation] = useState("");

  // New person form fields
  const meta = RELATION_OPTION_META[optionKey];
  const [firstName, setFirstName] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [grandfatherName, setGrandfatherName] = useState("");
  const [amharicName, setAmharicName] = useState("");
  const [gender, setGender] = useState<"MALE" | "FEMALE" | "OTHER" | "UNKNOWN">(meta.defaultGender);
  const [isLiving, setIsLiving] = useState(true);
  const [birthYear, setBirthYear] = useState("");
  const [birthPlace, setBirthPlace] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationDoc, setVerificationDoc] = useState<OptionalMemberDocDraft>(EMPTY_MEMBER_DOC_DRAFT);

  const handleOptionChange = (nextKey: RelativeOptionKey) => {
    setOptionKey(nextKey);
    const nextMeta = RELATION_OPTION_META[nextKey];
    setGender(nextMeta.defaultGender);
    setIntermediateId("");
    setRelationshipType(nextMeta.group === "SPOUSE" ? "MARRIED" : "BIOLOGICAL");
    setError(null);
  };

  const existingCandidates = useMemo(
    () => allPersons.filter((p) => p.id !== anchorPerson.id),
    [allPersons, anchorPerson.id]
  );

  const intermediateCandidates = useMemo(() => {
    if (optionKey === "UNCLE" || optionKey === "AUNT" || optionKey === "GRANDFATHER" || optionKey === "GRANDMOTHER") {
      return anchorPerson.parents || [];
    }
    if (optionKey === "GRANDCHILD") {
      return anchorPerson.children || [];
    }
    if (optionKey === "NEPHEW" || optionKey === "NIECE") {
      return anchorPerson.siblings || [];
    }
    if (optionKey === "COUSIN") {
      return allPersons.filter(
        (p) => p.id !== anchorPerson.id && !(anchorPerson.parents || []).some((pr) => pr.id === p.id)
      );
    }
    return [];
  }, [optionKey, anchorPerson, allPersons]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "NEW" && !firstName.trim()) {
      setError(tr("First name is required."));
      return;
    }
    if (mode === "EXISTING" && !targetPersonId) {
      setError(tr("Please select an existing family member to connect."));
      return;
    }

    setSubmitting(true);
    const payload: Record<string, any> = {
      mode,
      relation_kind: meta.backendKind,
      relationship_type:
        relationshipType || (meta.group === "SPOUSE" ? "MARRIED" : "BIOLOGICAL"),
      lineage_side: meta.needsSide ? lineageSide : "",
      intermediate_person_id: intermediateId || null,
      explanation: explanation.trim(),
    };

    if (mode === "EXISTING") {
      payload.target_person_id = targetPersonId;
    } else {
      payload.first_name = firstName.trim();
      payload.father_name = fatherName.trim();
      payload.grandfather_name = grandfatherName.trim();
      payload.amharic_name = amharicName.trim();
      payload.gender = gender;
      payload.is_living = isLiving;
      payload.birth_year = birthYear ? parseInt(birthYear, 10) : null;
      payload.birth_place = birthPlace.trim();
    }

    const res = await apiRequest(`/api/v1/families/by-slug/${familySlug}/persons/${anchorPerson.id}/relatives/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setSubmitting(false);
    if (!res.success) {
      setError(tr(res.error?.message || "Could not add relationship."));
      return;
    }

    if (verificationDoc.file) {
      const createdPersonId =
        res.data?.id && res.data?.first_name ? res.data.id : targetPersonId || anchorPerson.id;
      const docRes = await submitOptionalMemberVerification({
        familySlug,
        targetPersonId: createdPersonId,
        subjectType: "GENEALOGY_RECORD",
        doc: verificationDoc,
        extraNote: `Relative connection for ${anchorPerson.full_name} (${optionKey})`,
      });
      if (!docRes.ok) {
        onSuccess(
          `${tr(res.message || "Relative connected successfully.")} (${tr(
            docRes.error || "Optional supporting document failed to upload."
          )})`
        );
        return;
      }
    }

    onSuccess(tr(res.message || "Relative connected successfully."));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-[#141417] rounded-2xl max-w-xl w-full p-6 border border-[#EAE3D6] dark:border-[#242429] shadow-2xl space-y-4 my-8">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAE3D6] dark:border-[#242429]">
          <div>
            <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Add Relative for")} {anchorPerson.full_name}
            </h3>
            <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] mt-0.5">
              {tr("Automatically creates accurate bidirectional links without duplicate or conflicting records.")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr("Close")}
            className="text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F6F1E9] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] text-xs">
          <button
            type="button"
            onClick={() => setMode("NEW")}
            className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              mode === "NEW"
                ? "bg-white dark:bg-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-xs"
                : "text-[#7A7A7A] dark:text-[#A1A1AA]"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{tr("Create New Person")}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("EXISTING")}
            disabled={existingCandidates.length === 0}
            className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
              mode === "EXISTING"
                ? "bg-white dark:bg-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-xs"
                : "text-[#7A7A7A] dark:text-[#A1A1AA]"
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{tr("Link Existing Person")}</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Expanded Relationship Picker */}
          <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-3">
            <div>
              <label className="block font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Who is this relative to")} {anchorPerson.first_name}? <span className="text-[#C18B58]">*</span>
              </label>
              <select
                value={optionKey}
                onChange={(e) => handleOptionChange(e.target.value as RelativeOptionKey)}
                className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                <optgroup label={tr("Marriage & Partnership")}>
                  <option value="WIFE">{tr("Wife")}</option>
                  <option value="HUSBAND">{tr("Husband")}</option>
                  <option value="PARTNER">{tr("Spouse / Partner (General)")}</option>
                </optgroup>
                <optgroup label={tr("Parents, Children & Siblings")}>
                  <option value="FATHER">{tr("Father (Parent)")}</option>
                  <option value="MOTHER">{tr("Mother (Parent)")}</option>
                  <option value="SON">{tr("Son (Child)")}</option>
                  <option value="DAUGHTER">{tr("Daughter (Child)")}</option>
                  <option value="BROTHER">{tr("Brother (Sibling)")}</option>
                  <option value="SISTER">{tr("Sister (Sibling)")}</option>
                </optgroup>
                <optgroup label={tr("Extended Relatives (Uncles, Aunts, Grandparents & More)")}>
                  <option value="UNCLE">{tr("Uncle")}</option>
                  <option value="AUNT">{tr("Aunt")}</option>
                  <option value="GRANDFATHER">{tr("Grandfather")}</option>
                  <option value="GRANDMOTHER">{tr("Grandmother")}</option>
                  <option value="GRANDCHILD">{tr("Grandchild (Grandson / Granddaughter)")}</option>
                  <option value="NEPHEW">{tr("Nephew (Sibling's Son)")}</option>
                  <option value="NIECE">{tr("Niece (Sibling's Daughter)")}</option>
                  <option value="COUSIN">{tr("Cousin")}</option>
                </optgroup>
              </select>
            </div>

            {meta.needsSide && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                    {tr("Family Side (Optional)")}
                  </label>
                  <select
                    value={lineageSide}
                    onChange={(e) => setLineageSide(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    <option value="">{tr("Unspecified / Either Side")}</option>
                    <option value="PATERNAL">{tr("Paternal Side (Father's Family)")}</option>
                    <option value="MATERNAL">{tr("Maternal Side (Mother's Family)")}</option>
                  </select>
                </div>

                {intermediateCandidates.length > 0 && (
                  <div>
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                      {tr("Connect via Existing Link (Optional)")}
                    </label>
                    <select
                      value={intermediateId}
                      onChange={(e) => setIntermediateId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="">{tr("-- Auto / Record Claim --")}</option>
                      {intermediateCandidates.map((ic) => (
                        <option key={ic.id} value={ic.id}>
                          {ic.full_name || ic.first_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {!meta.needsSide && intermediateCandidates.length > 0 && (
              <div>
                <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                  {tr("Through Which Relative? (Optional)")}
                </label>
                <select
                  value={intermediateId}
                  onChange={(e) => setIntermediateId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                >
                  <option value="">{tr("-- Auto / Record Claim --")}</option>
                  {intermediateCandidates.map((ic) => (
                    <option key={ic.id} value={ic.id}>
                      {ic.full_name || ic.first_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Target Existing OR New Person Fields */}
          {mode === "EXISTING" ? (
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Select Existing Family Member")} <span className="text-[#C18B58]">*</span>
              </label>
              <select
                required
                value={targetPersonId}
                onChange={(e) => setTargetPersonId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              >
                <option value="">{tr("-- Select a person --")}</option>
                {existingCandidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.first_name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("First Name")} <span className="text-[#C18B58]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder={tr("e.g. Kidanemariam")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Father's Name")}
                  </label>
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder={tr("e.g. Mikre")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Grandfather's Name")}
                  </label>
                  <input
                    type="text"
                    value={grandfatherName}
                    onChange={(e) => setGrandfatherName(e.target.value)}
                    placeholder={tr("Optional")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Amharic / Local Script Name")}
                  </label>
                  <input
                    type="text"
                    value={amharicName}
                    onChange={(e) => setAmharicName(e.target.value)}
                    placeholder={tr("e.g. ኪዳነማርያም ሚክሬ")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Gender")}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    <option value="MALE">{tr("Male")}</option>
                    <option value="FEMALE">{tr("Female")}</option>
                    <option value="OTHER">{tr("Other")}</option>
                    <option value="UNKNOWN">{tr("Unknown")}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Status")}
                  </label>
                  <select
                    value={isLiving ? "LIVING" : "DECEASED"}
                    onChange={(e) => setIsLiving(e.target.value === "LIVING")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    <option value="LIVING">{tr("Living")}</option>
                    <option value="DECEASED">{tr("Deceased")}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Birth Year")}
                  </label>
                  <input
                    type="number"
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    placeholder={tr("e.g. 1968")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Birthplace")}
                  </label>
                  <input
                    type="text"
                    value={birthPlace}
                    onChange={(e) => setBirthPlace(e.target.value)}
                    placeholder={tr("e.g. Gondar")}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
              {tr("Relationship Note (Optional)")}
            </label>
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder={tr("e.g. Father's older brother from Gondar")}
              className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]"
            />
          </div>

          <OptionalMemberVerificationField value={verificationDoc} onChange={setVerificationDoc} />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA]"
            >
              {tr("Cancel")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{tr("Save Relative & Connection")}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
