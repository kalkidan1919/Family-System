"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, X, Shield } from "lucide-react";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { useLanguage } from "@/contexts/LanguageContext";

interface PermissionRow {
  key: string;
  label: string;
  description: string;
  owner: boolean;
  admin: boolean;
  editor: boolean;
  reviewer: boolean;
  viewer: boolean;
}

const RBAC_MATRIX: PermissionRow[] = [
  {
    key: "view_tree",
    label: "View Family Tree & Person Bios",
    description: "Read-only access to browse ancestry charts, stories, events, and memories.",
    owner: true,
    admin: true,
    editor: true,
    reviewer: true,
    viewer: true,
  },
  {
    key: "add_edit_persons",
    label: "Add & Edit Persons / Connections",
    description: "Create new tree nodes, edit biographical profiles, and propose or link relatives.",
    owner: true,
    admin: true,
    editor: true,
    reviewer: false,
    viewer: false,
  },
  {
    key: "record_oral_stories",
    label: "Write Stories & Timeline Milestones",
    description: "Publish oral histories, traditional recipes, and historical milestones.",
    owner: true,
    admin: true,
    editor: true,
    reviewer: false,
    viewer: false,
  },
  {
    key: "upload_photos",
    label: "Upload Memories & Create Albums",
    description: "Upload photos, documents, audio, and video to the family media vault.",
    owner: true,
    admin: true,
    editor: true,
    reviewer: false,
    viewer: false,
  },
  {
    key: "events_qr",
    label: "Create Events & QR Guest Uploads",
    description: "Create family events, covers, and scannable guest upload QR cards.",
    owner: true,
    admin: true,
    editor: true,
    reviewer: false,
    viewer: false,
  },
  {
    key: "approve_tree_changes",
    label: "Approve Tree Proposals & Moderate Guest Uploads",
    description: "Review pending relationship proposals and approve or reject guest media uploads.",
    owner: true,
    admin: true,
    editor: false,
    reviewer: true,
    viewer: false,
  },
  {
    key: "invite_members",
    label: "Invite Relatives & Manage Roles",
    description: "Send invitation emails, resend/revoke invites, and update member roles.",
    owner: true,
    admin: true,
    editor: false,
    reviewer: false,
    viewer: false,
  },
  {
    key: "settings_billing",
    label: "Manage Workspace Settings",
    description: "Update family name, privacy rules, minor masking, and language mode.",
    owner: true,
    admin: true,
    editor: false,
    reviewer: false,
    viewer: false,
  },
  {
    key: "billing_stewardship",
    label: "Subscription Billing & Legacy Stewardship",
    description: "Manage subscription payments, workspace deletion, and successor nomination.",
    owner: true,
    admin: false,
    reviewer: false,
    editor: false,
    viewer: false,
  },
];

export default function RolesPermissionsPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const renderBadge = (allowed: boolean, toneClass: string) =>
    allowed ? (
      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${toneClass}`}>
        <Check className="w-3.5 h-3.5" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gray-100 text-gray-400">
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
              className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] flex items-center mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              {tr("Back to Family Members")}
            </Link>
            <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Roles & Permissions Matrix")}
            </h1>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
              {tr("Enforced workspace capabilities by role. To change someone's role, select Change role on a member in the Members directory.")}
            </p>
          </div>

          <Link
            href={`/${slug}/members`}
            className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{tr("Manage Member Roles")}</span>
          </Link>
        </div>

        <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#EAE3D6] dark:border-[#242429] bg-[#F6F1E9]/60 text-[11px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA]">
                  <th className="py-4 px-6 font-semibold w-1/3">{tr("Capability")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Owner / Steward")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Admin")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Editor")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Reviewer")}</th>
                  <th className="py-4 px-4 font-semibold text-center">{tr("Viewer")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F6F1E9] dark:divide-[#242429]">
                {RBAC_MATRIX.map((p) => (
                  <tr key={p.key} className="hover:bg-[#F6F1E9]/30 transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(p.label)}</p>
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] font-light mt-0.5">{tr(p.description)}</p>
                    </td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.owner, "bg-purple-100 text-purple-800")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.admin, "bg-blue-100 text-blue-800")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.editor, "bg-emerald-100 text-emerald-800")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.reviewer, "bg-amber-100 text-amber-800")}</td>
                    <td className="py-3.5 px-4 text-center">{renderBadge(p.viewer, "bg-gray-200 text-gray-800")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </WorkspacePermissionGuard>
  );
}
