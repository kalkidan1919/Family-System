"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ShieldCheck, Users, CheckCircle, ArrowRight, AlertCircle, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";

interface InvitationData {
  id: string;
  email?: string;
  invitee_name?: string;
  family_name: string;
  origin_city?: string;
  origin_country?: string;
  role_name: string;
  inviter_name: string;
  kinship_relation?: string;
  kinship_focal_person_name?: string;
  personal_message?: string;
  status: string;
  expires_at: string;
  has_account?: boolean;
}

export default function AcceptInvitationPage() {
  const params = useParams();
  const router = useRouter();
  const { tr } = useLanguage();
  const token = params?.token as string;

  const [inspectLoading, setInspectLoading] = useState(true);
  const [invitation, setInvitation] = useState<InvitationData | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [signedInEmail, setSignedInEmail] = useState("");
  const [emailMismatch, setEmailMismatch] = useState(false);

  const [actionLoading, setActionLoading] = useState(false);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const storedUser = JSON.parse(localStorage.getItem("kinkeep_user") || "{}");
        if (storedUser?.email) {
          setSignedInEmail(String(storedUser.email));
        }
      } catch {
        setSignedInEmail("");
      }
    }
  }, []);

  useEffect(() => {
    async function inspect() {
      if (!token) return;
      setInspectLoading(true);
      const res = await apiRequest<InvitationData>(`/api/v1/invitations/${token}`);
      if (res.success && res.data) {
        setInvitation(res.data);
      } else {
        setErrorMessage(tr(res.error?.message || "This invitation link is invalid or has expired."));
      }
      setInspectLoading(false);
    }
    inspect();
  }, [token]);

  const handleSwitchAccount = async () => {
    setActionLoading(true);
    try {
      const refreshToken = typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : null;
      await apiRequest("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      });
    } catch {
      // Ignore logout errors if token already expired
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("kinkeep_access_token");
      localStorage.removeItem("kinkeep_refresh_token");
      localStorage.removeItem("kinkeep_user");
    }
    setActionLoading(false);
    router.push(`/login?next=/invitations/${token}`);
  };

  const buildAuthQuery = () => {
    const params = new URLSearchParams({ next: `/invitations/${token}` });
    if (invitation?.email) {
      params.set("email", invitation.email);
    }
    return params.toString();
  };

  const handleAccept = async () => {
    if (!signedInEmail && invitation?.has_account === false) {
      router.push(`/register?${buildAuthQuery()}`);
      return;
    }

    setActionLoading(true);
    setErrorMessage("");
    setEmailMismatch(false);

    const res = await apiRequest<{ family_slug: string; family_name: string }>(
      `/api/v1/invitations/${token}/accept`,
      { method: "POST" }
    );

    setActionLoading(false);

    if (res.success && res.data) {
      router.push(`/${res.data.family_slug}/dashboard`);
    } else {
      if (
        res.error?.code === "UNAUTHORIZED" ||
        res.error?.code === "NOT_AUTHENTICATED" ||
        res.error?.code === "AUTHENTICATION_FAILED"
      ) {
        const targetRoute = invitation?.has_account === false ? "/register" : "/login";
        router.push(`${targetRoute}?${buildAuthQuery()}`);
      } else if (res.error?.code === "INVITATION_EMAIL_MISMATCH") {
        setEmailMismatch(true);
        setErrorMessage(
          tr(
            res.error?.message ||
              "You are signed in with a different email than the invited recipient."
          )
        );
      } else {
        setErrorMessage(tr(res.error?.message || "Failed to accept invitation."));
      }
    }
  };

  const handleDecline = async () => {
    setActionLoading(true);
    const res = await apiRequest(`/api/v1/invitations/${token}/decline`, {
      method: "POST",
    });
    setActionLoading(false);
    setDeclined(true);
  };

  if (declined) {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col justify-center items-center p-6 text-center">
        <div className="bg-white dark:bg-[#141417] p-8 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] max-w-md w-full shadow-sm space-y-4">
          <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Invitation Declined")}</h2>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
            {tr("You have declined the invitation to join")} {invitation?.family_name || tr("the family space")}. {tr("No membership was created.")}
          </p>
          <Link
            href="/families"
            className="inline-block mt-4 text-xs font-semibold text-[#C18B58] hover:underline"
          >
            {tr("Return to Family Spaces")} &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (inspectLoading) {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-8 h-8 text-[#C18B58] animate-spin mb-3" />
        <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Validating family invitation...")}</p>
      </div>
    );
  }

  if (errorMessage && !invitation) {
    return (
      <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col justify-center items-center p-6 text-center">
        <div className="bg-white dark:bg-[#141417] p-8 rounded-2xl border border-red-200 max-w-md w-full shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Invitation Unavailable")}</h2>
          <p className="text-xs text-red-600 font-light">
            {errorMessage}
          </p>
          <Link
            href="/families"
            className="inline-block mt-4 text-xs font-semibold text-[#C18B58] hover:underline"
          >
            {tr("Return to Family Spaces")} &rarr;
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      {/* Header */}
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-6 sm:px-10 flex items-center justify-between">
        <Link href="/" className="flex items-center">
          <span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">KinKeep</span>
        </Link>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link href="/families" className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]">
            {tr("Return to Family Spaces")}
          </Link>
        </div>
      </header>

      {/* Main Preview Container (Figma Page 50) */}
      <main className="flex-1 max-w-xl w-full mx-auto px-6 py-12 flex flex-col justify-center">
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 sm:p-10 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-6">
          <div className="text-center">
            <span className="text-[10px] uppercase tracking-widest px-2.5 py-1 rounded bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold border border-[#EAE3D6] dark:border-[#242429]">
              {tr("INVITATION PREVIEW")}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-4">
              {tr("You've Been Invited to Join This Family")}
            </h1>
            <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-2 font-light">
              {tr("A place for your roots, your people, and the stories you share.")}
            </p>
          </div>

          {(errorMessage ||
            (signedInEmail &&
              invitation?.email &&
              signedInEmail.toLowerCase() !== invitation.email.toLowerCase())) && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-2">
              <p>
                {errorMessage ||
                  `${tr("You are signed in with a different email than the invited recipient.")} (${signedInEmail} vs ${invitation?.email})`}
              </p>
              {(emailMismatch ||
                (signedInEmail &&
                  invitation?.email &&
                  signedInEmail.toLowerCase() !== invitation.email.toLowerCase())) && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  disabled={actionLoading}
                  className="font-semibold text-[#C18B58] hover:underline"
                >
                  {tr("Switch Account & Sign In as")} {invitation?.email} &rarr;
                </button>
              )}
            </div>
          )}

          {/* Family Box */}
          <div className="p-5 rounded-xl bg-[#F6F1E9]/70 border border-[#EAE3D6] dark:border-[#242429] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-[#C18B58] font-bold">
                {tr("PRIVATE FAMILY SPACE")}
              </span>
              <span className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
                {[invitation?.origin_city, invitation?.origin_country].filter(Boolean).join(", ") || "Ethiopia"}
              </span>
            </div>
            <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {invitation?.family_name}
            </h3>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
              {tr("Invited by")} <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{invitation?.inviter_name || tr("Family Administrator")}</span>
            </p>

            {/* Note from inviter */}
            {invitation?.personal_message && (
              <div className="pt-3 border-t border-[#EAE3D6] dark:border-[#242429]">
                <p className="text-[10px] uppercase tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold mb-1">
                  {tr("INVITATION NOTE")}
                </p>
                <p className="text-xs font-serif italic text-[#343434] leading-relaxed">
                  &ldquo;{invitation.personal_message}&rdquo;
                </p>
              </div>
            )}
          </div>

          {/* Role & Relationship details */}
          <div className="space-y-2 text-xs">
            {invitation?.email && (
              <div className="flex justify-between py-2 border-b border-[#F6F1E9] dark:border-[#242429]">
                <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Invited Email")}</span>
                <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{invitation.email}</span>
              </div>
            )}
            {invitation?.kinship_relation && (
              <div className="flex justify-between py-2 border-b border-[#F6F1E9] dark:border-[#242429]">
                <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Kinship Relation")}</span>
                <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {invitation.kinship_relation}
                  {invitation.kinship_focal_person_name
                    ? ` (${tr("relative to")} ${invitation.kinship_focal_person_name})`
                    : ""}
                </span>
              </div>
            )}
            <div className="flex justify-between py-2 border-b border-[#F6F1E9] dark:border-[#242429]">
              <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Assigned Role")}</span>
              <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(invitation?.role_name || "")}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#F6F1E9] dark:border-[#242429]">
              <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Valid Until")}</span>
              <span className="text-[#2B2B2B] dark:text-[#FAFAFA]">
                {invitation?.expires_at ? new Date(invitation.expires_at).toLocaleDateString() : tr("Active")}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 space-y-3">
            {!signedInEmail && invitation?.has_account === false && (
              <div className="p-3 rounded-lg bg-[#F6F1E9] dark:bg-[#0B0B0D] border border-[#EAE3D6] dark:border-[#242429] text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                {tr("No KinKeep account exists for")}{" "}
                <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{invitation.email}</span>.{" "}
                {tr("Create your account (choose your own password or continue with Google) to join")}{" "}
                <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{invitation.family_name}</span>.
              </div>
            )}
            <button
              onClick={handleAccept}
              disabled={actionLoading}
              className="w-full py-3 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {actionLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-white" />
              ) : (
                <>
                  <span>
                    {!signedInEmail && invitation?.has_account === false
                      ? tr("Create Account & Join Space")
                      : tr("Accept Invitation & Join Space")}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
            <button
              onClick={handleDecline}
              disabled={actionLoading}
              className="w-full py-2.5 px-4 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-red-600 text-xs font-medium transition-colors disabled:opacity-50"
            >
              {tr("Decline Invitation")}
            </button>
            {!signedInEmail && invitation?.has_account === false && (
              <p className="text-center text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] pt-1">
                {tr("Already registered?")}{" "}
                <Link
                  href={`/login?${buildAuthQuery()}`}
                  className="font-semibold text-[#C18B58] hover:underline"
                >
                  {tr("Sign In Instead")}
                </Link>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
