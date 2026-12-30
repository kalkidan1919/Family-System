"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  X,
  GitFork,
  Loader2,
  UserCheck,
  Link2,
  Pencil,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

interface ProposalMismatch {
  field: string;
  label: string;
  tree_value: string;
  invited_value: string;
}

interface TreeProposal {
  id: string;
  type: string;
  personName: string;
  proposedById: string;
  proposedBy: string;
  relationshipSummary: string;
  details: string;
  relationships: any[];
  reviewNotes: string;
  timestamp: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  rawPayload: any;
  mismatches: ProposalMismatch[];
  rewrittenByInvitee: boolean;
}

interface PersonLinkItem {
  id: string;
  person_id: string;
  person_name: string;
  user_id: string;
  user_name: string;
  user_email: string;
  is_verified: boolean;
  created_at: string;
}

export default function TreeProposalsPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();

  const [activeTab, setActiveTab] = useState<"pending" | "history" | "cross_space">("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [proposals, setProposals] = useState<TreeProposal[]>([]);
  const [pendingLinks, setPendingLinks] = useState<PersonLinkItem[]>([]);
  const [relationshipClaims, setRelationshipClaims] = useState<any[]>([]);
  const [reviewNoteById, setReviewNoteById] = useState<Record<string, string>>({});
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [rewriteDraft, setRewriteDraft] = useState<{
    first_name: string;
    father_name: string;
    grandfather_name: string;
    amharic_name: string;
    gender: string;
    birth_year: string;
    birth_place: string;
  }>({
    first_name: "",
    father_name: "",
    grandfather_name: "",
    amharic_name: "",
    gender: "UNKNOWN",
    birth_year: "",
    birth_place: "",
  });

  // Cross-Space Identity Linking state (Phase 2)
  const [crossSpaceLinks, setCrossSpaceLinks] = useState<any[]>([]);
  const [myFamilies, setMyFamilies] = useState<any[]>([]);
  const [spaceASlug, setSpaceASlug] = useState<string>(slug);
  const [spaceBSlug, setSpaceBSlug] = useState<string>("");
  const [spaceAPersons, setSpaceAPersons] = useState<any[]>([]);
  const [spaceBPersons, setSpaceBPersons] = useState<any[]>([]);
  const [personAId, setPersonAId] = useState<string>("");
  const [personBId, setPersonBId] = useState<string>("");
  const [csNote, setCsNote] = useState<string>("");
  const [csSubmitting, setCsSubmitting] = useState<boolean>(false);

  const canApprove =
    access.isSteward ||
    access.isOwner ||
    access.roleCode === "FAMILY_ADMIN" ||
    access.permissions.includes("tree.approve");
  const canVerifyLinks =
    access.isSteward || access.isOwner || access.roleCode === "FAMILY_ADMIN";

  const formatProposalDetails = (p: any): { personName: string; summary: string; details: string; relationships: any[] } => {
    const payload = p.payload || {};
    if (p.change_type === "ADD_PERSON") {
      const personObj = payload.person || payload;
      const fullName = [personObj.first_name, personObj.father_name, personObj.grandfather_name]
        .filter(Boolean)
        .join(" ");
      const rels = Array.isArray(payload.relationships) ? payload.relationships : [];
      const relSummary =
        rels.length > 0
          ? rels
              .map(
                (r: any) =>
                  `${r.relation_kind.replace(/_/g, " ").toLowerCase()} ${r.relative_name || r.relative_id} (${(r.relationship_type || "BIOLOGICAL").toLowerCase()})`
              )
              .join(", ")
          : "Standalone relative (no initial link specified)";
      const parts = [
        personObj.gender ? `Gender: ${personObj.gender}` : null,
        personObj.is_living === false ? "Deceased" : "Living",
        personObj.birth_year ? `Born ${personObj.birth_year}` : null,
        personObj.death_year ? `Died ${personObj.death_year}` : null,
        personObj.birth_place ? `From ${personObj.birth_place}` : null,
        personObj.biography ? `Bio: ${personObj.biography}` : null,
      ].filter(Boolean);
      return {
        personName: p.target_person_name || fullName || "Proposed Relative",
        summary: `New Relative · ${relSummary}`,
        details: parts.join(" · "),
        relationships: rels,
      };
    }

    if (p.change_type === "ADD_RELATIONSHIP") {
      const kind = payload.kind;
      if (kind === "BUNDLED") {
        const rels = Array.isArray(payload.relationships) ? payload.relationships : [];
        const relDesc = rels
          .map((r: any) => `${r.relation_kind || "Link"}${r.relative_name ? ` (${r.relative_name})` : ""}`)
          .join(", ");
        return {
          personName: p.target_person_name || payload.target_person_name || "Bundled Relative Links",
          summary: relDesc ? `Bundled Connections: ${relDesc}` : "Bundled Relationship Connections",
          details: `${rels.length} linked relationship(s) proposed together.`,
          relationships: [],
        };
      }
      if (kind === "PARENT_CHILD_EDIT") {
        return {
          personName: p.target_person_name || payload.child_name || "Parent–Child Edit",
          summary: `Update Parent–Child: ${payload.parent_name || payload.parent_id} -> ${payload.child_name || payload.child_id} (${payload.relationship_type || "BIOLOGICAL"})`,
          details: "Parent–child relationship type change proposal.",
          relationships: [],
        };
      }
      if (kind === "PARTNER_EDIT") {
        return {
          personName: p.target_person_name || payload.person1_name || "Partner Edit",
          summary: `Update Partner: ${payload.person1_name || ""} & ${payload.person2_name || ""} (${payload.relationship_type || "MARRIED"})`,
          details: payload.marriage_place ? `Location: ${payload.marriage_place}` : "Partner relationship update proposal.",
          relationships: [],
        };
      }
      const summary =
        kind === "PARTNER"
          ? `Partner/Spouse: ${payload.person1_name || payload.person1_id} & ${payload.person2_name || payload.person2_id} (${payload.relationship_type || "MARRIED"})`
          : `Parent–Child: ${payload.parent_name || payload.parent_id} is parent of ${payload.child_name || payload.child_id} (${payload.relationship_type || "BIOLOGICAL"})`;
      return {
        personName: p.target_person_name || payload.child_name || payload.person1_name || "Relationship Connection",
        summary,
        details: "Relationship-only connection proposal.",
        relationships: [],
      };
    }

    if (p.change_type === "DELETE_PERSON") {
      return {
        personName: p.target_person_name || payload.full_name || "Remove Relative",
        summary: `Remove Person: ${payload.full_name || p.target_person_name || payload.person_id}`,
        details: "Removal of this relative from the family tree.",
        relationships: [],
      };
    }

    if (p.change_type === "DELETE_RELATIONSHIP") {
      const summary =
        payload.kind === "PARTNER"
          ? `Remove Partner Link: ${payload.person1_name || ""} & ${payload.person2_name || ""}`
          : `Remove Parent–Child Link: ${payload.parent_name || ""} -> ${payload.child_name || ""}`;
      return {
        personName: p.target_person_name || payload.child_name || payload.person1_name || "Remove Relationship",
        summary,
        details: "Removal of an existing family tree relationship.",
        relationships: [],
      };
    }

    if (p.change_type === "MERGE_SUGGESTION") {
      const sub = payload.submitted_person || {};
      const submittedName = [sub.first_name, sub.father_name, sub.grandfather_name].filter(Boolean).join(" ") || payload.submitted_user_name || "Invited Member";
      const score = payload.confidence_score ? `${payload.confidence_score}% match` : "Match suggested";
      return {
        personName: `${submittedName} ↔ ${payload.matched_person_name || p.target_person_name || "Tree Profile"}`,
        summary: `Invitation Profile Merge Suggestion (${score})`,
        details: [
          payload.submitted_user_email ? `Account: ${payload.submitted_user_email}` : "",
          sub.birth_year ? `Birth Year: ${sub.birth_year}` : "",
          Array.isArray(payload.match_reasons) && payload.match_reasons.length > 0 ? payload.match_reasons.join(", ") : "",
        ].filter(Boolean).join(" · "),
        relationships: [],
      };
    }
    return {
      personName: p.target_person_name || "Profile Edit",
      summary: p.change_type.replace(/_/g, " "),
      details: Object.entries(payload)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(" · "),
      relationships: [],
    };
  };

  const fetchProposalsAndLinks = useCallback(async () => {
    setLoading(true);
    const [propRes, linksRes, csRes, famRes, claimsRes, meRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${slug}/tree/proposals/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/person-links/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/cross-space-links/`),
      apiRequest(`/api/v1/families/`),
      apiRequest(`/api/v1/families/by-slug/${slug}/relationship-claims/`),
      apiRequest(`/api/v1/auth/me`),
    ]);

    if (meRes.success && meRes.data) {
      const meObj = (meRes.data as any).user || meRes.data;
      if (meObj?.id) setCurrentUserId(String(meObj.id));
    }

    if (propRes.success && Array.isArray(propRes.data)) {
      const liveProposals: TreeProposal[] = propRes.data.map((p: any) => {
        const formatted = formatProposalDetails(p);
        const payload = p.payload || {};
        return {
          id: p.id,
          type: p.change_type,
          personName: formatted.personName,
          proposedById: p.proposed_by_id || "",
          proposedBy: [p.proposed_by_name, p.proposed_by_email && (p.proposed_by_name ? `(${p.proposed_by_email})` : p.proposed_by_email)].filter(Boolean).join(" "),
          relationshipSummary: formatted.summary,
          details: formatted.details,
          relationships: formatted.relationships,
          reviewNotes: p.review_notes || "",
          timestamp: new Date(p.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }),
          status: p.status,
          rawPayload: payload,
          mismatches: Array.isArray(payload.mismatches) ? payload.mismatches : [],
          rewrittenByInvitee: Boolean(payload.rewritten_by_invitee),
        };
      });
      setProposals(liveProposals);
    }

    if (linksRes.success && linksRes.data && Array.isArray(linksRes.data.links)) {
      setPendingLinks(linksRes.data.links.filter((l: PersonLinkItem) => !l.is_verified));
    }
    if (csRes.success && Array.isArray(csRes.data)) {
      setCrossSpaceLinks(csRes.data);
    }
    if (claimsRes.success && Array.isArray(claimsRes.data)) {
      setRelationshipClaims(claimsRes.data);
    }
    if (famRes.success && Array.isArray(famRes.data)) {
      setMyFamilies(famRes.data);
      const other = famRes.data.find((f: any) => f.slug !== slug);
      if (other && !spaceBSlug) {
        setSpaceBSlug(other.slug);
      }
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    fetchProposalsAndLinks();
  }, [fetchProposalsAndLinks]);

  useEffect(() => {
    async function loadPersonsA() {
      if (!spaceASlug) {
        setSpaceAPersons([]);
        setPersonAId("");
        return;
      }
      const res = await apiRequest(`/api/v1/families/by-slug/${spaceASlug}/persons/`);
      if (res.success && Array.isArray(res.data)) {
        setSpaceAPersons(res.data);
        setPersonAId(res.data[0]?.id || "");
      }
    }
    loadPersonsA();
  }, [spaceASlug]);

  useEffect(() => {
    async function loadPersonsB() {
      if (!spaceBSlug) {
        setSpaceBPersons([]);
        setPersonBId("");
        return;
      }
      const res = await apiRequest(`/api/v1/families/by-slug/${spaceBSlug}/persons/`);
      if (res.success && Array.isArray(res.data)) {
        setSpaceBPersons(res.data);
        setPersonBId(res.data[0]?.id || "");
      }
    }
    loadPersonsB();
  }, [spaceBSlug]);

  const handleRequestCrossSpaceLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personAId || !personBId) return;
    setCsSubmitting(true);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/network/identity-links/`, {
      method: "POST",
      body: JSON.stringify({
        person_a_id: personAId,
        person_b_id: personBId,
        verification_note: csNote,
      }),
    });
    setCsSubmitting(false);
    if (res.success) {
      setCsNote("");
      setFeedback({ type: "success", text: tr(res.message || "Cross-space identity link requested.") });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Could not submit cross-space link request.") });
    }
  };

  const handleCrossSpaceAction = async (linkId: string, action: "approve" | "reject" | "revoke") => {
    setBusyId(linkId);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/cross-space-links/${linkId}/${action}/`, {
      method: "POST",
      body: JSON.stringify({ review_note: reviewNoteById[linkId] || "" }),
    });
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || `Cross-space link ${action}d.`) });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || `Failed to ${action} cross-space link.`) });
    }
  };

  const handleProposalAction = async (id: string, action: "approve" | "reject") => {
    setBusyId(id);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/tree/proposals/${id}/${action}/`, {
      method: "POST",
      body: JSON.stringify({ review_notes: reviewNoteById[id] || "" }),
    });
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || `Proposal ${action}d.`) });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || `Failed to ${action} proposal.`) });
    }
  };

  const handleLinkAction = async (linkId: string, action: "approve" | "reject") => {
    setBusyId(linkId);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/person-links/${linkId}/${action}/`, {
      method: "POST",
    });
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || `Profile link ${action}d.`) });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || `Failed to ${action} profile link.`) });
    }
  };

  const handleClaimAction = async (
    claimId: string,
    action: "approve" | "reject",
    resolution?: "REPLACE_EXISTING" | "ADD_NON_BIO"
  ) => {
    setBusyId(claimId);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationship-claims/${claimId}/${action}/`, {
      method: "POST",
      body: JSON.stringify({
        review_notes: reviewNoteById[claimId] || "",
        ...(resolution ? { resolution } : {}),
      }),
    });
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: "success", text: tr(res.message || `Claim ${action}d.`) });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || `Failed to ${action} claim.`) });
    }
  };

  const startRewrite = (prop: TreeProposal) => {
    const pObj =
      prop.type === "MERGE_SUGGESTION"
        ? prop.rawPayload?.submitted_person || {}
        : prop.rawPayload?.person || prop.rawPayload || {};
    setRewriteDraft({
      first_name: pObj.first_name || "",
      father_name: pObj.father_name || "",
      grandfather_name: pObj.grandfather_name || "",
      amharic_name: pObj.amharic_name || "",
      gender: pObj.gender || "UNKNOWN",
      birth_year: pObj.birth_year ? String(pObj.birth_year) : "",
      birth_place: pObj.birth_place || "",
    });
    setEditingProposalId(prop.id);
  };

  const submitRewrite = async (proposalId: string) => {
    setBusyId(proposalId);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/tree/proposals/${proposalId}/rewrite/`, {
      method: "PATCH",
      body: JSON.stringify({
        first_name: rewriteDraft.first_name.trim(),
        father_name: rewriteDraft.father_name.trim(),
        grandfather_name: rewriteDraft.grandfather_name.trim(),
        amharic_name: rewriteDraft.amharic_name.trim(),
        gender: rewriteDraft.gender,
        birth_year: rewriteDraft.birth_year.trim() ? Number(rewriteDraft.birth_year.trim()) : null,
        birth_place: rewriteDraft.birth_place.trim(),
      }),
    });
    setBusyId(null);
    if (res.success) {
      setEditingProposalId(null);
      setFeedback({
        type: "success",
        text: tr(res.message || "Your updated information was saved and sent to your Family Admin/Steward for approval."),
      });
      await fetchProposalsAndLinks();
    } else {
      setFeedback({ type: "error", text: tr(res.error?.message || "Failed to update your submitted information.") });
    }
  };

  const pendingList = proposals.filter((p) => p.status === "PENDING");
  const historyList = proposals.filter((p) => p.status !== "PENDING");
  const activeClaimsList = relationshipClaims.filter(
    (c) => c.status === "PENDING" || c.status === "CONFLICT"
  );

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-4 border-b border-[#EAE3D6] dark:border-[#242429] gap-4">
        <div>
          <Link
            href={`/${slug}/tree`}
            className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] flex items-center mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            {tr("Back to Family Tree Canvas")}
          </Link>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Tree Change Proposals & Review Queue")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
            {tr("Review proposed genealogy additions, relationship connections, and account link requests before merging into the official family tree.")}
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
            {pendingList.length + pendingLinks.length} {tr("Pending Approval")}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Pending Account-to-Person Verification Requests */}
      {pendingLinks.length > 0 && (
        <div className="bg-[#FAF5EE] dark:bg-[#241E17] rounded-xl p-5 border border-[#EAE3D6] dark:border-[#242429] space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            <UserCheck className="w-4 h-4 text-brand-ink" />
            <span>{tr("Pending Account-to-Profile Link Requests")} ({pendingLinks.length})</span>
          </div>
          <div className="space-y-2.5">
            {pendingLinks.map((lnk) => (
              <div
                key={lnk.id}
                className="bg-white dark:bg-[#141417] rounded-lg p-3.5 border border-[#EAE3D6] dark:border-[#242429] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {lnk.user_name} ({lnk.user_email}) {tr("requested link to tree profile")}{" "}
                    <span className="text-brand-ink">{lnk.person_name}</span>
                  </p>
                </div>
                {canVerifyLinks && (
                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === lnk.id}
                      onClick={() => handleLinkAction(lnk.id, "reject")}
                      className="px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] text-xs text-red-700 hover:bg-red-50"
                    >
                      {tr("Decline")}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === lnk.id}
                      onClick={() => handleLinkAction(lnk.id, "approve")}
                      className="px-3.5 py-1.5 rounded bg-brand hover:bg-brand-dark text-white text-xs font-semibold"
                    >
                      {tr("Verify Link")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex kk-tabs border-b border-[#EAE3D6] dark:border-[#242429] gap-6 sm:gap-8 text-xs font-medium">
        <button
          onClick={() => setActiveTab("pending")}
          className={`pb-3 transition-colors relative ${
            activeTab === "pending"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("Pending Review")} ({pendingList.length})
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`pb-3 transition-colors relative ${
            activeTab === "history"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("Audit History & Merged")} ({historyList.length})
        </button>
        <button
          onClick={() => setActiveTab("cross_space")}
          className={`pb-3 transition-colors relative ${
            activeTab === "cross_space"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("Cross-Space Identity Links")} ({crossSpaceLinks.length})
        </button>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-[#141417] rounded-xl p-12 border border-[#EAE3D6] dark:border-[#242429] flex flex-col items-center justify-center text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
          <Loader2 className="w-6 h-6 animate-spin text-brand-ink mb-2" />
          <span>{tr("Loading proposals...")}</span>
        </div>
      ) : activeTab === "pending" ? (
        <div className="space-y-4">
          {activeClaimsList.length > 0 && (
            <div className="bg-amber-50/60 rounded-xl p-5 border border-amber-200 space-y-3">
              <p className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Parent Conflicts &amp; Incomplete-Ancestry Claims ({activeClaimsList.length})
              </p>
              {activeClaimsList.map((cl) => (
                <div key={cl.id} className="bg-white dark:bg-[#141417] rounded-lg p-4 border border-amber-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {cl.claim_kind === "PARENT_CONFLICT"
                        ? "Conflicting Biological Parent Claim"
                        : cl.claim_kind === "SIBLING_CLAIM"
                        ? "Sibling Claim (Parents Unrecorded)"
                        : "Extended Relative Claim"}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                      {cl.status}
                    </span>
                  </div>
                  <p className="text-[#2B2B2B] dark:text-[#FAFAFA] font-medium">
                    {cl.person_a_name} &harr; {cl.person_b_name}
                  </p>
                  {cl.explanation && <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">{cl.explanation}</p>}
                  <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {tr("Submitted by")} {cl.proposed_by_name || cl.proposed_by_email}{cl.proposed_by_name && cl.proposed_by_email ? ` (${cl.proposed_by_email})` : ""}
                  </p>
                  {canApprove && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder={tr("Verification note (optional)")}
                        value={reviewNoteById[cl.id] || ""}
                        onChange={(e) =>
                          setReviewNoteById((prev) => ({ ...prev, [cl.id]: e.target.value }))
                        }
                        className="flex-1 min-w-[180px] px-2.5 py-1 rounded border border-[#D5C9B8] dark:border-[#34343C]"
                      />
                      <button
                        type="button"
                        disabled={busyId === cl.id}
                        onClick={() => handleClaimAction(cl.id, "reject")}
                        className="px-3 py-1 rounded border border-[#D5C9B8] dark:border-[#34343C] text-red-700 hover:bg-red-50 font-semibold"
                      >
                        Reject &amp; Preserve Existing
                      </button>
                      {cl.claim_kind === "PARENT_CONFLICT" ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === cl.id}
                            onClick={() => handleClaimAction(cl.id, "approve", "ADD_NON_BIO")}
                            className="px-3 py-1 rounded border border-[#2E6F64] text-[#2E6F64] font-semibold hover:bg-[#EBF5F2]"
                          >
                            {tr("Keep Existing + Add as Adoptive")}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === cl.id}
                            onClick={() => handleClaimAction(cl.id, "approve", "REPLACE_EXISTING")}
                            className="px-3 py-1 rounded bg-brand text-white font-semibold hover:bg-brand-dark"
                          >
                            {tr("Replace Conflicting Parent")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === cl.id}
                          onClick={() => handleClaimAction(cl.id, "approve")}
                          className="px-3 py-1 rounded bg-brand text-white font-semibold hover:bg-brand-dark"
                        >
                          {tr("Accept Claim")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {pendingList.length === 0 && activeClaimsList.length === 0 ? (
            <div className="bg-white dark:bg-[#141417] rounded-xl p-12 text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA] border border-[#EAE3D6] dark:border-[#242429]">
              {tr("No pending tree change proposals awaiting review.")}
            </div>
          ) : (
            pendingList.map((prop) => (
              <div
                key={prop.id}
                className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-3.5">
                    <div className="w-10 h-10 rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] text-brand-ink flex items-center justify-center font-bold shrink-0">
                      <GitFork className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F6F1E9] dark:bg-[#0B0B0D] text-brand-ink">
                          {prop.type === "ADD_PERSON"
                            ? "New Relative"
                            : prop.type === "ADD_RELATIONSHIP"
                            ? "Relationship Connection"
                            : prop.type === "DELETE_PERSON"
                            ? "Remove Relative"
                            : prop.type === "DELETE_RELATIONSHIP"
                            ? "Remove Relationship"
                            : "Profile Edit"}
                        </span>
                        <span className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">{prop.timestamp}</span>
                      </div>
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">
                        {prop.personName}
                      </h3>
                      <p className="text-xs font-medium text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Proposed by")} {prop.proposedBy}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 bg-[#F6F1E9]/50 dark:bg-[#1A1A1F] rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{prop.relationshipSummary}</p>
                    {prop.rewrittenByInvitee && (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-semibold">
                        {tr("Rewritten by invited member — awaiting approval")}
                      </span>
                    )}
                  </div>
                  {prop.details && (
                    <p className="text-[#5A5A5A] dark:text-[#A1A1AA] font-light">{prop.details}</p>
                  )}
                  {prop.mismatches.length > 0 && (
                    <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr("Mismatches Found (Existing Tree vs. Invited Member Info)")}</span>
                      </div>
                      {prop.mismatches.map((mm, idx) => (
                        <p key={idx} className="text-[11px] text-amber-900 dark:text-amber-200">
                          <strong>{tr(mm.label)}:</strong> {tr("Tree has")} &ldquo;{mm.tree_value}&rdquo; &rarr;{" "}
                          {tr("Submitted")} &ldquo;{mm.invited_value}&rdquo;
                        </p>
                      ))}
                      <p className="text-[10px] text-amber-800/90 dark:text-amber-300/90 pt-0.5">
                        {tr("When approved by Family Admin/Steward, the invited member's verified information becomes the registered tree record.")}
                      </p>
                    </div>
                  )}
                </div>

                {currentUserId &&
                  prop.proposedById === currentUserId &&
                  (prop.type === "MERGE_SUGGESTION" || prop.type === "ADD_PERSON") && (
                    <div className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Your Submitted Tree Information")}
                        </span>
                        {editingProposalId !== prop.id && (
                          <button
                            type="button"
                            onClick={() => startRewrite(prop)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C18B58] px-3 py-1.5 text-[11px] font-semibold text-[#C18B58] hover:bg-[#FAF5EE]"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{tr("Rewrite / Correct My Info")}</span>
                          </button>
                        )}
                      </div>

                      {editingProposalId === prop.id && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <input
                            type="text"
                            placeholder={tr("First Name *")}
                            value={rewriteDraft.first_name}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, first_name: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            placeholder={tr("Father's Name")}
                            value={rewriteDraft.father_name}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, father_name: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            placeholder={tr("Grandfather's Name")}
                            value={rewriteDraft.grandfather_name}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, grandfather_name: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            placeholder={tr("Amharic Name")}
                            value={rewriteDraft.amharic_name}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, amharic_name: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <select
                            value={rewriteDraft.gender}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, gender: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          >
                            <option value="UNKNOWN">{tr("Gender: Unspecified")}</option>
                            <option value="MALE">{tr("Male")}</option>
                            <option value="FEMALE">{tr("Female")}</option>
                          </select>
                          <input
                            type="number"
                            placeholder={tr("Birth Year")}
                            value={rewriteDraft.birth_year}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, birth_year: e.target.value })}
                            className="rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <input
                            type="text"
                            placeholder={tr("Birth Place")}
                            value={rewriteDraft.birth_place}
                            onChange={(e) => setRewriteDraft({ ...rewriteDraft, birth_place: e.target.value })}
                            className="sm:col-span-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] px-2.5 py-1.5"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingProposalId(null)}
                              className="rounded-lg border border-[#D5C9B8] px-3 py-1.5 text-[11px] font-semibold"
                            >
                              {tr("Cancel")}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === prop.id || !rewriteDraft.first_name.trim()}
                              onClick={() => submitRewrite(prop.id)}
                              className="rounded-lg bg-[#C18B58] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
                            >
                              {tr("Save & Resubmit")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                {canApprove && (
                  <div className="space-y-3 pt-1">
                    <input
                      type="text"
                      value={reviewNoteById[prop.id] || ""}
                      onChange={(e) =>
                        setReviewNoteById({ ...reviewNoteById, [prop.id]: e.target.value })
                      }
                      placeholder={tr("Optional review note (shown to proposer and saved in audit log)")}
                      className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs bg-white dark:bg-[#141417]"
                    />
                    <div className="flex justify-end space-x-3">
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => handleProposalAction(prop.id, "reject")}
                        className="px-4 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-red-600 transition-colors flex items-center space-x-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{tr("Reject")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => handleProposalAction(prop.id, "approve")}
                        className="px-5 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {prop.type === "MERGE_SUGGESTION"
                            ? tr("Approve & Apply Member Info to Tree")
                            : tr("Approve & Merge into Tree")}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : activeTab === "history" ? (
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] overflow-hidden">
          {historyList.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("No reviewed proposals recorded yet.")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#F6F1E9]/60 text-[12px] uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                    <th className="py-3 px-6 font-semibold">{tr("Change")}</th>
                    <th className="py-3 px-4 font-semibold">{tr("Proposed By")}</th>
                    <th className="py-3 px-4 font-semibold">{tr("Date")}</th>
                    <th className="py-3 px-4 font-semibold">{tr("Status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
                  {historyList.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F6F1E9]/20">
                      <td className="py-3 px-6">
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{item.personName}</p>
                        <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">{item.relationshipSummary}</p>
                        {item.reviewNotes && (
                          <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] italic mt-0.5">
                            {tr("Note:")} {item.reviewNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#5A5A5A] dark:text-[#A1A1AA]">{item.proposedBy}</td>
                      <td className="py-3 px-4 text-[#6B6B6B] dark:text-[#A1A1AA]">{item.timestamp}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                            item.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {tr(item.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Request Cross-Space Identity Connection */}
          <div className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4">
            <div className="flex items-center space-x-2 pb-2 border-b border-[#F6F1E9] dark:border-[#242429]">
              <Link2 className="w-4 h-4 text-brand-ink" />
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Request Cross-Space Person Identity Connection")}
              </h2>
            </div>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
              {tr("Verify that two separate Person profiles in two Family Spaces you belong to represent the same real individual. Person records remain completely separate, and both Family Spaces must approve before the link becomes active.")}
            </p>

            {myFamilies.length < 2 ? (
              <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
                {tr("You currently belong to only one Family Space. Join or create another Family Space to link shared person identities across spaces.")}
              </p>
            ) : (
              <form onSubmit={handleRequestCrossSpaceLink} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
                    <label className="block font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Family Space A")}</label>
                    <select
                      value={spaceASlug}
                      onChange={(e) => setSpaceASlug(e.target.value)}
                      className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      {myFamilies.map((f) => (
                        <option key={f.id} value={f.slug}>
                          {f.name} ({f.settings?.allow_cross_space_linking ? tr("Linking enabled") : tr("Linking disabled")})
                        </option>
                      ))}
                    </select>
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Person in Space A")}</label>
                    <select
                      value={personAId}
                      onChange={(e) => setPersonAId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="">-- {tr("Select person")} --</option>
                      {spaceAPersons.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.birth_year ? `(${p.birth_year})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#F6F1E9]/40 border border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
                    <label className="block font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Family Space B")}</label>
                    <select
                      value={spaceBSlug}
                      onChange={(e) => setSpaceBSlug(e.target.value)}
                      className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="">-- {tr("Select second Family Space")} --</option>
                      {myFamilies
                        .filter((f) => f.slug !== spaceASlug)
                        .map((f) => (
                          <option key={f.id} value={f.slug}>
                            {f.name} ({f.settings?.allow_cross_space_linking ? tr("Linking enabled") : tr("Linking disabled")})
                          </option>
                        ))}
                    </select>
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Matching Person in Space B")}</label>
                    <select
                      value={personBId}
                      onChange={(e) => setPersonBId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="">-- {tr("Select person")} --</option>
                      {spaceBPersons.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.birth_year ? `(${p.birth_year})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Verification Context / Family Note")}
                  </label>
                  <input
                    type="text"
                    value={csNote}
                    onChange={(e) => setCsNote(e.target.value)}
                    placeholder={tr("e.g. Same person linking paternal and maternal spaces")}
                    className="w-full px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={csSubmitting || !personAId || !personBId}
                    className="px-5 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {csSubmitting ? "Submitting Request..." : "Request Cross-Space Connection"}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Existing & Pending Cross-Space Identity Links for Current Space */}
          <div className="space-y-4">
            {crossSpaceLinks.length === 0 ? (
              <div className="bg-white dark:bg-[#141417] rounded-xl p-10 text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA] border border-[#EAE3D6] dark:border-[#242429]">
                {tr("No cross-space identity link requests recorded for this Family Space yet.")}
              </div>
            ) : (
              crossSpaceLinks.map((lnk) => (
                <div
                  key={lnk.id}
                  className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {lnk.person_a.full_name} ({lnk.family_a.name}) &harr; {lnk.person_b.full_name} ({lnk.family_b.name})
                      </h3>
                      <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Requested by")} {lnk.requested_by_name} · {new Date(lnk.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full w-fit ${
                        lnk.status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-800"
                          : lnk.status === "REJECTED" || lnk.status === "REVOKED"
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {lnk.status}
                    </span>
                  </div>

                  {/* Two-Sided Approval Badges */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-[#F6F1E9]/50 border border-[#EAE3D6] dark:border-[#242429]">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{lnk.family_a.name}</p>
                      <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">
                        {lnk.approved_a
                          ? `Approved by ${lnk.approved_by_a_name || "Manager"}`
                          : "Awaiting Manager Approval"}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-[#F6F1E9]/50 border border-[#EAE3D6] dark:border-[#242429]">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{lnk.family_b.name}</p>
                      <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">
                        {lnk.approved_b
                          ? `Approved by ${lnk.approved_by_b_name || "Manager"}`
                          : "Awaiting Manager Approval"}
                      </p>
                    </div>
                  </div>

                  {lnk.verification_note && (
                    <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] italic">
                      {tr("Note:")} {lnk.verification_note}
                    </p>
                  )}

                  {(lnk.can_caller_approve || lnk.can_caller_reject || lnk.can_caller_revoke) && (
                    <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#F6F1E9] dark:border-[#242429]">
                      {lnk.can_caller_reject && (
                        <button
                          type="button"
                          disabled={busyId === lnk.id}
                          onClick={() => handleCrossSpaceAction(lnk.id, "reject")}
                          className="px-3.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-red-600"
                        >
                          {tr("Reject")}
                        </button>
                      )}
                      {lnk.can_caller_approve && (
                        <button
                          type="button"
                          disabled={busyId === lnk.id}
                          onClick={() => handleCrossSpaceAction(lnk.id, "approve")}
                          className="px-4 py-1.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold"
                        >
                          Approve This Space&apos;s Side
                        </button>
                      )}
                      {lnk.can_caller_revoke && (
                        <button
                          type="button"
                          disabled={busyId === lnk.id}
                          onClick={() => handleCrossSpaceAction(lnk.id, "revoke")}
                          className="px-3.5 py-1.5 rounded-md border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          {tr("Revoke Connection")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
