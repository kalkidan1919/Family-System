"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ShieldAlert, CheckCircle2, Loader2, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AccountSuspensionPage() {
  const { tr } = useLanguage();
  const router = useRouter();
  const params = useParams();
  const userId = params?.userId as string;

  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState("Suspected security anomaly or policy review");
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadUser() {
      setLoading(true);
      const res = await apiRequest(`/api/v1/platform-admin/users/${userId}/`);
      setLoading(false);
      if (res.success && res.data) {
        setUser(res.data);
      } else {
        setErrorMsg(tr(res.error?.message || "Failed to load user."));
      }
    }
    loadUser();
  }, [userId]);

  const isSuspended = user?.status === "SUSPENDED";

  const handleAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || !user) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    const endpoint = isSuspended
      ? `/api/v1/platform-admin/users/${userId}/activate/`
      : `/api/v1/platform-admin/users/${userId}/suspend/`;

    const res = await apiRequest(endpoint, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    setIsSubmitting(false);

    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Operation failed."));
      return;
    }

    setSuccessMsg(tr(res.message || "User status updated."));
    setTimeout(() => {
      router.push(`/admin/users/${userId}`);
    }, 1200);
  };

  if (loading) {
    return (
      <div className="p-10 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Link aria-label={tr("Go back")}
          href={`/admin/users/${userId}`}
          className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-ink">
            {tr("Security & Access Controls")}
          </p>
          <h1 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {isSuspended ? tr("Restore Account Access") : tr("Suspend Account Access")}
          </h1>
        </div>
      </div>

      <div className="mt-8 max-w-xl">
        {errorMsg && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{successMsg}</h2>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Audit log recorded. Returning to user profile...")}</p>
          </div>
        ) : user ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink">
              <ShieldAlert className="h-6 w-6" />
            </div>

            <h2 className="mt-4 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {isSuspended ? `${tr("Reactivate")} ${user.full_name}?` : `${tr("Suspend")} ${user.full_name}?`}
            </h2>
            <p className="mt-1 text-xs font-mono text-[#736B5E] dark:text-[#A1A1AA]">{user.email}</p>

            <p className="mt-3 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
              {isSuspended
                ? tr("This account will regain authentication access immediately. Existing family memberships and subscriptions remain unchanged.")
                : tr("All active sessions for this user will be revoked immediately and sign-in will be blocked until reactivated. Family data is preserved.")}
            </p>

            <form onSubmit={handleAction} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Audit Reason")}
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] dark:border-[#34343C]"
                />
                <span>
                  {tr("I confirm I want to")}{" "}
                  {isSuspended ? tr("reactivate") : tr("suspend")}{" "}
                  <strong>{user.email}</strong>{" "}
                  {tr("and record this in the platform audit log.")}
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-4">
                <Link
                  href={`/admin/users/${userId}`}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Cancel")}
                </Link>
                <button
                  type="submit"
                  disabled={!confirmed || isSubmitting}
                  className={`rounded-xl px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                    isSuspended ? "bg-[#4A7C59] hover:bg-[#3B6448]" : "bg-[#9A3B3B] hover:bg-[#7F2E2E]"
                  }`}
                >
                  {isSubmitting
                    ? "Processing..."
                    : isSuspended
                    ? "Confirm Reactivation"
                    : "Confirm Suspension"}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
