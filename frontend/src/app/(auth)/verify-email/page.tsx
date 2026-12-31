"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Loader2, AlertCircle, CheckCircle, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/services/api";
import {
  buildAuthLink,
  clearPendingAuthNext,
  resolveAuthNext,
  sanitizeNextPath,
  savePendingAuthNext,
} from "@/services/authRedirect";
import { clearStoredGoogleOAuthState } from "@/services/googleAuth";
import { useLanguage } from "@/contexts/LanguageContext";

function maskEmail(email: string): string {
  if (!email) return "your email";
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const name = parts[0];
  const domain = parts[1];
  const maskedName = name.length <= 2 ? name + "•••" : name[0] + "••••" + name[name.length - 1];
  return `${maskedName}@${domain}`;
}

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, tr } = useLanguage();
  const rawEmailParam = searchParams.get("email");
  const rawNextParam = searchParams.get("next");
  const safeNext = sanitizeNextPath(rawNextParam);
  const tokenParam = searchParams.get("token");
  const emailParam = rawEmailParam || "";

  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resendSuccessMsg, setResendSuccessMsg] = useState<string | null>(null);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);
  const [autoRedirectTarget, setAutoRedirectTarget] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(45);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const autoVerifyAttemptedRef = useRef(false);

  useEffect(() => {
    if (safeNext) {
      savePendingAuthNext(safeNext, rawEmailParam);
    }
  }, [safeNext, rawEmailParam]);

  useEffect(() => {
    if (!verifiedSuccess || !autoRedirectTarget) return;
    const timer = window.setTimeout(() => {
      router.replace(autoRedirectTarget);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [verifiedSuccess, autoRedirectTarget, router]);

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  const handleChange = (index: number, value: string) => {
    if (value.length > 1) {
      // Handle pasting a 6-digit code
      const pasted = value.replace(/\D/g, "").slice(0, 6).split("");
      const newOtp = [...otp];
      pasted.forEach((char, i) => {
        if (i < 6) newOtp[i] = char;
      });
      setOtp(newOtp);
      inputRefs.current[Math.min(pasted.length, 5)]?.focus();
      return;
    }

    const cleanChar = value.replace(/\D/g, "");
    const newOtp = [...otp];
    newOtp[index] = cleanChar;
    setOtp(newOtp);

    // Auto-focus next input
    if (cleanChar && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (codeToVerify?: string) => {
    const code = codeToVerify || otp.join("");
    if (!codeToVerify && code.length < 6) {
      setErrorMsg(tr("Please enter the complete 6-digit verification code."));
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setResendSuccessMsg(null);

    const payload: Record<string, string> = { token_or_code: code };
    if (rawEmailParam) {
      payload.email = rawEmailParam;
    }

    const res = await apiRequest("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setLoading(false);

    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Invalid or expired verification code."));
      return;
    }

    if (res.data?.access_token) {
      localStorage.setItem("kinkeep_access_token", res.data.access_token);
      localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
      localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
    }

    const verifiedEmail = res.data?.user?.email || rawEmailParam;
    const redirectTarget = resolveAuthNext(safeNext, verifiedEmail);
    if (redirectTarget) {
      clearPendingAuthNext();
      clearStoredGoogleOAuthState();
      setAutoRedirectTarget(redirectTarget);
    }

    setVerifiedSuccess(true);
  };

  useEffect(() => {
    if (tokenParam && !autoVerifyAttemptedRef.current) {
      autoVerifyAttemptedRef.current = true;
      handleVerify(tokenParam);
    }
  }, [tokenParam]);

  const handleResendCode = async () => {
    if (!rawEmailParam) {
      setErrorMsg(tr("Email address is missing. Please return to registration and try again."));
      return;
    }

    setResendLoading(true);
    setErrorMsg(null);
    setResendSuccessMsg(null);

    const res = await apiRequest("/api/v1/auth/verify-email/resend", {
      method: "POST",
      body: JSON.stringify({ email: rawEmailParam }),
    });

    setResendLoading(false);

    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to resend verification email. Please try again."));
      return;
    }

    setCountdown(45);
    setOtp(["", "", "", "", "", ""]);
    setResendSuccessMsg(tr(res.message || "A new verification code has been sent to your email."));
  };

  return (
    <div className="bg-white dark:bg-[#1D1814] py-10 px-6 sm:px-9 shadow-[0_4px_24px_rgba(0,0,0,0.06)] rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] text-center">
      {/* Brand Header */}
      <Link href="/" className="inline-block mb-4">
        <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#F4EDE2]">{tr("Adera")}</span></span>
      </Link>

      {/* STATE 2: SUCCESS STATE (Figma Page 17) */}
      {verifiedSuccess ? (
        <div className="space-y-6">
          <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto mb-4 border border-emerald-200 dark:border-emerald-800/50 shadow-sm">
            <CheckCircle className="w-7 h-7" />
          </div>

          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Email Verified")}
            </h2>
            <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-2 max-w-sm mx-auto font-light leading-relaxed">
              {autoRedirectTarget
                ? tr("Your email is verified! Taking you back to complete your family invitation automatically...")
                : tr("One more connection, safely kept. Your email is verified and your family's story can begin.")}
            </p>
          </div>

          <div className="inline-block py-1.5 px-4 rounded-full bg-[#F6F1E9] dark:bg-[#1C1C22] border border-[#EAE3D6] dark:border-[#34343C] text-xs font-mono text-[#5A5A5A] dark:text-[#D4D4D8]">
            {maskEmail(emailParam)}
          </div>

          <div className="space-y-3 pt-2">
            <Link
              href={autoRedirectTarget || safeNext || "/workspaces"}
              className="w-full py-2.5 px-4 rounded-md bg-brand hover:bg-brand-dark text-white font-medium text-sm transition-colors text-center inline-flex items-center justify-center gap-2 shadow-sm"
            >
              {autoRedirectTarget && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {autoRedirectTarget || safeNext ? tr("Continue to Your Invitation") : tr("Continue to Adera")}
              </span>
            </Link>
            <div>
              <Link
                href={buildAuthLink("/login", { next: autoRedirectTarget || safeNext, email: emailParam })}
                className="text-xs font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-white transition-colors"
              >
                {tr("Return to Login")}
              </Link>
            </div>
          </div>

          {/* Security Note */}
          <div className="pt-6 border-t border-[#EAE3D6] dark:border-[#242429] text-left">
            <p className="text-[11px] uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA] font-semibold mb-1">
              {tr("A LITTLE SECURITY FOR WHAT MATTERS MOST")}
            </p>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
              {tr("Never share your password or credentials with anyone. Adera will never ask for them.")}
            </p>
          </div>
        </div>
      ) : (
        /* STATE 1: ACTIVE OTP VERIFICATION (Figma Page 13) */
        <div className="space-y-6">
          {/* Envelope Icon */}
          <div className="w-14 h-14 rounded-full bg-[#F6F1E9] dark:bg-[#221C17] text-brand-ink flex items-center justify-center mx-auto mb-4 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm">
            <Mail className="w-6 h-6" />
          </div>

          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {t("auth.verifyTitle", "Verify Your Email")}
            </h2>
            <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#B9AA95] mt-2 max-w-sm mx-auto font-light leading-relaxed">
              {t("auth.verifySubtitle", "We sent a verification link and a six-digit code to")}
            </p>
            <div className="inline-block mt-2 py-1 px-3.5 rounded-full bg-[#F6F1E9] dark:bg-[#221C17] border border-[#EAE3D6] dark:border-[#342B22] text-xs font-mono text-[#2B2B2B] dark:text-[#F4EDE2]">
              {maskEmail(emailParam)}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center justify-center space-x-2 text-left">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {resendSuccessMsg && (
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-center space-x-2 text-left">
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              <span>{resendSuccessMsg}</span>
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); handleVerify(); }} className="space-y-6">
            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-3">
                {t("auth.verifyCodeLabel", "Verification Code (OTP)")}
              </label>

              {/* 6 OTP Boxes */}
              <div className="flex justify-center space-x-2 sm:space-x-2.5">
                {otp.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    data-keyboard-mode="latin"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    className="w-11 h-13 sm:w-12 sm:h-14 text-center font-bold text-xl rounded-md border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#221C17] text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent shadow-xs transition-all"
                  />
                ))}
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-md bg-brand hover:bg-brand-dark text-white font-medium text-sm shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-70"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t("auth.verifyBtn", "Verify & Continue")}</span>
            </button>
          </form>

          {/* Resend & Change Email Actions */}
          <div className="pt-2 text-xs text-[#5A5A5A] dark:text-[#B9AA95] space-y-2">
            <p>
              {countdown > 0 ? (
                <span className="text-[#6B6B6B] dark:text-[#B9AA95] font-mono">
                  {t("auth.resendCode", "Resend Code")} · 00:{countdown < 10 ? `0${countdown}` : countdown}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={resendLoading}
                  onClick={handleResendCode}
                  className="text-brand-ink hover:underline font-medium disabled:opacity-60"
                >
                  {resendLoading ? t("common.loading", "Sending...") : t("auth.resendCode", "Resend Code")}
                </button>
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function VerifyEmailFallback() {
  const { tr } = useLanguage();
  return <div className="p-12 text-center text-sm text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Loading verification...")}</div>;
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyEmailFallback />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
