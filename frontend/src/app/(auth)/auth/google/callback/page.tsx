"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { clearPendingAuthNext, resolveAuthNext } from "@/services/authRedirect";
import {
  clearStoredGoogleOAuthState,
  getStoredGoogleOAuthNext,
  getStoredGoogleOAuthState,
} from "@/services/googleAuth";
import { useLanguage } from "@/contexts/LanguageContext";

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const processedRef = useRef(false);
  const { tr } = useLanguage();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const handleCallback = async () => {
      const oauthError = searchParams.get("error");
      if (oauthError) {
        clearStoredGoogleOAuthState();
        setErrorMsg(
          oauthError === "access_denied"
            ? tr("Google authentication was cancelled. Please try again if you wish to continue.")
            : `${tr("Google authentication failed:")} ${oauthError}`
        );
        return;
      }

      const code = searchParams.get("code");
      const state = searchParams.get("state");

      if (!code || !state) {
        clearStoredGoogleOAuthState();
        setErrorMsg(tr("Missing authorization parameters from Google. Please try signing in again."));
        return;
      }

      const expectedState = getStoredGoogleOAuthState();
      if (!expectedState || state !== expectedState) {
        clearStoredGoogleOAuthState();
        setErrorMsg(tr("Security verification failed for Google sign-in. Please try again."));
        return;
      }

      const redirectUri = `${window.location.origin}/auth/google/callback`;
      const res = await apiRequest("/api/v1/auth/google/callback", {
        method: "POST",
        body: JSON.stringify({
          code,
          state,
          redirect_uri: redirectUri,
        }),
      });

      const storedGoogleNext = getStoredGoogleOAuthNext();
      clearStoredGoogleOAuthState();

      if (!res.success || !res.data?.access_token) {
        setErrorMsg(
          res.error?.message ? tr(res.error.message) : tr("Failed to complete Google authentication. Please try again.")
        );
        return;
      }

      localStorage.setItem("kinkeep_access_token", res.data.access_token);
      localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
      localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      window.dispatchEvent(new Event("kinkeep-auth-changed"));

      const nextPath = storedGoogleNext || resolveAuthNext(null, res.data?.user?.email);
      if (nextPath) {
        clearPendingAuthNext();
        router.replace(nextPath);
        return;
      }

      const isSuperAdmin = Boolean(res.data?.user?.is_staff || res.data?.user?.is_superuser);
      router.push(isSuperAdmin ? "/admin/dashboard" : "/workspaces");
    };

    handleCallback();
  }, [router, searchParams]);

  return (
    <div className="bg-white dark:bg-[#141417] py-10 px-6 sm:px-9 shadow-[0_4px_24px_rgba(0,0,0,0.06)] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] text-center">
      <Link href="/" className="inline-block mb-4">
        <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Adera")}</span></span>
      </Link>

      {errorMsg ? (
        <div className="space-y-6">
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2 text-left">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>

          <div className="space-y-3">
            <Link
              href="/login"
              className="w-full py-2.5 px-4 rounded-md bg-brand hover:bg-brand-dark text-white font-medium text-sm transition-colors text-center inline-block shadow-sm"
            >
              {tr("Return to Login")}
            </Link>
            <div>
              <Link
                href="/register"
                className="text-xs font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] transition-colors"
              >
                {tr("Create Account")}
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4 py-6">
          <Loader2 className="w-8 h-8 animate-spin text-brand-ink mx-auto" />
          <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Completing Google Sign-In")}
          </h2>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
            {tr("Verifying your Google account and preparing your family workspace...")}
          </p>
        </div>
      )}
    </div>
  );
}

function GoogleCallbackFallback() {
  const { tr } = useLanguage();
  return <div className="p-12 text-center text-sm text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Signing in with Google...")}</div>;
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<GoogleCallbackFallback />}>
      <GoogleCallbackContent />
    </Suspense>
  );
}
