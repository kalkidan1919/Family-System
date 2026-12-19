"use client";

import { useParams } from "next/navigation";
import { WorkspaceSidebar } from "@/components/layout/WorkspaceSidebar";
import { WorkspaceTopBar } from "@/components/layout/WorkspaceTopBar";
import { WorkspaceAccessProvider } from "@/contexts/WorkspaceAccessContext";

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
      <div className="h-screen overflow-hidden flex bg-ivory-100 dark:bg-[#0B0B0D]">
        {/* Persistent Fixed / Collapsible Left Sidebar */}
        <WorkspaceSidebar familySlug={familySlug} familyName={title} />

        {/* Independently Scrollable Main Workspace Stage */}
        <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto overscroll-contain">
          <WorkspaceTopBar familySlug={familySlug} familyName={title} />
          <main className="flex-1 p-6 sm:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </WorkspaceAccessProvider>
  );
}
