"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import {
  Users,
  UserPlus,
  Search,
  Shield,
  MoreVertical,
  Mail,
  ChevronDown,
  Filter,
  CheckCircle,
  Clock,
  UserMinus,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { useLanguage } from "@/contexts/LanguageContext";

interface MemberItem {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "STEWARD" | "ADMIN" | "EDITOR" | "REVIEWER" | "VIEWER";
  kinship: string;
  status: "ACTIVE" | "INVITED" | "PENDING";
  joinedDate: string;
  isCurrentUser?: boolean;
  isStewardNomination?: boolean;
}

export default function FamilyMembersPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();

  const [activeTab, setActiveTab] = useState<"all" | "invitations" | "requests">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  const [members, setMembers] = useState<MemberItem[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<MemberItem[]>([]);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const [inviteFeedback, setInviteFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberItem | null>(null);
  const [removingMember, setRemovingMember] = useState(false);

  const mapRoleCode = (code?: string, name?: string): MemberItem["role"] => {
    const c = (code || name || "").toUpperCase();
    if (c.includes("OWNER")) return "OWNER";
    if (c.includes("STEWARD")) return "STEWARD";
    if (c.includes("ADMIN")) return "ADMIN";
    if (c.includes("EDITOR")) return "EDITOR";
    if (c.includes("REVIEWER")) return "REVIEWER";
    if (c.includes("CONTRIBUTOR")) return "EDITOR";
    return "VIEWER";
  };

  async function loadMembersAndInvitations() {
    if (access.loading || !access.canViewMembers) return;
    const [membersRes, invRes, joinReqRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${slug}/members`),
      access.canManageMembers
        ? apiRequest(`/api/v1/families/by-slug/${slug}/invitations`)
        : Promise.resolve({ success: false, data: [] } as any),
      access.canManageMembers
        ? apiRequest(`/api/v1/families/by-slug/${slug}/join-requests`)
        : Promise.resolve({ success: false, data: [] } as any),
    ]);

    if (membersRes.success && Array.isArray(membersRes.data)) {
      let currentEmail = "";
      if (typeof window !== "undefined") {
        try {
          currentEmail = JSON.parse(localStorage.getItem("kinkeep_user") || "{}").email || "";
        } catch {
          currentEmail = "";
        }
      }
      const liveMembers: MemberItem[] = membersRes.data.map((m: any) => ({
        id: m.id,
        name: m.user?.full_name || m.nickname || m.user?.email || "Family Relative",
        email: m.user?.email || "",
        role: mapRoleCode(m.role?.code, m.role?.name),
        kinship: m.nickname || "Relative",
        status: m.status || "ACTIVE",
        joinedDate: m.joined_at
          ? new Date(m.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
          : "Active",
        isCurrentUser: Boolean(currentEmail && m.user?.email?.toLowerCase() === currentEmail.toLowerCase()),
      }));
      setMembers(liveMembers);
    }

    if (invRes.success && Array.isArray(invRes.data)) {
      const liveInvites: MemberItem[] = invRes.data.map((inv: any) => ({
        id: inv.id,
        name: inv.email,
        email: inv.email,
        role: mapRoleCode(inv.role_code, inv.role_name),
        kinship: inv.role_name || "Invited",
        status: "INVITED",
        joinedDate: inv.created_at
          ? `Sent ${new Date(inv.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
          : "Pending",
        isStewardNomination: Boolean(inv.is_steward_nomination),
      }));
      setPendingInvitations(liveInvites);
    }

    if (joinReqRes.success && Array.isArray(joinReqRes.data)) {
      setJoinRequests(joinReqRes.data.filter((r: any) => r.status === "PENDING"));
    }
  }

  const handleJoinRequestDecision = async (reqId: string, action: "approve" | "reject") => {
    setInviteFeedback(null);
    setActionBusyId(reqId);
    const chosenRole = selectedRoles[reqId] || "FAMILY_VIEWER";
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/join-requests/${reqId}/${action}`, {
      method: "POST",
      body: JSON.stringify(action === "approve" ? { role: chosenRole } : {}),
    });
    setActionBusyId(null);
    if (res.success) {
      setInviteFeedback({
        type: "success",
        text: tr(res.message || (action === "approve" ? "Join request approved." : "Join request declined.")),
      });
      await loadMembersAndInvitations();
    } else {
      setInviteFeedback({
        type: "error",
        text: tr(res.error?.message || "Failed to process join request."),
      });
    }
  };

  useEffect(() => {
    loadMembersAndInvitations();
  }, [slug, access.loading, access.canViewMembers, access.canManageMembers]);

  const handleResendInvite = async (inv: MemberItem) => {
    setInviteFeedback(null);
    setActionBusyId(inv.id);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/invitations/${inv.id}/resend`, {
      method: "POST",
    });
    setActionBusyId(null);
    if (res.success) {
      setInviteFeedback({ type: "success", text: res.message || `Invitation email resent to ${inv.email}.` });
      loadMembersAndInvitations();
    } else {
      setInviteFeedback({ type: "error", text: res.error?.message || `Failed to resend invitation to ${inv.email}.` });
    }
  };

  const handleRevokeInvite = async (inv: MemberItem) => {
    setInviteFeedback(null);
    setActionBusyId(inv.id);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/invitations/${inv.id}`, {
      method: "DELETE",
    });
    setActionBusyId(null);
    if (res.success) {
      setInviteFeedback({ type: "success", text: res.message || `Invitation to ${inv.email} revoked.` });
      setPendingInvitations((prev) => prev.filter((item) => item.id !== inv.id));
    } else {
      setInviteFeedback({ type: "error", text: res.error?.message || "Failed to revoke invitation." });
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeTarget) return;
    setRemovingMember(true);
    setInviteFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/members/${removeTarget.id}`, {
      method: "DELETE",
    });
    setRemovingMember(false);
    if (res.success) {
      setInviteFeedback({
        type: "success",
        text: tr(res.message || `${removeTarget.name} has been removed from the family workspace.`),
      });
      setMembers((prev) => prev.filter((m) => m.id !== removeTarget.id));
      setRemoveTarget(null);
      access.refreshAccess();
    } else {
      setInviteFeedback({
        type: "error",
        text: tr(res.error?.message || "Failed to remove member."),
      });
    }
  };

  const filteredMembers = members.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === "ALL" || m.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <WorkspacePermissionGuard familySlug={slug} required="members.view">
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 border-b border-[#EAE3D6] dark:border-[#242429] gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold mb-1">
            {tr("YOUR FAMILY CIRCLE")}
          </p>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Family Members")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
            {members.length} {tr("Members")}
            {access.canManageMembers && <> · {pendingInvitations.length} {tr("Pending Invitations")}</>}
          </p>
        </div>

        {access.canManageMembers && (
          <div className="flex items-center space-x-3">
            <Link
              href={`/${slug}/members/permissions`}
              className="px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors"
            >
              {tr("Roles & Permissions")}
            </Link>
            <Link
              href={`/${slug}/members/invite`}
              className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{tr("Invite Member")}</span>
            </Link>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#EAE3D6] dark:border-[#242429] space-x-8 text-xs font-medium">
        <button
          onClick={() => setActiveTab("all")}
          className={`pb-3 transition-colors relative ${
            activeTab === "all"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("All Members")} ({members.length})
        </button>
        {access.canManageMembers && (
          <button
            onClick={() => setActiveTab("invitations")}
            className={`pb-3 transition-colors relative ${
              activeTab === "invitations"
                ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("Pending Invitations")} ({pendingInvitations.length})
          </button>
        )}
        {access.canManageMembers && (
          <button
            onClick={() => setActiveTab("requests")}
            className={`pb-3 transition-colors relative ${
              activeTab === "requests"
                ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("Join Requests")} ({joinRequests.length})
          </button>
        )}
      </div>

      {inviteFeedback && activeTab === "all" && (
        <div
          className={`p-3 rounded-lg text-xs border ${
            inviteFeedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300"
              : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300"
          }`}
        >
          {inviteFeedback.text}
        </div>
      )}

      {/* Filter Row */}
      {activeTab === "all" && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#7A7A7A] dark:text-[#A1A1AA]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("Search by name or email")}
              className="w-full pl-9 pr-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58] bg-white dark:bg-[#141417]"
            />
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            >
              <option value="ALL">{tr("All Roles")}</option>
              <option value="OWNER">{tr("Owner")}</option>
              <option value="STEWARD">{tr("Legacy Steward")}</option>
              <option value="ADMIN">{tr("Admin")}</option>
              <option value="EDITOR">{tr("Editor")}</option>
              <option value="REVIEWER">{tr("Reviewer")}</option>
              <option value="VIEWER">{tr("Viewer")}</option>
            </select>
          </div>
        </div>
      )}

      {/* 1. ALL MEMBERS TABLE */}
      {activeTab === "all" && (
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#F6F1E9]/60 text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA]">
                  <th className="py-3 px-6 font-semibold">{tr("Relative")}</th>
                  <th className="py-3 px-4 font-semibold">{tr("Kinship Relation")}</th>
                  <th className="py-3 px-4 font-semibold">{tr("Role")}</th>
                  <th className="py-3 px-4 font-semibold">{tr("Status")}</th>
                  <th className="py-3 px-6 font-semibold text-right">{tr("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
                {filteredMembers.map((member) => (
                  <tr key={member.id} className="hover:bg-[#F6F1E9]/30 transition-colors">
                    {/* Relative info */}
                    <td className="py-3.5 px-6">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-full bg-[#C18B58] text-white flex items-center justify-center font-serif font-bold text-sm">
                          {member.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{member.name}</span>
                            {member.isCurrentUser && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-medium">
                                You
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">{member.email}</span>
                        </div>
                      </div>
                    </td>

                    {/* Kinship */}
                    <td className="py-3.5 px-4">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-[11px] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {member.kinship}
                      </span>
                    </td>

                    {/* Role */}
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                          member.role === "OWNER" || member.role === "STEWARD"
                            ? "bg-purple-100 text-purple-800"
                            : member.role === "ADMIN"
                            ? "bg-blue-100 text-blue-800"
                            : member.role === "EDITOR"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-gray-100 text-gray-800"
                        }`}
                      >
                        {member.role === "STEWARD" ? "Legacy Steward" : member.role}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4">
                      <span className="flex items-center text-emerald-600 font-medium">
                        <CheckCircle className="w-3.5 h-3.5 mr-1" />
                        Active
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-6 text-right">
                      {access.canManageMembers && member.role !== "OWNER" && member.role !== "STEWARD" ? (
                        <div className="inline-flex items-center justify-end gap-3">
                          {(member.role !== "ADMIN" || access.isOwner || access.isSteward || member.isCurrentUser) && (
                            <Link
                              href={`/${slug}/members/${member.id}/permissions`}
                              className="text-xs text-[#C18B58] hover:underline font-medium"
                            >
                              {tr("Change role")}
                            </Link>
                          )}
                          {!member.isCurrentUser &&
                            (member.role !== "ADMIN" || access.isOwner || access.isSteward) && (
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(member)}
                                className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400 hover:underline font-medium"
                                title={tr("Revoke workspace access")}
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                <span>{tr("Remove")}</span>
                              </button>
                            )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">
                          {member.role === "OWNER" || member.role === "STEWARD" ? tr("Steward") : tr("View only")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. PENDING INVITATIONS TAB */}
      {activeTab === "invitations" && (
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
            <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
              Active Invitation Links & Codes
            </span>
            <Link
              href={`/${slug}/members/invite`}
              className="text-xs font-semibold text-[#C18B58] hover:underline"
            >
              Send New Invite +
            </Link>
          </div>

          {inviteFeedback && (
            <div
              className={`p-3 rounded-lg text-xs border ${
                inviteFeedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {inviteFeedback.text}
            </div>
          )}

          <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
            {pendingInvitations.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
                No pending invitations for this family space.
              </p>
            ) : (
              pendingInvitations.map((inv) => (
                <div key={inv.id} className="py-3.5 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-full bg-[#EAE3D6] text-[#7A7A7A] dark:text-[#A1A1AA] flex items-center justify-center font-bold text-xs uppercase">
                      {inv.name.charAt(0)}
                    </div>
                    <div>
                      <h5 className="font-semibold text-xs text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                        <span>{inv.name}</span>
                        {inv.isStewardNomination && (
                          <span className="px-2 py-0.5 rounded-full bg-[#C18B58]/15 text-[#9C6635] text-[10px] font-semibold">
                            Steward Nominee
                          </span>
                        )}
                      </h5>
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">{inv.email} · Role: {inv.role}</p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3 text-xs">
                    <span className="text-[#7A7A7A] dark:text-[#A1A1AA] text-[11px] flex items-center">
                      <Clock className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
                      {inv.joinedDate}
                    </span>
                    <button
                      type="button"
                      disabled={actionBusyId === inv.id}
                      onClick={() => handleResendInvite(inv)}
                      className="px-2.5 py-1 rounded border border-[#D5C9B8] dark:border-[#34343C] text-[11px] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] disabled:opacity-60"
                    >
                      {actionBusyId === inv.id ? "Sending..." : "Resend"}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === inv.id}
                      onClick={() => handleRevokeInvite(inv)}
                      className="text-red-500 hover:text-red-700 text-[11px] disabled:opacity-60"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {/* 3. REQUESTS TAB */}
      {activeTab === "requests" && (
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-6 space-y-4">
          {inviteFeedback && (
            <div
              className={`p-3 rounded-lg text-xs border ${
                inviteFeedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {inviteFeedback.text}
            </div>
          )}

          {joinRequests.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
              {tr("No pending membership requests for this family space.")}
            </p>
          ) : (
            <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
              {joinRequests.map((req: any) => (
                <div key={req.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h5 className="font-semibold text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {req.requester_name} ({req.requester_email})
                    </h5>
                    {req.kinship_note && (
                      <p className="text-[11px] text-[#C18B58] font-medium mt-0.5">
                        {tr("Claimed relation:")} {req.kinship_note}
                      </p>
                    )}
                    {req.message && (
                      <p className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">{req.message}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-xs">
                    <select
                      value={selectedRoles[req.id] || "FAMILY_VIEWER"}
                      onChange={(e) => setSelectedRoles((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="FAMILY_VIEWER">{tr("Member / Viewer")}</option>
                      <option value="FAMILY_REVIEWER">{tr("Reviewer")}</option>
                      <option value="FAMILY_EDITOR">{tr("Editor")}</option>
                      <option value="FAMILY_ADMIN">{tr("Admin")}</option>
                    </select>
                    <button
                      type="button"
                      disabled={actionBusyId === req.id}
                      onClick={() => handleJoinRequestDecision(req.id, "approve")}
                      className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60"
                    >
                      {tr("Approve")}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === req.id}
                      onClick={() => handleJoinRequestDecision(req.id, "reject")}
                      className="px-3 py-1.5 rounded border border-red-300 text-red-600 hover:bg-red-50 font-semibold disabled:opacity-60"
                    >
                      {tr("Decline")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Revoke / Remove Member Confirmation Modal */}
      {removeTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-red-50 dark:bg-red-950/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Revoke Workspace Access")}
                </h3>
                <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  {tr("Remove")} <strong>{removeTarget.name}</strong> ({removeTarget.email}) {tr("from this family workspace? Their account will no longer be able to view family stories, events, or the family tree.")}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={removingMember}
                onClick={() => setRemoveTarget(null)}
                className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22]"
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                disabled={removingMember}
                onClick={handleConfirmRemoveMember}
                className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {removingMember ? tr("Removing...") : tr("Revoke Access")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </WorkspacePermissionGuard>
  );
}
