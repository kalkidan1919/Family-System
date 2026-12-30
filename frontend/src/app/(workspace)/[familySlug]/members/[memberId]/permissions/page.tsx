"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Loader2, AlertCircle } from "lucide-react";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface MemberDetails {
  id: string;
  nickname?: string;
  role?: { code?: string; name?: string };
  user?: { full_name?: string; email?: string };
}

export default function MemberPermissionsPage() {
  const router = useRouter();
  const params = useParams();
  const { tr } = useLanguage();
  const familySlug = (params?.familySlug as string) || "";
  const memberId = (params?.memberId as string) || "";

  const [member, setMember] = useState<MemberDetails | null>(null);
  const [selectedRole, setSelectedRole] = useState("FAMILY_VIEWER");
  const [nickname, setNickname] = useState("");
  const [fetching, setFetching] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMember() {
      if (!familySlug || !memberId) {
        setFetching(false);
        return;
      }
      setFetching(true);
      const res = await apiRequest<MemberDetails[]>(
        `/api/v1/families/by-slug/${familySlug}/members`
      );
      if (!active) return;
      if (res.success && Array.isArray(res.data)) {
        const found = res.data.find((m) => String(m.id) === String(memberId)) || null;
        setMember(found);
        if (found) {
          setSelectedRole(found.role?.code || "FAMILY_VIEWER");
          setNickname(found.nickname || "");
        } else {
          setErrorMsg(tr("Family member record was not found."));
        }
      } else {
        setErrorMsg(res.error?.message || tr("Unable to load family member."));
      }
      setFetching(false);
    }
    loadMember();
    return () => {
      active = false;
    };
  }, [familySlug, memberId]);

  const roles = [
    {
      code: "FAMILY_VIEWER",
      name: "Viewer / Member",
      desc: "Read-only archive access, plus participate in Family Group Chat and create public/private groups.",
    },
    {
      code: "FAMILY_EDITOR",
      name: "Editor",
      desc: "Can add/edit persons, write heritage stories & milestones, manage events, upload media, and chat.",
    },
    {
      code: "FAMILY_ADMIN",
      name: "Administrator",
      desc: "Can invite members, assign roles, approve tree proposals/merges, manage private chat groups & settings.",
    },
  ];

  const permissionToggles = [
    { id: "tree_view", label: "View Family Tree, Heritage & Vault", enabled: true },
    {
      id: "chat_participate",
      label: "Participate in Family Group Chat & Create Groups",
      enabled: true,
    },
    {
      id: "chat_moderate",
      label: "Manage Private Chat Groups & Remove Chat Members",
      enabled: ["FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "tree_edit",
      label: "Add & Edit Persons / Connections",
      enabled: ["FAMILY_EDITOR", "FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "story_write",
      label: "Write Stories & Historical Milestones",
      enabled: ["FAMILY_EDITOR", "FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "memory_upload",
      label: "Upload Memories, Photos & Albums",
      enabled: ["FAMILY_EDITOR", "FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "events_manage",
      label: "Create & Manage Events / QR Codes",
      enabled: ["FAMILY_EDITOR", "FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "memory_review",
      label: "Approve Tree Proposals, Merges & Moderate Guest Uploads",
      enabled: ["FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "member_invite",
      label: "Invite Relatives & Assign Roles",
      enabled: ["FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
    {
      id: "workspace_settings",
      label: "Manage Workspace & Privacy Settings",
      enabled: ["FAMILY_ADMIN", "FAMILY_OWNER", "FAMILY_LEGACY_STEWARD"].includes(selectedRole),
    },
  ];

  const isStewardLocked =
    member?.role?.code === "FAMILY_OWNER" || member?.role?.code === "FAMILY_LEGACY_STEWARD";

  const handleSave = async () => {
    if (!familySlug || !memberId || isStewardLocked) return;
    setLoading(true);
    setErrorMsg(null);
    setSaved(false);

    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/members/${memberId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          role: selectedRole,
          nickname: nickname.trim(),
        }),
      }
    );

    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Failed to update member role."));
      return;
    }
    setSaved(true);
    setTimeout(() => router.push(`/${familySlug}/members`), 900);
  };

  return (
    <WorkspacePermissionGuard familySlug={familySlug} required="members.manage">
      <div className="max-w-2xl mx-auto space-y-6">
        <Link
          href={`/${familySlug}/members`}
          className="inline-flex items-center text-xs font-semibold text-charcoal-700 hover:text-charcoal-900"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          {tr("Back to Member Directory")}
        </Link>

        <div className="bg-white dark:bg-[#141417] p-8 rounded-2xl border border-border shadow-card space-y-6">
          <div>
            <span className="text-[11px] uppercase font-bold tracking-widest text-gold-600">
              {tr("Access Control (RBAC)")}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-charcoal-900 mt-1">
              {member?.user?.full_name || member?.user?.email || tr("Manage Member Role")}
            </h1>
            <p className="text-xs sm:text-sm text-charcoal-700 mt-1">
              {member?.user?.email
                ? `${member.user.email} · ${tr("Select the exact role and capabilities for this relative.")}`
                : tr("Configure access levels and workspace permissions.")}
            </p>
          </div>

          {fetching && (
            <div className="py-6 flex items-center justify-center text-xs text-charcoal-600 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-gold-600" />
              <span>{tr("Loading member details...")}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {saved && (
            <div className="p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-xs flex items-center space-x-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{tr("Member role updated successfully!")}</span>
            </div>
          )}

          {!fetching && member && isStewardLocked && (
            <div className="p-4 bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] rounded-xl text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
              {tr("Owner and Legacy Steward ownership cannot be changed from member permissions. Manage generational stewardship from the Family Legacy page.")}
            </div>
          )}

          {!fetching && member && !isStewardLocked && (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal-700 mb-1.5">
                  {tr("Family Label / Kinship Note (Optional)")}
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={tr("e.g. Maternal Aunt, Elder Cousin")}
                  className="w-full px-3.5 py-2 rounded-lg border border-border dark:border-[#2D2D34] text-xs text-charcoal-900 dark:text-[#FAFAFA] bg-white dark:bg-[#1C1C22] focus:outline-none focus:ring-1 focus:ring-gold-500"
                />
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal-700">
                  {tr("Select Workspace Role")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {roles.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => setSelectedRole(r.code)}
                      className={`p-4 rounded-xl border text-left transition-all ${
                        selectedRole === r.code
                          ? "border-gold-500 bg-gold-50/50 ring-1 ring-gold-500"
                          : "border-border hover:bg-ivory-50/50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-charcoal-900">{tr(r.name)}</span>
                        {selectedRole === r.code && <Check className="w-4 h-4 text-gold-600" />}
                      </div>
                      <p className="text-[11px] text-charcoal-600 mt-1 leading-snug">{tr(r.desc)}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-border space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal-700">
                  {tr("Active Capabilities for this Role")}
                </label>
                <div className="divide-y divide-border/60 rounded-xl border border-border bg-ivory-50/30 p-2">
                  {permissionToggles.map((item) => (
                    <div key={item.id} className="py-2 px-3 flex items-center justify-between text-xs">
                      <span className="font-medium text-charcoal-800">{tr(item.label)}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          item.enabled ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {item.enabled ? tr("Granted") : tr("Restricted")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 flex justify-end space-x-3">
                <Link
                  href={`/${familySlug}/members`}
                  className="px-5 py-2.5 rounded-lg border border-border text-xs font-semibold text-charcoal-700 hover:bg-ivory-50"
                >
                  {tr("Cancel")}
                </Link>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-lg bg-gold-500 hover:bg-gold-600 text-white text-xs font-semibold shadow-xs flex items-center space-x-2 disabled:opacity-70"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{tr("Save Role Changes")}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </WorkspacePermissionGuard>
  );
}
