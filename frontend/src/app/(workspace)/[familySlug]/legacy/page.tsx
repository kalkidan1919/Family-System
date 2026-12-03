"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Crown,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  GitBranch,
  UserCheck,
  AlertTriangle,
  Loader2,
  Plus,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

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
    is_backup: boolean;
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
  branches: {
    id: string;
    name: string;
    description: string;
    created_at: string;
    can_edit: boolean;
    admins: {
      assignment_id: string;
      membership_id: string;
      user: PersonRef;
    }[];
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

export default function FamilyLegacyPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";
  const access = useWorkspaceAccess();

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

  // Branch form state
  const [branchName, setBranchName] = useState("");
  const [branchDesc, setBranchDesc] = useState("");
  const [assignBranchId, setAssignBranchId] = useState("");
  const [assignMemberId, setAssignMemberId] = useState("");
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editBranchDesc, setEditBranchDesc] = useState("");

  const loadLegacyOverview = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<LegacyOverviewData>(`/api/v1/families/by-slug/${slug}/legacy`);
    if (res.success && res.data) {
      setData(res.data);
      if (res.data.eligible_candidates?.length > 0 && !selectedCandidateId) {
        setSelectedCandidateId(res.data.eligible_candidates[0].membership_id);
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
      setFeedback({ type: "success", text: res.message || "Stewardship nomination sent." });
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Failed to nominate successor." });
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
      setFeedback({ type: "success", text: res.message || "Nomination updated." });
      if (action === "accept") {
        access.refreshAccess();
      }
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Unable to update nomination." });
    }
  };

  const handleActivateSuccession = async (
    nominationId: string,
    reason: string,
    verificationNote = ""
  ) => {
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/legacy/succession/activate`, {
      method: "POST",
      body: JSON.stringify({
        nomination_id: nominationId,
        reason,
        verification_note: verificationNote,
      }),
    });
    setBusy(false);
    if (res.success) {
      setContinuityNote("");
      setFeedback({ type: "success", text: res.message || "Succession updated." });
      access.refreshAccess();
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Succession request failed." });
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
      setFeedback({ type: "success", text: res.message || "Succession request updated." });
      access.refreshAccess();
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Verification action failed." });
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/branches`, {
      method: "POST",
      body: JSON.stringify({ name: branchName.trim(), description: branchDesc.trim() }),
    });
    setBusy(false);
    if (res.success) {
      setBranchName("");
      setBranchDesc("");
      setFeedback({ type: "success", text: res.message || "Family branch created." });
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Failed to create branch." });
    }
  };

  const handleAssignBranchAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignBranchId || !assignMemberId) return;
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/branches/${assignBranchId}/assign-admin`,
      {
        method: "POST",
        body: JSON.stringify({ membership_id: assignMemberId }),
      }
    );
    setBusy(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message || "Branch administrator assigned." });
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Failed to assign branch admin." });
    }
  };

  const handleSaveBranchUpdate = async (branchId: string) => {
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/branches/${branchId}`, {
      method: "PATCH",
      body: JSON.stringify({ description: editBranchDesc }),
    });
    setBusy(false);
    if (res.success) {
      setEditingBranchId(null);
      setFeedback({ type: "success", text: res.message || "Branch updated." });
      loadLegacyOverview();
    } else {
      setFeedback({ type: "error", text: res.error?.message || "Failed to update branch." });
    }
  };

  if (loading) {
    return (
      <div className="min-h-[45vh] flex flex-col items-center justify-center p-8 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#C18B58] mb-3" />
        <p className="text-xs text-[#5A5A5A]">Loading generational family legacy...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white rounded-xl border border-[#EAE3D6] p-8 text-center text-xs text-[#5A5A5A]">
        Unable to load Family Legacy information.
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
      <div className="pb-4 border-b border-[#EAE3D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#C18B58] font-bold">
            GENERATIONAL CONTINUITY
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">
            Family Legacy & Succession
          </h1>
          <p className="text-xs text-[#5A5A5A] font-light mt-1">
            Preserve {data.family_name} stewardship across generations without losing family records or subscriptions.
          </p>
        </div>
        <span className="text-xs px-3 py-1.5 rounded-full bg-[#F6F1E9] border border-[#EAE3D6] text-[#2B2B2B] font-medium w-fit">
          Your Role: <strong className="text-[#C18B58]">{data.caller.role_name}</strong>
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
        <div className="bg-[#FAF5EE] rounded-2xl border border-[#C18B58]/50 p-6 shadow-sm space-y-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-full bg-[#C18B58] text-white flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="space-y-1 flex-1">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#C18B58]">
                GENERATION {pendingForCaller.generation_number} STEWARDSHIP NOMINATION
              </span>
              <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
                You Have Been Nominated as Next Family Legacy Steward
              </h2>
              <p className="text-xs text-[#5A5A5A] leading-relaxed">
                <strong>{pendingForCaller.nominator.full_name}</strong> designated you ({pendingForCaller.kinship_relation}) to carry forward {data.family_name}. Accepting grants you full creator-level access (members, tree, stories, memories, billing, and next-generation nomination) alongside the current steward.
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
              className="px-5 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Accept Stewardship Nomination</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespondNomination(pendingForCaller.id, "decline")}
              className="px-4 py-2.5 rounded-md border border-[#D5C9B8] bg-white text-xs font-medium text-[#5A5A5A] hover:text-red-600 flex items-center space-x-1.5 disabled:opacity-60"
            >
              <XCircle className="w-4 h-4" />
              <span>Decline Nomination</span>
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
              Succession Continuity Verification Pending
            </h3>
          </div>
          {pendingSuccessionReqs.map((req) => (
            <div
              key={req.id}
              className="bg-white rounded-lg border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
            >
              <div className="space-y-1">
                <p className="font-semibold text-[#2B2B2B]">
                  {req.requested_by.full_name} requested Generation {req.generation_number} succession ({req.reason_display})
                </p>
                <p className="text-[#5A5A5A]">{req.verification_note}</p>
                <p className="text-[11px] text-[#7A7A7A]">
                  Requested {fmtDate(req.created_at)} · Requires confirmation from another family administrator or member.
                </p>
              </div>
              {req.can_caller_corroborate && (
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCorroborate(req.id, true)}
                    className="px-3.5 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold"
                  >
                    Verify & Activate Succession
                  </button>
                  {data.caller.is_current_steward && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCorroborate(req.id, false)}
                      className="px-3 py-2 rounded-md border border-[#D5C9B8] text-xs text-red-700 hover:bg-red-50"
                    >
                      Cancel Claim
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
        <div className="bg-white rounded-xl border border-[#EAE3D6] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#7A7A7A]">
            ORIGINAL FOUNDER
          </span>
          <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">
            {data.original_founder.full_name}
          </h3>
          <p className="text-xs text-[#7A7A7A]">{data.original_founder.email}</p>
          <span className="inline-block text-[10px] px-2 py-0.5 rounded bg-[#F6F1E9] border border-[#EAE3D6] text-[#2B2B2B] font-semibold">
            Permanently Recorded
          </span>
        </div>

        <div className="bg-white rounded-xl border border-[#C18B58]/40 p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#C18B58]">
            CURRENT FAMILY LEGACY STEWARD
          </span>
          <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">
            {data.current_steward.full_name}
          </h3>
          <p className="text-xs text-[#7A7A7A]">{data.current_steward.email}</p>
          <span className="inline-block text-[10px] px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
            Generation {data.current_steward.generation_number} · Active
          </span>
        </div>

        <div className="bg-white rounded-xl border border-[#EAE3D6] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#7A7A7A]">
            DESIGNATED NEXT-GEN SUCCESSOR
          </span>
          {latestSuccessor ? (
            <>
              <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">
                {latestSuccessor.nominee.full_name}
              </h3>
              <p className="text-xs text-[#7A7A7A]">
                Gen {latestSuccessor.generation_number} ({latestSuccessor.kinship_relation})
              </p>
              <span
                className={`inline-block text-[10px] px-2 py-0.5 rounded font-semibold ${
                  latestSuccessor.status === "ACCEPTED"
                    ? "bg-purple-50 text-purple-800 border border-purple-200"
                    : "bg-amber-50 text-amber-800 border border-amber-200"
                }`}
              >
                {latestSuccessor.status === "ACCEPTED" ? "Accepted · Active Co-Steward" : "Pending Acceptance"}
              </span>
            </>
          ) : (
            <>
              <h3 className="font-serif text-lg font-bold text-[#7A7A7A]">Not Yet Designated</h3>
              <p className="text-xs text-[#7A7A7A] font-light">
                Nominate an eligible relative to prepare the next generation.
              </p>
            </>
          )}
        </div>
      </div>

      {/* 2. Nominate Next-Gen Steward & Succession Continuity Controls */}
      {data.caller.is_steward_equivalent && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Nominate Form */}
          <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9]">
              <Crown className="w-4 h-4 text-[#C18B58]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B]">
                Nominate Next Family Legacy Steward
              </h2>
            </div>

            {data.eligible_candidates.length === 0 ? (
              <p className="text-xs text-[#5A5A5A] leading-relaxed">
                All registered non-steward members are either already stewards or no other active members have joined yet. Invite a child or relative from the Members directory first.
              </p>
            ) : (
              <form onSubmit={handleNominate} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                    Select Registered Family Member
                  </label>
                  <select
                    value={selectedCandidateId}
                    onChange={(e) => setSelectedCandidateId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    {data.eligible_candidates.map((c) => (
                      <option key={c.membership_id} value={c.membership_id}>
                        {c.full_name} ({c.email}) — {c.role_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                    Kinship / Generational Role
                  </label>
                  <select
                    value={kinshipRelation}
                    onChange={(e) => setKinshipRelation(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="Child">Child (Next Generation)</option>
                    <option value="Grandchild">Grandchild</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Spouse">Spouse</option>
                    <option value="Extended Relative">Extended Relative</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                    Blessing or Stewardship Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={nominationMessage}
                    onChange={(e) => setNominationMessage(e.target.value)}
                    placeholder="Carry forward our family stories, lineage, and care for our relatives..."
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-60"
                >
                  {busy ? "Sending Nomination..." : "Send Stewardship Nomination"}
                </button>
              </form>
            )}

            {pendingNominations.length > 0 && (
              <div className="pt-3 border-t border-[#F6F1E9] space-y-2">
                <p className="text-[11px] font-semibold text-[#7A7A7A] uppercase tracking-wider">
                  Awaiting Nominee Acceptance
                </p>
                {pendingNominations.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#F6F1E9]/60 border border-[#EAE3D6]"
                  >
                    <div>
                      <span className="font-semibold text-[#2B2B2B]">{n.nominee.full_name}</span>
                      <span className="text-[#7A7A7A] ml-2">Gen {n.generation_number}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondNomination(n.id, "revoke")}
                      className="text-[11px] text-red-600 hover:underline"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Succession Continuity Panel */}
          <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9]">
              <ShieldCheck className="w-4 h-4 text-[#C18B58]" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B]">
                Succession & Continuity Controls
              </h2>
            </div>

            {activeAcceptedNominations.length === 0 ? (
              <p className="text-xs text-[#5A5A5A] leading-relaxed">
                Once a nominated successor accepts their nomination, voluntary stewardship transfer or verified continuity succession controls become active here. Both stewards continue sharing full workspace and billing permissions until transfer.
              </p>
            ) : (
              <div className="space-y-4">
                {activeAcceptedNominations.map((nom) => (
                  <div
                    key={nom.id}
                    className="p-4 rounded-xl bg-[#F6F1E9]/60 border border-[#EAE3D6] space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#2B2B2B]">
                          {nom.nominee.full_name} (Gen {nom.generation_number})
                        </p>
                        <p className="text-[11px] text-[#7A7A7A]">
                          Accepted {fmtDate(nom.accepted_at)}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        ACCEPTED
                      </span>
                    </div>

                    {data.caller.is_current_steward && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleActivateSuccession(nom.id, "VOLUNTARY")}
                        className="w-full py-2 px-3 rounded-md bg-[#2B2B2B] hover:bg-black text-white text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        Transfer Active Primary Stewardship to {nom.nominee.full_name}
                      </button>
                    )}

                    {nom.is_caller_nominee && !data.caller.is_current_steward && (
                      <div className="space-y-2 pt-2 border-t border-[#EAE3D6]">
                        <p className="text-[11px] font-semibold text-[#2B2B2B]">
                          Request Continuity Succession (Steward Unavailable)
                        </p>
                        <select
                          value={continuityReason}
                          onChange={(e) => setContinuityReason(e.target.value)}
                          className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          <option value="UNAVAILABLE">Current Steward Unavailable</option>
                          <option value="INCAPACITATED">Current Steward Incapacitated</option>
                          <option value="DECEASED">Passing of Current Steward</option>
                        </select>
                        <textarea
                          rows={2}
                          value={continuityNote}
                          onChange={(e) => setContinuityNote(e.target.value)}
                          placeholder="Provide verification context for family confirmation and audit log..."
                          className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs resize-none"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleActivateSuccession(nom.id, continuityReason, continuityNote)
                          }
                          className="w-full py-2 px-3 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold"
                        >
                          Submit Continuity Verification Request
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

      {/* 3. Generational Stewardship History */}
      <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 space-y-4">
        <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9]">
          <Clock className="w-4 h-4 text-[#C18B58]" />
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B]">
            Generational Stewardship History
          </h2>
        </div>

        <div className="divide-y divide-[#F6F1E9]">
          {data.stewardship_history.map((rec) => (
            <div
              key={rec.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 rounded-full bg-[#F6F1E9] border border-[#EAE3D6] text-[#C18B58] font-serif font-bold flex items-center justify-center shrink-0">
                  G{rec.generation_number}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2 flex-wrap">
                    <span className="font-bold text-[#2B2B2B]">{rec.steward.full_name}</span>
                    {rec.is_original_founder && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#F6F1E9] border border-[#EAE3D6] text-[#2B2B2B] font-semibold">
                        Original Founder
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#5A5A5A]">{rec.role_title}</p>
                  <p className="text-[10px] text-[#7A7A7A]">
                    Nominated: {fmtDate(rec.nominated_at)} · Accepted: {fmtDate(rec.accepted_at)} · Activated: {fmtDate(rec.activated_at)}
                    {rec.ended_at ? ` · Handed over: ${fmtDate(rec.ended_at)}` : ""}
                  </p>
                </div>
              </div>

              <span
                className={`text-[10px] px-2.5 py-1 rounded-full font-semibold w-fit ${
                  rec.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : rec.status === "ACCEPTED_SUCCESSOR"
                    ? "bg-purple-50 text-purple-800 border border-purple-200"
                    : "bg-gray-100 text-gray-700 border border-gray-200"
                }`}
              >
                {rec.status === "ACTIVE"
                  ? "Current Steward"
                  : rec.status === "ACCEPTED_SUCCESSOR"
                  ? "Accepted Successor"
                  : "Previous Generation"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Family Branches & Branch Administrators */}
      <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 space-y-5">
        <div className="flex items-center space-x-2 pb-3 border-b border-[#F6F1E9]">
          <GitBranch className="w-4 h-4 text-[#C18B58]" />
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B]">
            Family Branches & Branch Administrators
          </h2>
        </div>

        {data.caller.is_steward_equivalent && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F6F1E9]/50 border border-[#EAE3D6]">
            <form onSubmit={handleCreateBranch} className="space-y-2.5">
              <p className="text-xs font-semibold text-[#2B2B2B]">Create Family Branch</p>
              <input
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="e.g. Second Generation — Addis Branch"
                className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] text-xs bg-white"
              />
              <input
                type="text"
                value={branchDesc}
                onChange={(e) => setBranchDesc(e.target.value)}
                placeholder="Branch focus or lineage description"
                className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] text-xs bg-white"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold inline-flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Branch</span>
              </button>
            </form>

            {data.branches.length > 0 && data.eligible_candidates.length > 0 && (
              <form onSubmit={handleAssignBranchAdmin} className="space-y-2.5">
                <p className="text-xs font-semibold text-[#2B2B2B]">
                  Delegate Branch Administrator
                </p>
                <select
                  value={assignBranchId}
                  onChange={(e) => setAssignBranchId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] text-xs bg-white"
                >
                  <option value="">Select branch...</option>
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={assignMemberId}
                  onChange={(e) => setAssignMemberId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] text-xs bg-white"
                >
                  <option value="">Select relative...</option>
                  {data.eligible_candidates.map((c) => (
                    <option key={c.membership_id} value={c.membership_id}>
                      {c.full_name} ({c.email})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy || !assignBranchId || !assignMemberId}
                  className="px-4 py-1.5 rounded border border-[#D5C9B8] bg-white hover:bg-[#F6F1E9] text-xs font-semibold text-[#2B2B2B] inline-flex items-center space-x-1 disabled:opacity-50"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#C18B58]" />
                  <span>Assign Branch Admin</span>
                </button>
              </form>
            )}
          </div>
        )}

        {data.branches.length === 0 ? (
          <p className="text-xs text-[#7A7A7A]">
            No family branches created yet. Stewards can create branches to delegate lineage curation across extended branches.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.branches.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-xl border border-[#EAE3D6] bg-white space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-serif font-bold text-sm text-[#2B2B2B]">{b.name}</h4>
                    <p className="text-[11px] text-[#5A5A5A] mt-0.5">
                      {b.description || "Family lineage branch"}
                    </p>
                  </div>
                  {b.can_edit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBranchId(b.id);
                        setEditBranchDesc(b.description);
                      }}
                      className="text-[11px] text-[#C18B58] font-semibold hover:underline shrink-0"
                    >
                      Edit Branch
                    </button>
                  )}
                </div>

                {editingBranchId === b.id && (
                  <div className="pt-2 space-y-2">
                    <input
                      type="text"
                      value={editBranchDesc}
                      onChange={(e) => setEditBranchDesc(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] text-xs"
                    />
                    <div className="flex space-x-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveBranchUpdate(b.id)}
                        className="px-3 py-1 rounded bg-[#C18B58] text-white text-[11px] font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBranchId(null)}
                        className="px-3 py-1 rounded border border-[#D5C9B8] text-[11px] text-[#5A5A5A]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-[#F6F1E9] text-[11px] text-[#7A7A7A]">
                  Branch Admins:{" "}
                  {b.admins.length > 0
                    ? b.admins.map((a) => a.user.full_name).join(", ")
                    : "Steward Managed"}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
