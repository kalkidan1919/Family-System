"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";

export interface SubscriptionStatusSummary {
  plan_name: string;
  plan_slug: string;
  status: string;
  is_active_subscription: boolean;
}

export interface WorkspaceAccessState {
  loading: boolean;
  familyName: string;
  roleCode: string;
  roleName: string;
  isOwner: boolean;
  canManageBilling: boolean;
  canViewMembers: boolean;
  canManageMembers: boolean;
  canManageSettings: boolean;
  permissions: string[];
  subscriptionStatus: SubscriptionStatusSummary | null;
}

const DEFAULT_ACCESS: WorkspaceAccessState = {
  loading: true,
  familyName: "",
  roleCode: "",
  roleName: "",
  isOwner: false,
  canManageBilling: false,
  canViewMembers: false,
  canManageMembers: false,
  canManageSettings: false,
  permissions: [],
  subscriptionStatus: null,
};

const WorkspaceAccessContext = createContext<WorkspaceAccessState>(DEFAULT_ACCESS);

export function WorkspaceAccessProvider({
  familySlug,
  fallbackName,
  children,
}: {
  familySlug: string;
  fallbackName: string;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<WorkspaceAccessState>({
    ...DEFAULT_ACCESS,
    familyName: fallbackName,
  });

  useEffect(() => {
    let cancelled = false;
    async function loadAccess() {
      setState((prev) => ({ ...prev, loading: true, familyName: fallbackName }));
      const res = await apiRequest<any>(`/api/v1/families/by-slug/${familySlug}`);
      if (cancelled) return;

      if (res.success && res.data) {
        const access = res.data.my_access || {};
        setState({
          loading: false,
          familyName: res.data.name || fallbackName,
          roleCode: access.role_code || "",
          roleName: access.role_name || "",
          isOwner: Boolean(access.is_owner),
          canManageBilling: Boolean(access.can_manage_billing),
          canViewMembers: Boolean(access.can_view_members),
          canManageMembers: Boolean(access.can_manage_members),
          canManageSettings: Boolean(access.can_manage_settings),
          permissions: Array.isArray(access.permissions) ? access.permissions : [],
          subscriptionStatus: res.data.subscription_status || null,
        });
      } else {
        setState({
          ...DEFAULT_ACCESS,
          loading: false,
          familyName: fallbackName,
        });
      }
    }
    loadAccess();
    return () => {
      cancelled = true;
    };
  }, [familySlug, fallbackName]);

  return (
    <WorkspaceAccessContext.Provider value={state}>
      {children}
    </WorkspaceAccessContext.Provider>
  );
}

export function useWorkspaceAccess(): WorkspaceAccessState {
  return useContext(WorkspaceAccessContext);
}
