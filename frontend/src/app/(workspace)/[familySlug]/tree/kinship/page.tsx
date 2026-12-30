"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Loader2,
  Search,
  UserCheck,
  ExternalLink,
  AlertCircle,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

interface PersonOption {
  id: string;
  full_name: string;
  first_name: string;
  amharic_name?: string;
  aliases?: string;
  nickname?: string;
  gender: string;
  is_living: boolean;
  birth_year?: number | null;
  death_year?: number | null;
  birth_place?: string;
  biography?: string;
  avatar_url?: string;
  generation_level?: number;
  has_duplicate_name?: boolean;
  mother_name?: string;
  parents_summary?: string;
  spouse_summary?: string;
  disambiguation_label?: string;
}

interface PathNode {
  id: string;
  full_name: string;
  gender: string;
  is_living: boolean;
  birth_year?: number | null;
  avatar_url?: string;
}

interface AlternativePath {
  relationship_en: string;
  detailed_title?: string;
  relationship_am: string;
  side?: string | null;
  side_label?: string | null;
  degree: number;
  common_ancestor?: { id: string; name: string } | null;
  summary: string;
  path_nodes?: PathNode[];
  explanation_sentences?: string[];
}

interface KinshipApiResult {
  relationship_code: string;
  relationship_en: string;
  detailed_title?: string;
  relationship_am: string;
  side?: string | null;
  side_label?: string | null;
  degree: number;
  common_ancestor?: { id: string; name: string } | null;
  description: string;
  summary?: string;
  path_nodes?: PathNode[];
  explanation_sentences?: string[];
  is_ambiguous?: boolean;
  ambiguity_notes?: string[];
  alternative_paths?: AlternativePath[];
}

export default function FindMyRelationshipPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "family";

  const [loading, setLoading] = useState(true);
  const [relatives, setRelatives] = useState<PersonOption[]>([]);
  const [myVerifiedPersonId, setMyVerifiedPersonId] = useState<string | null>(null);
  const [myPendingLink, setMyPendingLink] = useState<any | null>(null);
  const [linkClaimBusy, setLinkClaimBusy] = useState(false);
  const [claimPersonId, setClaimPersonId] = useState("");
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);

  const [personA, setPersonA] = useState("");
  const [personB, setPersonB] = useState("");
  const [calculating, setCalculating] = useState(false);
  const [result, setResult] = useState<KinshipApiResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [personsRes, linksRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${slug}/persons/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/person-links/`),
    ]);

    let verifiedPid: string | null = null;
    if (linksRes.success && linksRes.data) {
      const myLink = linksRes.data.my_link;
      if (myLink?.is_verified) {
        verifiedPid = myLink.person_id;
        setMyVerifiedPersonId(verifiedPid);
        setMyPendingLink(null);
      } else if (myLink && !myLink.is_verified) {
        setMyVerifiedPersonId(null);
        setMyPendingLink(myLink);
      } else {
        setMyVerifiedPersonId(null);
        setMyPendingLink(null);
      }
    }

    if (personsRes.success && Array.isArray(personsRes.data)) {
      const list: PersonOption[] = personsRes.data;
      setRelatives(list);
      if (list.length > 0) {
        setPersonA(verifiedPid || "");
        setClaimPersonId("");
        setPersonB("");
      }
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    async function computeKinship() {
      if (!personA || !personB) {
        setResult(null);
        return;
      }
      setCalculating(true);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/kinship/calculate/`, {
        method: "POST",
        body: JSON.stringify({ person_a_id: personA, person_b_id: personB }),
      });
      setCalculating(false);
      if (res.success && res.data) {
        setResult(res.data);
      }
    }
    computeKinship();
  }, [slug, personA, personB]);

  const handleRequestLink = async () => {
    if (!claimPersonId) return;
    setLinkClaimBusy(true);
    setLinkFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/person-links/`, {
      method: "POST",
      body: JSON.stringify({ person_id: claimPersonId }),
    });
    setLinkClaimBusy(false);
    if (res.success) {
      setLinkFeedback(res.message || "Profile link updated.");
      loadData();
    } else {
      setLinkFeedback(res.error?.message || "Failed to request profile link.");
    }
  };

  const rememberSelectedOption = useCallback((picked: PersonOption | null) => {
    if (!picked) return;
    setRelatives((prev) => (prev.some((x) => x.id === picked.id) ? prev : [...prev, picked]));
  }, []);

  const targetPerson = useMemo(
    () => relatives.find((r) => r.id === personB) || null,
    [relatives, personB]
  );

  const focalPerson = useMemo(
    () => relatives.find((r) => r.id === personA) || null,
    [relatives, personA]
  );

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-16">
      {/* Header */}
      <div className="pb-4 border-b border-[#EAE3D6] dark:border-[#242429]">
        <Link
          href={`/${slug}/tree`}
          className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] flex items-center mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Tree Canvas")}
        </Link>
        <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {tr("Find My Relationship")}
        </h1>
        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
          {tr("Search for any relative in your Family Space to discover your exact recorded relationship, lineage side, and connection path.")}
        </p>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-12 border border-[#EAE3D6] dark:border-[#242429] flex flex-col items-center justify-center text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
          <Loader2 className="w-6 h-6 animate-spin text-brand-ink mb-2" />
          <span>{tr("Loading family profiles...")}</span>
        </div>
      ) : relatives.length === 0 ? (
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-10 border border-[#EAE3D6] dark:border-[#242429] text-center space-y-3">
          <p className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("No family tree profiles recorded yet.")}
          </p>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
            {tr("Add relatives to the Family Tree first to calculate family relationships.")}
          </p>
          <Link
            href={`/${slug}/tree`}
            className="inline-block px-4 py-2 rounded-md bg-brand text-white text-xs font-semibold"
          >
            {tr("Go to Family Tree")}
          </Link>
        </div>
      ) : (
        <>
          {/* Account-to-Person Linking Helper when not verified */}
          {!myVerifiedPersonId && (
            <div className="bg-[#FAF5EE] dark:bg-[#241E17] rounded-xl p-5 border border-[#EAE3D6] dark:border-[#242429] space-y-3 text-xs">
              <div className="flex items-start space-x-2.5">
                <UserCheck className="w-4 h-4 text-brand-ink shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {myPendingLink
                      ? `Pending Link Verification: ${myPendingLink.person_name}`
                      : "Connect Your Account to Your Tree Profile"}
                  </p>
                  <p className="text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">
                    {myPendingLink
                      ? "Your account link request is awaiting verification by the Family Owner or Steward. You can still compare any two relatives below."
                      : "Request to link your Adera account to your Person record so Adera always calculates relationships from your perspective automatically."}
                  </p>
                </div>
              </div>
              {linkFeedback && (
                <p className="text-xs font-medium text-emerald-700">{linkFeedback}</p>
              )}
              {!myPendingLink && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                  <div className="flex-1 min-w-[220px]">
                    <SearchableRelativePicker
                      slug={slug}
                      relatives={relatives}
                      selectedId={claimPersonId}
                      onSelect={(id, opt) => {
                        rememberSelectedOption(opt);
                        setClaimPersonId(id);
                      }}
                      placeholder={tr("Search your name in the family tree...")}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={linkClaimBusy || !claimPersonId}
                    onClick={handleRequestLink}
                    className="px-4 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    {linkClaimBusy ? tr("Submitting...") : tr("Link My Account")}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Search Pickers (No Dropdown Lists) */}
          <div className="bg-white dark:bg-[#141417] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {myVerifiedPersonId && personA === myVerifiedPersonId
                      ? tr("From You (Verified Profile)")
                      : tr("From Relative (Person 1)")}
                  </label>
                  {myVerifiedPersonId && personA !== myVerifiedPersonId && (
                    <button
                      type="button"
                      onClick={() => setPersonA(myVerifiedPersonId)}
                      className="text-[12px] font-semibold text-brand-ink hover:underline"
                    >
                      {tr("Reset to Me")}
                    </button>
                  )}
                </div>
                <SearchableRelativePicker
                  slug={slug}
                  relatives={relatives}
                  selectedId={personA}
                  myVerifiedPersonId={myVerifiedPersonId}
                  onSelect={(id, opt) => {
                    rememberSelectedOption(opt);
                    setPersonA(id);
                  }}
                  placeholder={tr("Search starting relative (name, mother, spouse, birthplace)...")}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA] mb-1.5">
                  {tr("Target Relative (Person 2)")}
                </label>
                <SearchableRelativePicker
                  slug={slug}
                  relatives={relatives}
                  selectedId={personB}
                  excludeId={personA}
                  myVerifiedPersonId={myVerifiedPersonId}
                  onSelect={(id, opt) => {
                    rememberSelectedOption(opt);
                    setPersonB(id);
                  }}
                  placeholder={tr("Search target relative (name, mother, spouse, birthplace)...")}
                />
              </div>
            </div>

            {(!personA || !personB) && (
              <div className="p-5 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                {tr("Select both Person 1 and Target Relative above to calculate their confirmed relationship path.")}
              </div>
            )}

            {/* Result Card */}
            {calculating ? (
              <div className="p-6 rounded-xl bg-[#F6F1E9]/70 border border-[#EAE3D6] dark:border-[#242429] flex items-center space-x-2 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
                <span>{tr("Calculating relationship path...")}</span>
              </div>
            ) : (
              result &&
              targetPerson && (
                <div className="p-6 rounded-xl bg-[#F6F1E9]/70 border border-[#EAE3D6] dark:border-[#242429] space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center space-x-3.5">
                      {targetPerson.avatar_url ? (
                        <img
                          src={resolveMediaUrl(targetPerson.avatar_url)}
                          alt={targetPerson.full_name}
                          className="w-14 h-14 rounded-full object-cover border border-[#EAE3D6] dark:border-[#242429]"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-full bg-[#8B5E3C] text-white flex items-center justify-center font-serif font-bold text-xl shrink-0">
                          {targetPerson.first_name.charAt(0)}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center flex-wrap gap-2">
                          <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {targetPerson.full_name}
                          </h2>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                              targetPerson.is_living
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-gray-100 text-gray-700 border border-gray-200"
                            }`}
                          >
                            {targetPerson.is_living ? "Living" : "Deceased"}
                          </span>
                          {result.side && result.relationship_code !== "UNLINKED" && (
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                                result.side === "PATERNAL"
                                  ? "bg-[#FAF5EE] dark:bg-[#241E17] border-[#C18B58]/40 text-[#9C6635] dark:text-[#E4BD88]"
                                  : result.side === "MATERNAL"
                                  ? "bg-[#EBF5F2] border-[#2E6F64]/40 text-[#2E6F64]"
                                  : result.side === "BOTH"
                                  ? "bg-purple-50 border-purple-200 text-purple-800"
                                  : "bg-gray-100 border-gray-200 text-gray-700"
                              }`}
                            >
                              {result.side_label ||
                                (result.side === "PATERNAL"
                                  ? "Paternal Side"
                                  : result.side === "MATERNAL"
                                  ? "Maternal Side"
                                  : result.side === "BOTH"
                                  ? "Both Paternal & Maternal Sides"
                                  : "Cannot be determined")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] mt-0.5">
                          {targetPerson.birth_year || "Birth year unknown"}
                          {!targetPerson.is_living && targetPerson.death_year
                            ? ` – ${targetPerson.death_year}`
                            : targetPerson.is_living
                            ? " – Present"
                            : ""}
                          {targetPerson.birth_place ? ` · ${targetPerson.birth_place}` : ""}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/${slug}/tree/person/${targetPerson.id}`}
                      className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-md bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58] shrink-0"
                    >
                      <span>{tr("Open Full Profile")}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-brand-ink" />
                    </Link>
                  </div>

                  {targetPerson.biography && (
                    <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                      {targetPerson.biography}
                    </p>
                  )}

                  {result.relationship_code === "UNLINKED" ? (
                    <div className="p-4 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] flex items-start space-x-2.5 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                      <AlertCircle className="w-4 h-4 text-brand-ink shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("No confirmed relationship found in the recorded family tree.")}
                        </p>
                        <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] mt-0.5">
                          {tr("This does not mean you are unrelated — parent or partner connections between")}{" "}
                          {focalPerson?.full_name} {tr("and")} {targetPerson.full_name} {tr("have not been recorded and approved yet.")}
                        </p>
                        {result.ambiguity_notes && result.ambiguity_notes.length > 0 && (
                          <ul className="mt-1.5 list-disc list-inside text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                            {result.ambiguity_notes.map((n, i) => (
                              <li key={i}>{n}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="p-4 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] space-y-1">
                        <div className="flex items-center space-x-1.5 text-[11px] uppercase tracking-widest text-brand-ink font-bold">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {personA === myVerifiedPersonId
                              ? tr("YOUR RELATIONSHIP")
                              : `${tr("RELATIONSHIP TO")} ${focalPerson?.full_name.toUpperCase()}`}
                          </span>
                        </div>
                        <p className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {access.languageMode === "AMHARIC_ONLY"
                            ? result.relationship_am || result.detailed_title || result.relationship_en
                            : personA === myVerifiedPersonId
                            ? `Your ${(result.detailed_title || result.relationship_en).toLowerCase()}`
                            : result.detailed_title || result.relationship_en}
                        </p>
                        {access.languageMode === "AMHARIC_ENGLISH" && result.relationship_am && (
                          <p className="font-serif text-sm text-brand-ink font-medium">
                            {result.relationship_am}
                          </p>
                        )}
                        {access.languageMode === "AMHARIC_ONLY" && (
                          <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                            {result.detailed_title || result.relationship_en}
                          </p>
                        )}
                        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] pt-0.5">
                          {result.summary || result.description}
                        </p>
                      </div>

                      {/* Visual Relationship Path */}
                      {result.path_nodes && result.path_nodes.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA] uppercase tracking-wider">
                            {tr("Visual Relationship Path")}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {result.path_nodes.map((node, idx) => (
                              <div key={`${node.id}-${idx}`} className="flex items-center space-x-2 text-xs">
                                <Link
                                  href={`/${slug}/tree/person/${node.id}`}
                                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] hover:border-[#C18B58] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                                >
                                  {node.full_name}
                                </Link>
                                {idx < result.path_nodes!.length - 1 && (
                                  <ArrowRight className="w-3.5 h-3.5 text-brand-ink" />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Connection Explanation Sentences */}
                      {result.explanation_sentences && result.explanation_sentences.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-[#EAE3D6] dark:border-[#242429]">
                          <span className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA] uppercase tracking-wider">
                            {tr("Connection Explanation")}
                          </span>
                          <ul className="space-y-1 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] list-disc list-inside">
                            {result.explanation_sentences.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Ambiguity / Multiple Paths / Missing Data Notes */}
                      {((result.ambiguity_notes && result.ambiguity_notes.length > 0) ||
                        (result.alternative_paths && result.alternative_paths.length > 0)) && (
                        <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-3 text-xs">
                          <div className="flex items-center space-x-1.5 text-amber-900 font-semibold">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>{tr("Multiple Paths or Missing Ancestry Notes")}</span>
                          </div>
                          {result.ambiguity_notes && result.ambiguity_notes.length > 0 && (
                            <ul className="space-y-1 text-amber-900 list-disc list-inside">
                              {result.ambiguity_notes.map((note, idx) => (
                                <li key={idx}>{note}</li>
                              ))}
                            </ul>
                          )}
                          {result.alternative_paths && result.alternative_paths.length > 0 && (
                            <div className="space-y-2 pt-1">
                              <span className="text-[12px] font-semibold uppercase tracking-wider text-amber-800">
                                {tr("Additional Recorded Relationship Paths")}
                              </span>
                              {result.alternative_paths.map((alt, aIdx) => (
                                <div key={aIdx} className="p-3 rounded-lg bg-white dark:bg-[#141417] border border-amber-200/80 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-serif font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                                      {access.languageMode === "AMHARIC_ONLY"
                                        ? alt.relationship_am || alt.detailed_title || alt.relationship_en
                                        : access.languageMode === "AMHARIC_ENGLISH" && alt.relationship_am
                                        ? `${alt.detailed_title || alt.relationship_en} (${alt.relationship_am})`
                                        : alt.detailed_title || alt.relationship_en}
                                    </span>
                                    {alt.side_label && (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] text-[#9C6635] dark:text-[#E4BD88] font-medium">
                                        {alt.side_label}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">{alt.summary}</p>
                                  {alt.path_nodes && alt.path_nodes.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      {alt.path_nodes.map((pn, pIdx) => (
                                        <span key={`${pn.id}-${pIdx}`} className="inline-flex items-center gap-1.5">
                                          <Link
                                            href={`/${slug}/tree/person/${pn.id}`}
                                            className="px-2 py-0.5 rounded bg-[#FAF5EE] dark:bg-[#241E17] border border-[#D5C9B8] dark:border-[#34343C] text-[12px] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                                          >
                                            {pn.full_name}
                                          </Link>
                                          {pIdx < alt.path_nodes!.length - 1 && (
                                            <ArrowRight className="w-3 h-3 text-brand-ink" />
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            )}
          </div>

          {/* Cultural Ethiopian Reference Table */}
          <div className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429] space-y-3">
            <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] uppercase tracking-wider">
              {tr("Traditional Ethiopian Kinship Terminology Reference")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-2.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429]">
                <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">አያት (Ayat)</span> &rarr; Grandparent (Maternal or Paternal)
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429]">
                <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">አክስት (Akist)</span> &rarr; Aunt (Father&apos;s or Mother&apos;s Sister)
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429]">
                <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">አጎት (Agot)</span> &rarr; Uncle (Father&apos;s or Mother&apos;s Brother)
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429]">
                <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">የአጎት/የአክስት ልጅ</span> &rarr; First Cousin
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SearchableRelativePicker({
  slug,
  relatives,
  selectedId,
  excludeId,
  myVerifiedPersonId,
  placeholder,
  onSelect,
}: {
  slug: string;
  relatives: PersonOption[];
  selectedId: string;
  excludeId?: string;
  myVerifiedPersonId?: string | null;
  placeholder: string;
  onSelect: (id: string, picked: PersonOption | null) => void;
}) {
  const { tr } = useLanguage();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<PersonOption[] | null>(null);
  const [searching, setSearching] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const selectedPerson = useMemo(
    () => relatives.find((r) => r.id === selectedId) || null,
    [relatives, selectedId]
  );

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Live backend ranked search for large trees (1,000+ records)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setRemoteResults(null);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      const res = await apiRequest(
        `/api/v1/families/by-slug/${slug}/persons/?search=${encodeURIComponent(q)}&limit=10`
      );
      if (!active) return;
      setSearching(false);
      if (res.success && Array.isArray(res.data)) {
        setRemoteResults(res.data);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slug, query]);

  const localFallback = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return relatives
      .filter((r) => r.id !== excludeId)
      .filter((r) =>
        [
          r.full_name,
          r.amharic_name,
          r.aliases,
          r.nickname,
          r.mother_name,
          r.spouse_summary,
          r.birth_place,
          r.disambiguation_label,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [relatives, query, excludeId]);

  const suggestions = useMemo(() => {
    const source = remoteResults ?? localFallback;
    return source.filter((r) => r.id !== excludeId).slice(0, 10);
  }, [remoteResults, localFallback, excludeId]);

  if (selectedPerson) {
    return (
      <div className="flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-md border border-[#C18B58]/60 bg-[#FAF5EE]/70">
        <div className="flex items-center gap-2.5 min-w-0">
          {selectedPerson.avatar_url ? (
            <img
              src={selectedPerson.avatar_url}
              alt={selectedPerson.full_name}
              className="w-7 h-7 rounded-full object-cover border border-[#EAE3D6] dark:border-[#242429] shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-[#8B5E3C] text-white flex items-center justify-center font-serif font-bold text-xs shrink-0">
              {selectedPerson.first_name.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                {selectedPerson.full_name}
              </span>
              {selectedPerson.id === myVerifiedPersonId && (
                <span className="text-[12px] px-1.5 py-0.5 rounded-full bg-brand text-white font-semibold shrink-0">
                  {tr("You")}
                </span>
              )}
            </div>
            {selectedPerson.disambiguation_label && (
              <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate">
                {selectedPerson.disambiguation_label}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onSelect("", null);
            setQuery("");
            setOpen(true);
          }}
          className="p-1 rounded hover:bg-white dark:hover:bg-[#1C1C22] text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] shrink-0"
          title={tr("Clear and search another relative")}
          aria-label={tr("Clear selection")}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#6B6B6B] dark:text-[#A1A1AA]" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-9 pr-8 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
        />
        {searching && (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-ink absolute right-2.5 top-2.5" />
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] rounded-xl shadow-lg max-h-64 overflow-y-auto">
          {query.trim().length === 0 ? (
            <div className="p-3 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("Type a relative's name, mother's name, spouse, or birthplace to search...")}
            </div>
          ) : suggestions.length === 0 && !searching ? (
            <div className="p-3 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("No matching relative found for")} &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
              {suggestions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onSelect(r.id, r);
                    setQuery("");
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] transition-colors flex items-center gap-2.5"
                >
                  {r.avatar_url ? (
                    <img
                      src={r.avatar_url}
                      alt={r.full_name}
                      className="w-7 h-7 rounded-full object-cover border border-[#EAE3D6] dark:border-[#242429] shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#8B5E3C] text-white flex items-center justify-center font-serif font-bold text-xs shrink-0">
                      {r.first_name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                        {r.full_name}
                        {r.amharic_name ? ` (${r.amharic_name})` : ""}
                      </span>
                      {r.has_duplicate_name && (
                        <span className="shrink-0 text-[12px] px-1.5 py-0.5 rounded bg-[#FAF5EE] dark:bg-[#241E17] text-[#9C6635] dark:text-[#E4BD88] border border-[#EAE3D6] dark:border-[#242429] font-semibold">
                          {tr("Same Name")}
                        </span>
                      )}
                    </div>
                    {r.disambiguation_label && (
                      <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate mt-0.5">
                        {r.disambiguation_label}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
