"use client";

import { useParams } from "next/navigation";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";

export default function BillingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";

  return (
    <WorkspacePermissionGuard familySlug={slug} required="billing">
      {children}
    </WorkspacePermissionGuard>
  );
}
