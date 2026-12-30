"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Building2,
  Loader2,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AdminUserDetailsPage() {
  const { tr } = useLanguage();
  const params = useParams();
  const userId = params?.userId as string;

  const [user, setUser] = useState<any>(null);
  const [viewerIsSuperuser, setViewerIsSuperuser] = useState(false);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleReason, setRoleReason] = useState("");
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState<string | null>(null);

  const loadUser = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [uRes, meRes] = await Promise.all([
      apiRequest(`/api/v1/platform-admin/users/${userId}/`),
      apiRequest(`/api/v1/auth/me`),
    ]);
    setLoading(false);

    if (meRes.success && meRes.data) {
      const meUser = meRes.data.user || meRes.data;
      setViewerIsSuperuser(Boolean(meUser?.is_superuser));
      setViewerId(meUser?.id || null);
    }

    if (uRes.success && uRes.data) {
      setUser(uRes.data);
    } else {
      setErrorMsg(tr(uRes.error?.message || "Failed to load user details."));
    }
  }, [userId]);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const handleToggleStaffRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setRoleSubmitting(true);
    setRoleFeedback(null);
    const res = await apiRequest(`/api/v1/platform-admin/users/${user.id}/role/`, {
      method: "POST",
      body: JSON.stringify({
        is_staff: !user.is_staff,
        reason: roleReason.trim(),
      }),
    });
    setRoleSubmitting(false);
    if (res.success) {
      setRoleModalOpen(false);
      setRoleReason("");
      setRoleFeedback(tr(res.message || "Platform role updated."));
      loadUser();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to update platform staff role."));
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center min-h-[45vh]">
        <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
      </div>
    );
  }

  if (errorMsg && !user) {
    return (
      <div className="p-6 md:p-10 space-y-4">
        <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]">
          <ArrowLeft className="h-4 w-4" />
          <span>{tr("Back to Users")}</span>
        </Link>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      </div>
    );
  }

  const isSuspended = user.status === "SUSPENDED";
  const workspaces: any[] = Array.isArray(user.workspaces) ? user.workspaces : [];

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Link aria-label={tr("Go back")}
          href="/admin/users"
          className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-ink">
            <span>{tr("Platform")}</span>
            <span>/</span>
            <span>{tr("Users")}</span>
            <span>/</span>
            <span className="font-mono">{String(user.id).slice(0, 8)}</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {user.full_name || user.email}
          </h1>
        </div>
      </div>

      {roleFeedback && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-4 text-xs text-[#2B5338]">
          {roleFeedback}
        </div>
      )}
      {errorMsg && (
        <div className="mt-6 max-w-4xl rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="mt-8 max-w-4xl space-y-8">
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F2ECE1] dark:border-[#242429] pb-5">
            <div>
              <p className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{user.full_name}</p>
              <p className="font-mono text-xs text-[#736B5E] dark:text-[#A1A1AA]">{user.email} · {user.id}</p>
            </div>
            <div className="flex items-center gap-2">
              {user.is_superuser ? (
                <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/40 px-3 py-1 text-xs font-semibold text-[#9C6635] dark:text-[#E4BD88]">
                  {tr("Root Superuser")}
                </span>
              ) : user.is_staff ? (
                <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 text-xs font-semibold text-brand-ink">
                  {tr("Platform Staff")}
                </span>
              ) : null}
              <span
                className={`rounded-full px-3.5 py-1 text-xs font-semibold ${
                  isSuspended
                    ? "bg-[#FDF2F2] text-[#9A3B3B]"
                    : user.status === "ACTIVE"
                    ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                {tr(user.status)}
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 text-xs">
            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Registered:")}</span>
              <p className="mt-0.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {new Date(user.created_at).toLocaleString()}
              </p>
            </div>
            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Last Sign-In:")}</span>
              <p className="mt-0.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {user.last_login_at ? new Date(user.last_login_at).toLocaleString() : tr("Never recorded")}
              </p>
            </div>
            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Email Verification:")}</span>
              <p className={`mt-0.5 font-semibold ${user.is_verified ? "text-[#3F6B4C] dark:text-[#7BC894]" : "text-amber-700"}`}>
                {user.is_verified ? `✓ ${tr("Verified")}` : tr("Pending verification")}
              </p>
            </div>
            <div>
              <span className="text-[#736B5E] dark:text-[#A1A1AA]">{tr("Phone / Preferred Language:")}</span>
              <p className="mt-0.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {user.phone_number || tr("Not provided")} · {String(user.preferred_language || "en").toUpperCase()}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[#F2ECE1] dark:border-[#242429] pt-6">
            <Link
              href={`/admin/users/${user.id}/notice`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              <Mail className="h-4 w-4" />
              <span>{tr("Send Official Notice")}</span>
            </Link>

            <Link
              href={`/admin/users/${user.id}/suspend`}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition ${
                isSuspended
                  ? "border border-[#4A7C59] bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894] hover:bg-[#D5EAD9]"
                  : "border border-[#9A3B3B]/40 bg-[#FDF2F2] text-[#9A3B3B] hover:bg-[#F9E2E2]"
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              <span>{isSuspended ? "Reactivate Account Access" : "Suspend Account Access"}</span>
            </Link>

            {viewerIsSuperuser && !user.is_superuser && user.id !== viewerId && (
              <button
                type="button"
                onClick={() => setRoleModalOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-4 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F2ECE1]"
              >
                <ShieldCheck className="h-4 w-4 text-brand-ink" />
                <span>{user.is_staff ? "Revoke Platform Staff Role" : "Grant Platform Staff Role"}</span>
              </button>
            )}
          </div>

          {roleModalOpen && (
            <form onSubmit={handleToggleStaffRole} className="mt-6 rounded-2xl border border-[#C18B58]/40 bg-[#FAF5EE] dark:bg-[#241E17] p-5 space-y-3 text-xs">
              <p className="font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Confirm Platform Privilege Change")} ({user.is_staff ? tr("Revoke is_staff") : tr("Grant is_staff")})
              </p>
              <p className="text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Only Root Superusers can alter platform administrator privileges. This action is logged in the immutable security audit trail.")}
              </p>
              <input
                type="text"
                required
                minLength={5}
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder={tr("Mandatory justification (min 5 characters)...")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3.5 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-1.5 font-semibold text-[#736B5E] dark:text-[#A1A1AA]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={roleSubmitting}
                  className="rounded-xl bg-brand px-4 py-1.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {roleSubmitting ? tr("Updating...") : tr("Confirm Role Change")}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Affiliated Family Workspaces (Metadata Only — Strictly No Private Tree/Media) */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
          <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Affiliated Family Workspaces")} ({workspaces.length})
          </h3>
          <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("Workspace membership roles only. Private genealogy trees and family memories are never exposed here.")}
          </p>

          {workspaces.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-6 text-center text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("This user is not currently a member of any Family Workspace.")}
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[#EAE3D6] dark:divide-[#242429]">
              {workspaces.map((ws) => (
                <div key={ws.family_id} className="py-3.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <Building2 className="h-4 w-4 text-brand-ink" />
                    <div>
                      <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{ws.family_name}</p>
                      <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                        slug: {ws.family_slug} · Family Role: <strong>{ws.role_name}</strong> · Membership: {tr(ws.status)}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/admin/workspaces/${ws.family_id}`}
                    className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
                  >
                    <span>{tr("Workspace Info")}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
