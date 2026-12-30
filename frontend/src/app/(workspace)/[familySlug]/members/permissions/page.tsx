"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, X, Shield, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

interface PermissionRow {
  key: string;
  label: string;
  description: string;
  owner: boolean;
  admin: boolean;
  editor: boolean;
  viewer: boolean;
}

interface WorkspaceMemberRow {
  id: string;
  nickname?: string;
  role?: { code?: string; name?: string };
  user?: { id?: string; full_name?: string; email?: string };
}

const RBAC_MATRIX: PermissionRow[] = [
  {
    key: "dashboard_view",
    label: "View Workspace Dashboard & AI Analytics",
    description: "Only the Family Owner / Legacy Steward by default (can be granted in personal role permissions).",
    owner: true,
    admin: false,
    editor: false,
    viewer: false,
  },
  {
    key: "view_tree",
    label: "View Family Tree, Heritage & Vault",
    description: "Browse ancestry charts, stories, events, and family memories.",
    owner: true,
    admin: true,
    editor: true,
    viewer: true,
  },
  {
    key: "chat_participate",
    label: "Family Group Chat & Create Groups",
    description: "Send messages/media, create public or private chat groups, and add members to public groups.",
    owner: true,
    admin: true,
    editor: true,
    viewer: true,
  },
  {
    key: "chat_moderate",
    label: "Manage Private Chat Groups & Group Members",
    description: "Add/remove members in private groups, pin messages, and manage chat admins (Group Creator / Admin + Owner).",
    owner: true,
    admin: true,
    editor: false,
    viewer: false,
  },
  {
    key: "add_edit_persons",
    label: "Add & Edit Persons / Connections",
    description: "Create new tree nodes, edit biographical profiles, and propose or link relatives.",
    owner: true,
    admin: true,
    editor: true,
    viewer: false,
  },
  {
    key: "record_oral_stories",
    label: "Write Stories & Historical Milestones",
    description: "Publish oral histories, traditional recipes, and historical milestones inside Heritage.",
    owner: true,
    admin: true,
    editor: true,
    viewer: false,
  },
  {
    key: "upload_photos",
    label: "Upload Memories & Create Albums",
    description: "Upload photos, documents, audio, and video to the family media vault.",
    owner: true,
    admin: true,
    editor: true,
    viewer: false,
  },
  {
    key: "events_qr",
    label: "Create Events & QR Guest Uploads",
    description: "Create family events, covers, and scannable guest upload QR cards.",
    owner: true,
    admin: true,
    editor: true,
    viewer: false,
  },
  {
    key: "approve_tree_changes",
    label: "Approve Tree Proposals & Merge Matches",
    description: "Review pending relationship proposals, invited member merges, and guest media uploads.",
    owner: true,
    admin: true,
    editor: false,
    viewer: false,
  },
  {
    key: "invite_members",
    label: "Invite Relatives & Manage Roles",
    description: "Send email/SMS invitations, approve join requests, and update member roles.",
    owner: true,
    admin: true,
    editor: false,
    viewer: false,
  },
  {
    key: "settings_billing",
    label: "Manage Workspace Settings",
    description: "Update family name, privacy visibility, minor masking, and language mode.",
    owner: true,
    admin: true,
    editor: false,
    viewer: false,
  },
  {
    key: "billing_stewardship",
    label: "Subscription Billing & Legacy Stewardship",
    description: "Manage subscription payments, workspace deletion, and successor nomination.",
    owner: true,
    admin: false,
    editor: false,
    viewer: false,
  },
];

export default function RolesPermissionsPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "";

  const [members, setMembers] = useState<WorkspaceMemberRow[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadMembers = useCallback(async () => {
    if (!slug) return;
    setLoadingMembers(true);
    const res = await apiRequest<WorkspaceMemberRow[]>(`/api/v1/families/by-slug/${slug}/members`);
    if (res.success && Array.isArray(res.data)) {
      setMembers(res.data);
    }
    setLoadingMembers(false);
  }, [slug]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleQuickRoleUpdate = async (member: WorkspaceMemberRow, nextRoleCode: string) => {
    setSavingId(member.id);
    setFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/members/${member.id}`, {
      method: "PATCH",
      body: JSON.stringify({ role: nextRoleCode, nickname: member.nickname || "" }),
    });
    setSavingId(null);
    if (res.success) {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? {
                ...m,
                role: {
                  code: nextRoleCode,
                  name:
                    nextRoleCode === "FAMILY_ADMIN"
                      ? "Family Administrator"
                      : nextRoleCode === "FAMILY_EDITOR"
                      ? "Family Editor"
                      : "Family Viewer",
                },
              }
            : m
        )
      );
      setFeedback({
        type: "success",
        text: `${tr("Updated role for")} ${member.user?.full_name || member.user?.email}.`,
      });
      access.refreshAccess();
    } else {
      setFeedback({
        type: "error",
        text: tr(res.error?.message || "Failed to update member role."),
      });
    }
  };

  const renderBadge = (allowed: boolean, toneClass: string) =>
    allowed ? (
      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${toneClass}`}>
        <Check className="w-3.5 h-3.5" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gray-100 dark:bg-[#222228] text-gray-400 dark:text-[#666672]">
        <X className="w-3.5 h-3.5" />
      </span>
    );

  return (
    <WorkspacePermissionGuard familySlug={slug} required="members.manage">
      <div className="space-y-6 pb-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-4 border-b border-[#EAE3D6] dark:border-[#242429] gap-4">
          <div>
            <Link
              href={`/${slug}/members`}
              className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] flex items-center mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              {tr("Back to Family Members")}
            </Link>
            <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Roles & Permissions Matrix")}
            </h1>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
              {tr("Logical workspace roles across Family Tree, Heritage, Vault, Events, and Family Group Chat.")}
            </p>
          </div>

          <a
            href="#manage-roles"
            className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5 shrink-0"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{tr("Manage Member Roles")}</span>
          </a>
        </div>

        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#F6F1E9]/60 dark:bg-[#1C1C20] text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA]">
                  <th className="py-4 px-6 font-semibold w-2/5">{tr("Capability")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Owner")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Admin")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Editor")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Viewer")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
                {RBAC_MATRIX.map((p) => (
                  <tr key={p.key} className="hover:bg-[#F6F1E9]/30 dark:hover:bg-[#1C1C20]/60 transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(p.label)}</p>
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] font-light mt-0.5">{tr(p.description)}</p>
                    </td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.owner, "bg-purple-100 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.admin, "bg-blue-100 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.editor, "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.viewer, "bg-gray-200 dark:bg-gray-800 text-gray-800 dark:text-gray-300")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive Member Role Assignment Panel */}
        <div
          id="manage-roles"
          className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Assign Member Roles")}
              </h2>
              <p className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA] mt-0.5">
                {tr("Update workspace roles directly or open detailed permissions for any member.")}
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                feedback.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300"
              }`}
            >
              {feedback.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {loadingMembers ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
              <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
              <span>{tr("Loading workspace members...")}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
              {members.map((m) => {
                const code = m.role?.code || "FAMILY_VIEWER";
                const locked = code === "FAMILY_OWNER" || code === "FAMILY_LEGACY_STEWARD";
                const normalizedSelect = code === "FAMILY_REVIEWER" ? "FAMILY_VIEWER" : code;
                const canChangeThisAdmin =
                  code !== "FAMILY_ADMIN" || access.isOwner || access.isSteward;

                return (
                  <div key={m.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {m.user?.full_name || m.user?.email}
                      </p>
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">
                        {m.user?.email} {m.nickname ? `· ${m.nickname}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {locked ? (
                        <span className="px-2.5 py-1 rounded-md bg-purple-100 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 font-semibold text-[11px]">
                          {code === "FAMILY_LEGACY_STEWARD" ? tr("Legacy Steward") : tr("Owner")}
                        </span>
                      ) : canChangeThisAdmin ? (
                        <>
                          <select
                            aria-label={tr("Workspace Role")}
                            value={normalizedSelect}
                            disabled={savingId === m.id}
                            onChange={(e) => handleQuickRoleUpdate(m, e.target.value)}
                            className="px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1C1C20] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                          >
                            <option value="FAMILY_ADMIN">{tr("Admin")}</option>
                            <option value="FAMILY_EDITOR">{tr("Editor")}</option>
                            <option value="FAMILY_VIEWER">{tr("Member / Viewer")}</option>
                          </select>
                          <Link
                            href={`/${slug}/members/${m.id}/permissions`}
                            className="px-3 py-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] text-[#C18B58] hover:bg-[#FAF5EE] dark:hover:bg-[#231D17] font-semibold"
                          >
                            {tr("Details")}
                          </Link>
                        </>
                      ) : (
                        <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Admin")}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </WorkspacePermissionGuard>
  );
}
