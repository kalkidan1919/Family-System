"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Crown,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

interface PersonRef {
  id: string;
  full_name: string;
  email: string;
}

interface LegacyOverviewData {
  family_id: string;
  family_name: string;
  family_slug: string;
  original_founder: PersonRef;
  current_steward: PersonRef & {
    generation_number: number;
    role_title: string;
    activated_at: string | null;
  };
  caller: {
    user_id: string;
    role_code: string;
    role_name: string;
    is_steward_equivalent: boolean;
    is_current_steward: boolean;
    is_original_founder: boolean;
  };
  nominations: {
    id: string;
    generation_number: number;
    kinship_relation: string;
    message: string;
    status: string;
    status_label?: string;
    is_backup: boolean;
    awaiting_invitation_acceptance?: boolean;
    nominator: PersonRef;
    nominee: PersonRef;
    is_caller_nominee: boolean;
    is_caller_nominator: boolean;
    created_at: string;
    accepted_at: string | null;
  }[];
  stewardship_history: {
    id: string;
    generation_number: number;
    role_title: string;
    status: string;
    is_original_founder: boolean;
    steward: PersonRef;
    nominated_by: PersonRef | null;
    nominated_at: string | null;
    accepted_at: string | null;
    activated_at: string | null;
    ended_at: string | null;
    notes: string;
  }[];
  succession_requests: {
    id: string;
    nomination_id: string;
    generation_number: number;
    reason: string;
    reason_display: string;
    verification_note: string;
    supporting_evidence?: string;
    evidence_reference?: string;
    request_platform_review?: boolean;
    status: string;
    requested_by: PersonRef;
    nominee: PersonRef;
    corroborated_by: PersonRef | null;
    can_caller_corroborate: boolean;
    created_at: string;
    activated_at: string | null;
  }[];
  eligible_candidates: {
    membership_id: string;
    user_id: string;
    full_name: string;
    email: string;
    role_code: string;
    role_name: string;
    nickname: string;
  }[];
}

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getNominationBadge(status: string, statusLabel?: string) {
  const label = statusLabel || (status === "SUCCEEDED" ? "Activated" : status);
  switch (status) {
    case "ACCEPTED":
      return { label: "Accepted", cls: "bg-purple-50 text-purple-800 border border-purple-200" };
    case "SUCCEEDED":
      return { label: "Activated", cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" };
    case "DECLINED":
      return { label: "Declined", cls: "bg-red-50 text-red-700 border border-red-200" };
    case "REVOKED":
      return { label: "Revoked", cls: "bg-gray-100 text-gray-700 border border-gray-200" };
    default:
      return { label: label || "Pending", cls: "bg-amber-50 text-amber-800 border border-amber-200" };
  }
}

export default function FamilyLegacyPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();
  const confirm = useConfirm();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<LegacyOverviewData | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Nomination form state
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [kinshipRelation, setKinshipRelation] = useState("Child");
  const [nominationMessage, setNominationMessage] = useState("");

  // Continuity claim state
  const [continuityReason, setContinuityReason] = useState("UNAVAILABLE");
  const [continuityNote, setContinuityNote] = useState("");
  const [supportingEvidence, setSupportingEvidence] = useState("");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [requestPlatformReview, setRequestPlatformReview] = useState(false);

  const loadLegacyOverview = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<LegacyOverviewData>(`/api/v1/families/by-slug/${slug}/legacy`);
    if (res.success && res.data) {
      setData(res.data);
      const candidates = res.data.eligible_candidates || [];
      if (candidates.length > 0) {
        const stillValid = candidates.some((c: any) => c.membership_id === selectedCandidateId);
        if (!selectedCandidateId || !stillValid) {
          setSelectedCandidateId(candidates[0].membership_id);
        }
      } else {
        setSelectedCandidateId("");
      }
    }
    setLoading(false);
  }, [slug, selectedCandidateId]);

  useEffect(() => {
    loadLegacyOverview();
  }, [slug]);

  const handleNominate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCandidateId) return;
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/legacy/nominate`, {
      method: "POST",
      body: JSON.stringify({
        nominee_membership_id: selectedCandidateId,
        kinship_relation: kinshipRelation,
        message: nominationMessage,
      }),
    });
    setBusy(false);
    if (res.success) {
      setNominationMessage("");
      setFeedback({ type: "success", text: tr(res.message || "Stewardship nomination sent.") });
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Failed to nominate successor.") });
    }
  };

  const handleRespondNomination = async (
    nominationId: string,
    action: "accept" | "decline" | "revoke"
  ) => {
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/legacy/nominations/${nominationId}/respond`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      }
    );
    setBusy(false);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || "Nomination updated.") });
      if (action === "accept") {
        access.refreshAccess();
      }
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Unable to update nomination.") });
    }
  };

  const handleActivateSuccession = async (
    nominationId: string,
    reason: string,
    verificationNote = "",
    evidenceText = "",
    evidenceRef = "",
    platformReview?: boolean
  ) => {
    setFeedback(null);
    setBusy(true);
    const isSensitive = reason === "INCAPACITATED" || reason === "DECEASED";
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/legacy/succession/activate`, {
      method: "POST",
      body: JSON.stringify({
        nomination_id: nominationId,
        reason,
        verification_note: verificationNote,
        supporting_evidence: evidenceText,
        evidence_reference: evidenceRef,
        request_platform_review:
          typeof platformReview === "boolean" ? platformReview : isSensitive,
      }),
    });
    setBusy(false);
    if (res.success) {
      setContinuityNote("");
      setSupportingEvidence("");
      setEvidenceReference("");
      setRequestPlatformReview(false);
      setFeedback({ type: "success", text: tr(res.message || "Succession updated.") });
      access.refreshAccess();
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Succession request failed.") });
    }
  };

  const handleCorroborate = async (requestId: string, approve: boolean) => {
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/legacy/succession/${requestId}/corroborate`,
      {
        method: "POST",
        body: JSON.stringify({ approve }),
      }
    );
    setBusy(false);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || "Succession request updated.") });
      access.refreshAccess();
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Verification action failed.") });
    }
  };

  if (loading) {
    return (
      <div className="min-h-[45vh] flex flex-col items-center justify-center p-8 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-brand-ink mb-3" />
        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Loading generational family legacy...")}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-8 text-center text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
        {tr("Unable to load Family Legacy information.")}
      </div>
    );
  }

  const pendingForCaller = data.nominations.find(
    (n) => n.status === "PENDING" && n.is_caller_nominee
  );
  const activeAcceptedNominations = data.nominations.filter((n) => n.status === "ACCEPTED");
  const pendingNominations = data.nominations.filter((n) => n.status === "PENDING");
  const latestSuccessor = activeAcceptedNominations[0] || pendingNominations[0] || null;
  const pendingSuccessionReqs = data.succession_requests.filter(
    (sr) => sr.status === "PENDING_VERIFICATION"
  );

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-16">
      {/* Header */}
      <div className="pb-4 border-b border-[#EAE3D6] dark:border-[#242429] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-brand-ink font-bold">
            {tr("GENERATIONAL CONTINUITY")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">
            {tr("Family Legacy & Succession")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
            {tr("Preserve family stewardship across generations without losing family records or subscriptions.")}
          </p>
        </div>
        <span className="text-xs px-3 py-1.5 rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] font-medium w-fit">
          {tr("Your Role:")} <strong className="text-brand-ink">{tr(data.caller.role_name)}</strong>
        </span>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center space-x-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Pending Nomination Banner for Nominee */}
      {pendingForCaller && (
        <div className="bg-[#FAF5EE] dark:bg-[#241E17] rounded-2xl border border-[#C18B58]/50 p-6 shadow-sm space-y-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="space-y-1 flex-1">
              <span className="text-[11px] uppercase tracking-wider font-bold text-brand-ink">
                {tr("GENERATION")} {pendingForCaller.generation_number} {tr("STEWARDSHIP NOMINATION")}
              </span>
              <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("You Have Been Nominated as Next Family Steward")}
              </h2>
              <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                <strong>{pendingForCaller.nominator.full_name}</strong> {tr("designated you")} ({pendingForCaller.kinship_relation}) {tr("to carry forward")} {data.family_name}. {tr("Accepting grants you full creator-level access (members, tree, stories, memories, billing, and next-generation nomination) alongside the current steward.")}
              </p>
              {pendingForCaller.message && (
                <p className="text-xs font-serif italic text-[#343434] pt-1">
                  “{pendingForCaller.message}”
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespondNomination(pendingForCaller.id, "accept")}
              className="px-5 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{tr("Accept Stewardship Nomination")}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespondNomination(pendingForCaller.id, "decline")}
              className="px-4 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-red-600 flex items-center space-x-1.5 disabled:opacity-60"
            >
              <XCircle className="w-4 h-4" />
              <span>{tr("Decline Nomination")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Pending Continuity Verification Banner */}
      {pendingSuccessionReqs.length > 0 && (
        <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-5 space-y-3">
          <div className="flex items-center space-x-2 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="font-serif text-sm font-bold">
              {tr("Succession Continuity Verification Pending")}
            </h3>
          </div>
          {pendingSuccessionReqs.map((req) => (
            <div
              key={req.id}
              className="bg-white dark:bg-[#141417] rounded-lg border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
            >
              <div className="space-y-1">
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {req.requested_by.full_name} requested Generation {req.generation_number} succession ({req.reason_display})
                </p>
                <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">{req.verification_note}</p>
                {(req.supporting_evidence || req.evidence_reference) && (
                  <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                    {tr("Supporting Evidence:")} {req.supporting_evidence || "Provided"}
                    {req.evidence_reference ? ` · Ref: ${req.evidence_reference}` : ""}
                  </p>
                )}
                <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {tr("Requested")} {fmtDate(req.created_at)} ·{" "}
                  {req.request_platform_review
                    ? "Queued for Platform Administrator review (or optional steward/member verification)."
                    : "Awaiting verification review."}
                </p>
              </div>
              {req.can_caller_corroborate && (
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCorroborate(req.id, true)}
                    className="px-3.5 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold"
                  >
                    {tr("Verify & Activate Succession")}
                  </button>
                  {data.caller.is_current_steward && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCorroborate(req.id, false)}
                      className="px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-red-700 hover:bg-red-50"
                    >
                      {tr("Cancel Claim")}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 1. Three Key Stewardship Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">
            {tr("ORIGINAL FOUNDER")}
          </span>
          <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {data.original_founder.full_name}
          </h3>
          <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">{data.original_founder.email}</p>
          <span className="inline-block text-[11px] px-2 py-0.5 rounded bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] font-semibold">
            {tr("Permanently Recorded")}
          </span>
        </div>

        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#C18B58]/40 p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-brand-ink">
            {tr("CURRENT FAMILY LEGACY STEWARD")}
          </span>
          <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {data.current_steward.full_name}
          </h3>
          <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">{data.current_steward.email}</p>
          <span className="inline-block text-[11px] px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
            {tr("Generation")} {data.current_steward.generation_number} · Active
          </span>
        </div>

        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">
            {tr("DESIGNATED NEXT-GEN SUCCESSOR")}
          </span>
          {latestSuccessor ? (
            <>
              <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {latestSuccessor.nominee.full_name}
              </h3>
              <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
                {tr("Gen")} {latestSuccessor.generation_number} ({latestSuccessor.kinship_relation})
              </p>
              <span
                className={`inline-block text-[11px] px-2 py-0.5 rounded font-semibold ${
                  getNominationBadge(latestSuccessor.status, latestSuccessor.status_label).cls
                }`}
              >
                {latestSuccessor.awaiting_invitation_acceptance
                  ? "Pending Invitation & Acceptance"
                  : latestSuccessor.status === "ACCEPTED"
                  ? "Accepted · Active Co-Steward"
                  : getNominationBadge(latestSuccessor.status, latestSuccessor.status_label).label}
              </span>
            </>
          ) : (
            <>
              <h3 className="font-serif text-lg font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("Not Yet Designated")}</h3>
              <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] font-light">
                {tr("Nominate an eligible relative to prepare the next generation.")}
              </p>
            </>
          )}
        </div>
      </div>

      {/* 2. Option A: Nominate Next Family Steward & Succession Continuity Controls */}
      {data.caller.is_steward_equivalent && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Nominate Form */}
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
              <Crown className="w-4 h-4 text-brand-ink" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Nominate Next Family Steward")}
              </h2>
            </div>

            {data.eligible_candidates.length === 0 ? (
              <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                {tr('All registered non-steward members are either already stewards or no other active members have joined yet. You can also invite a new relative from Members → Invite Member and check "Nominate this person as the future Family Steward".')}
              </p>
            ) : (
              <form onSubmit={handleNominate} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Select Registered Family Member")}
                  </label>
                  <select
                    value={selectedCandidateId}
                    onChange={(e) => setSelectedCandidateId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    {data.eligible_candidates.map((c) => (
                      <option key={c.membership_id} value={c.membership_id}>
                        {c.full_name} ({c.email}) — {c.role_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Kinship / Generational Role")}
                  </label>
                  <select
                    value={kinshipRelation}
                    onChange={(e) => setKinshipRelation(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="Child">{tr("Child (Next Generation)")}</option>
                    <option value="Grandchild">{tr("Grandchild")}</option>
                    <option value="Sibling">{tr("Sibling")}</option>
                    <option value="Spouse">{tr("Spouse")}</option>
                    <option value="Extended Relative">{tr("Extended Relative")}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Blessing or Stewardship Note (Optional)")}
                  </label>
                  <textarea
                    rows={2}
                    value={nominationMessage}
                    onChange={(e) => setNominationMessage(e.target.value)}
                    placeholder={tr("Carry forward our family stories, lineage, and care for our relatives...")}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-60"
                >
                  {busy ? tr("Sending Nomination...") : tr("Send Stewardship Nomination")}
                </button>
              </form>
            )}

            {pendingNominations.length > 0 && (
              <div className="pt-3 border-t border-[#F6F1E9] dark:border-[#242429] space-y-2">
                <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA] uppercase tracking-wider">
                  {tr("Pending Nomination (Revoke to Change Nominee)")}
                </p>
                {pendingNominations.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#F6F1E9]/60 border border-[#EAE3D6] dark:border-[#242429]"
                  >
                    <div>
                      <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{n.nominee.full_name}</span>
                      <span className="text-[#6B6B6B] dark:text-[#A1A1AA] ml-2">
                        {tr("Gen")} {n.generation_number} · {n.awaiting_invitation_acceptance ? "Awaiting invitation acceptance" : "Pending response"}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondNomination(n.id, "revoke")}
                      className="text-[12px] text-red-600 hover:underline font-medium"
                    >
                      {tr("Revoke")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Succession Continuity Panel */}
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
              <ShieldCheck className="w-4 h-4 text-brand-ink" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Succession & Continuity Controls")}
              </h2>
            </div>

            {activeAcceptedNominations.length === 0 ? (
              <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                Once a nominated successor accepts their nomination, voluntary stewardship transfer or verified continuity succession controls become active here. Both stewards continue sharing full workspace and billing permissions until transfer.
              </p>
            ) : (
              <div className="space-y-4">
                {activeAcceptedNominations.map((nom) => (
                  <div
                    key={nom.id}
                    className="p-4 rounded-xl bg-[#F6F1E9]/60 border border-[#EAE3D6] dark:border-[#242429] space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {nom.nominee.full_name} (Gen {nom.generation_number})
                        </p>
                        <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          {tr("Accepted")} {fmtDate(nom.accepted_at)}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                        {tr("ACCEPTED")}
                      </span>
                    </div>

                    {data.caller.is_current_steward && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            (await confirm({ message: `${tr("Transfer primary Family Legacy Stewardship to")} ${nom.nominee.full_name}?`, title: tr("Hand over stewardship?"), confirmLabel: tr("Transfer"), danger: true }))
                          ) {
                            handleActivateSuccession(nom.id, "VOLUNTARY");
                          }
                        }}
                        className="w-full py-2 px-3 rounded-md bg-[#2B2B2B] hover:bg-black text-white text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        {tr("Transfer Active Primary Stewardship to")} {nom.nominee.full_name}
                      </button>
                    )}

                    {nom.is_caller_nominee && !data.caller.is_current_steward && (
                      <div className="space-y-2 pt-2 border-t border-[#EAE3D6] dark:border-[#242429]">
                        <p className="text-[12px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Request Continuity Succession (Steward Unavailable)")}
                        </p>
                        <select
                          value={continuityReason}
                          onChange={(e) => {
                            const val = e.target.value;
                            setContinuityReason(val);
                            setRequestPlatformReview(val === "INCAPACITATED" || val === "DECEASED");
                          }}
                          className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                        >
                          <option value="UNAVAILABLE">{tr("Current Steward Unavailable")}</option>
                          <option value="INCAPACITATED">{tr("Current Steward Incapacitated")}</option>
                          <option value="DECEASED">{tr("Passing of Current Steward")}</option>
                        </select>
                        <textarea
                          rows={2}
                          value={continuityNote}
                          onChange={(e) => setContinuityNote(e.target.value)}
                          placeholder={tr("Provide verification context for family record and audit log...")}
                          className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs resize-none"
                        />
                        {(continuityReason === "INCAPACITATED" || continuityReason === "DECEASED") && (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={supportingEvidence}
                              onChange={(e) => setSupportingEvidence(e.target.value)}
                              placeholder={tr("Required supporting evidence (e.g., medical incapacity note, official document/certificate details, or contact reference)...")}
                              className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs resize-none"
                            />
                            <input
                              type="text"
                              value={evidenceReference}
                              onChange={(e) => setEvidenceReference(e.target.value)}
                              placeholder={tr("Optional document ID or verification link")}
                              className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                            />
                          </div>
                        )}
                        <label className="flex items-center space-x-2 text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={requestPlatformReview}
                            onChange={(e) => setRequestPlatformReview(e.target.checked)}
                            className="rounded border-[#D5C9B8] dark:border-[#34343C] text-brand-ink focus:ring-[#C18B58]"
                          />
                          <span>{tr("Request Platform Administrator review")}</span>
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleActivateSuccession(
                              nom.id,
                              continuityReason,
                              continuityNote,
                              supportingEvidence,
                              evidenceReference,
                              requestPlatformReview
                            )
                          }
                          className="w-full py-2 px-3 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold"
                        >
                          {tr("Submit Continuity Request")}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Nomination Status Log */}
      {data.nominations.length > 0 && (
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
            {tr("Successor Nominations & Statuses")}
          </h2>
          <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
            {data.nominations.map((nom) => {
              const badge = getNominationBadge(nom.status, nom.status_label);
              return (
                <div
                  key={nom.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {nom.nominee.full_name}{" "}
                      <span className="font-normal text-[#6B6B6B] dark:text-[#A1A1AA]">({nom.nominee.email})</span>
                    </p>
                    <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                      {tr("Generation")} {nom.generation_number} · Nominated by {nom.nominator.full_name} on {fmtDate(nom.created_at)}
                      {nom.awaiting_invitation_acceptance ? " · Waiting for invitation acceptance" : ""}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {data.caller.is_steward_equivalent && nom.status === "PENDING" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRespondNomination(nom.id, "revoke")}
                        className="text-[12px] text-red-600 hover:underline font-medium"
                      >
                        {tr("Revoke")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Generational Stewardship History */}
      <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 space-y-4">
        <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
          <Clock className="w-4 h-4 text-brand-ink" />
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Generational Stewardship History")}
          </h2>
        </div>

        <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
          {data.stewardship_history.map((rec) => (
            <div
              key={rec.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-brand-ink font-serif font-bold flex items-center justify-center shrink-0">
                  G{rec.generation_number}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2 flex-wrap">
                    <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{rec.steward.full_name}</span>
                    {rec.is_original_founder && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] font-semibold">
                        {tr("Original Founder")}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">{rec.role_title}</p>
                  <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {tr("Nominated:")} {fmtDate(rec.nominated_at)} · Accepted: {fmtDate(rec.accepted_at)} · Activated: {fmtDate(rec.activated_at)}
                    {rec.ended_at ? ` · Handed over: ${fmtDate(rec.ended_at)}` : ""}
                  </p>
                </div>
              </div>

              <span
                className={`text-[11px] px-2.5 py-1 rounded-full font-semibold w-fit ${
                  rec.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : rec.status === "ACCEPTED_SUCCESSOR"
                    ? "bg-purple-50 text-purple-800 border border-purple-200"
                    : "bg-gray-100 text-gray-700 border border-gray-200"
                }`}
              >
                {rec.status === "ACTIVE"
                  ? "Activated Steward"
                  : rec.status === "ACCEPTED_SUCCESSOR"
                  ? "Accepted Successor"
                  : "Previous Generation"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
