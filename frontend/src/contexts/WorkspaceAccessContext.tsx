"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/services/api";

export interface SubscriptionStatusSummary {
  plan_name: string;
  plan_slug: string;
  status: string;
  is_active_subscription: boolean;
}

export interface WorkspaceAccessState {
  loading: boolean;
  accessDenied: boolean;
  accessErrorCode: string;
  accessErrorMessage: string;
  familyName: string;
  coverImageUrl: string;
  roleCode: string;
  roleName: string;
  isOwner: boolean;
  isSteward: boolean;
  isOriginalFounder: boolean;
  canViewDashboard: boolean;
  canManageBilling: boolean;
  canViewMembers: boolean;
  canManageMembers: boolean;
  canManageSettings: boolean;
  canManageLegacy: boolean;
  languageMode: "AMHARIC_ENGLISH" | "ENGLISH_ONLY" | "AMHARIC_ONLY";
  permissions: string[];
  subscriptionStatus: SubscriptionStatusSummary | null;
  refreshAccess: () => void;
}

const DEFAULT_ACCESS: WorkspaceAccessState = {
  loading: true,
  accessDenied: false,
  accessErrorCode: "",
  accessErrorMessage: "",
  familyName: "",
  coverImageUrl: "",
  roleCode: "",
  roleName: "",
  isOwner: false,
  isSteward: false,
  isOriginalFounder: false,
  canViewDashboard: false,
  canManageBilling: false,
  canViewMembers: false,
  canManageMembers: false,
  canManageSettings: false,
  canManageLegacy: false,
  languageMode: "AMHARIC_ENGLISH",
  permissions: [],
  subscriptionStatus: null,
  refreshAccess: () => {},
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
  const [reloadTick, setReloadTick] = useState(0);
  const refreshAccess = useCallback(() => setReloadTick((t) => t + 1), []);

  const [state, setState] = useState<Omit<WorkspaceAccessState, "refreshAccess">>({
    ...DEFAULT_ACCESS,
    familyName: fallbackName,
  });

  useEffect(() => {
    let cancelled = false;
    async function loadAccess() {
      setState((prev) => ({
        ...prev,
        // Keep existing UI visible during background refreshAccess() calls to prevent sidebar/guard flicker
        loading: prev.familyName === fallbackName && !prev.roleCode ? true : prev.loading,
        familyName: prev.familyName || fallbackName,
      }));
      const res = await apiRequest<any>(`/api/v1/families/by-slug/${familySlug}`);
      if (cancelled) return;

      if (res.success && res.data) {
        const access = res.data.my_access || {};
        setState({
          loading: false,
          accessDenied: false,
          accessErrorCode: "",
          accessErrorMessage: "",
          familyName: res.data.name || fallbackName,
          coverImageUrl: res.data.cover_image_url || "",
          roleCode: access.role_code || "",
          roleName: access.role_name || "",
          isOwner: Boolean(access.is_owner),
          isSteward: Boolean(access.is_steward || access.is_owner),
          isOriginalFounder: Boolean(access.is_original_founder),
          canViewDashboard: Boolean(access.can_view_dashboard || access.is_steward || access.is_owner),
          canManageBilling: Boolean(access.can_manage_billing),
          canViewMembers: Boolean(access.can_view_members),
          canManageMembers: Boolean(access.can_manage_members),
          canManageSettings: Boolean(access.can_manage_settings),
          canManageLegacy: Boolean(access.can_manage_legacy),
          languageMode:
            access.language_mode === "ENGLISH_ONLY" || access.language_mode === "AMHARIC_ONLY"
              ? access.language_mode
              : "AMHARIC_ENGLISH",
          permissions: Array.isArray(access.permissions) ? access.permissions : [],
          subscriptionStatus: res.data.subscription_status || null,
        });
      } else {
        setState({
          ...DEFAULT_ACCESS,
          loading: false,
          accessDenied: true,
          accessErrorCode: res.error?.code || "ACCESS_DENIED",
          accessErrorMessage: res.error?.message || "You do not have access to this family workspace.",
          familyName: fallbackName,
        });
      }
    }
    loadAccess();
    return () => {
      cancelled = true;
    };
  }, [familySlug, fallbackName, reloadTick]);

  return (
    <WorkspaceAccessContext.Provider value={{ ...state, refreshAccess }}>
      {children}
    </WorkspaceAccessContext.Provider>
  );
}

export function useWorkspaceAccess(): WorkspaceAccessState {
  return useContext(WorkspaceAccessContext);
}
