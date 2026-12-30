"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Lock, ArrowLeft, Compass } from "lucide-react";
import { WorkspaceSidebar } from "@/components/layout/WorkspaceSidebar";
import { WorkspaceTopBar } from "@/components/layout/WorkspaceTopBar";
import { WorkspaceAccessProvider, useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { FloatingAiAssistant } from "@/components/analytics/FloatingAiAssistant";

function WorkspaceGuardShell({
  familySlug,
  title,
  children,
}: {
  familySlug: string;
  title: string;
  children: React.ReactNode;
}) {
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();

  if (!access.loading && access.accessDenied) {
    return (
      <div className="min-h-screen bg-ivory-100 dark:bg-[#0B0B0D] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] rounded-2xl p-7 text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#3A2F22] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-brand-ink" />
          </div>
          <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Private Family Workspace")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
            {tr(
              access.accessErrorMessage ||
                "Only approved family members can enter this workspace. If this family is discoverable, you can request access or redeem an invitation."
            )}
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2 justify-center">
            <Link
              href="/families"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tr("My Family Spaces")}</span>
            </Link>
            <Link
              href="/families/join"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{tr("Find or Request Access")}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="kk-app h-screen overflow-hidden flex bg-ivory-100 dark:bg-[#0B0B0D]">
      {/* Persistent Fixed / Collapsible Left Sidebar */}
      <WorkspaceSidebar familySlug={familySlug} familyName={title} />

      {/* Independently Scrollable Main Workspace Stage */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto overscroll-contain">
        <WorkspaceTopBar familySlug={familySlug} familyName={title} />
        <main className="flex-1 p-4 pb-24 sm:p-8 sm:pb-24 max-w-7xl w-full mx-auto">
          {children}
        </main>
        <FloatingAiAssistant
          mode="workspace"
          familySlug={familySlug}
          familyName={access.familyName || title}
        />
      </div>
    </div>
  );
}

export default function FamilyWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const params = useParams();
  const familySlug = (params?.familySlug as string) || "family";

  // Format title from slug as fallback before API resolves
  const title = familySlug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  return (
    <WorkspaceAccessProvider familySlug={familySlug} fallbackName={title}>
      <WorkspaceGuardShell familySlug={familySlug} title={title}>
        {children}
      </WorkspaceGuardShell>
    </WorkspaceAccessProvider>
  );
}
