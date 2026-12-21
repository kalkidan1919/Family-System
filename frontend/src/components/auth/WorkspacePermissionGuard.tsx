"use client";

import Link from "next/link";
import { ShieldAlert, Loader2, ArrowLeft } from "lucide-react";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

type RequiredCapability =
  | "billing"
  | "members.view"
  | "members.manage"
  | "settings.manage"
  | "owner";

interface WorkspacePermissionGuardProps {
  familySlug: string;
  required: RequiredCapability;
  children: React.ReactNode;
}

const DENIED_COPY: Record<RequiredCapability, { title: string; description: string }> = {
  billing: {
    title: "Subscription Management Restricted",
    description:
      "Only the Family Owner or an authorized billing administrator can view billing records, manage plans, or modify payments for this Family Space.",
  },
  "members.view": {
    title: "Member Directory Restricted",
    description:
      "You do not currently have permission to view the member directory for this Family Space.",
  },
  "members.manage": {
    title: "Member Management Restricted",
    description:
      "Only Family Owners and authorized administrators can invite members or modify workspace roles and permissions.",
  },
  "settings.manage": {
    title: "Workspace Settings Restricted",
    description:
      "Only Family Owners and authorized administrators can update settings for this Family Space.",
  },
  owner: {
    title: "Family Owner Access Required",
    description:
      "This action is restricted strictly to the Family Owner of this workspace.",
  },
};

export function WorkspacePermissionGuard({
  familySlug,
  required,
  children,
}: WorkspacePermissionGuardProps) {
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();

  if (access.loading) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center text-center p-6">
        <Loader2 className="w-7 h-7 animate-spin text-[#C18B58] mb-3" />
        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Verifying workspace permissions...")}</p>
      </div>
    );
  }

  const allowed =
    required === "billing"
      ? access.canManageBilling
      : required === "members.view"
      ? access.canViewMembers
      : required === "members.manage"
      ? access.canManageMembers
      : required === "settings.manage"
      ? access.canManageSettings
      : access.isOwner;

  if (!allowed) {
    const copy = DENIED_COPY[required];
    return (
      <div className="max-w-lg mx-auto my-12 bg-white dark:bg-[#141417] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] p-8 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-full bg-[#F6F1E9] dark:bg-[#241E17] text-[#C18B58] flex items-center justify-center mx-auto border border-[#EAE3D6] dark:border-[#3A2F22]">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(copy.title)}</h2>
        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">{tr(copy.description)}</p>
        <div className="pt-2">
          <Link
            href={`/${familySlug}/dashboard`}
            className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold transition-colors space-x-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tr("Return to Dashboard")}</span>
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
