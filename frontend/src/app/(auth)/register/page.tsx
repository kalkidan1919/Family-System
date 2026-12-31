"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, AlertCircle, Check, X, Eye, EyeOff } from "lucide-react";
import { apiRequest } from "@/services/api";
import {
  buildAuthLink,
  clearPendingAuthNext,
  resolveAuthNext,
  sanitizeNextPath,
  savePendingAuthNext,
} from "@/services/authRedirect";
import { startGoogleOAuth } from "@/services/googleAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { PasswordRequirements } from "@/components/common/PasswordRequirements";

export default function RegisterPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [registrationsDisabled, setRegistrationsDisabled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const emailParam = params.get("email");
    if (emailParam) {
      setEmail((prev) => prev || emailParam);
    }
    const nameParam = params.get("name");
    if (nameParam) {
      setFullName((prev) => prev || nameParam);
    }
    const safeNext = sanitizeNextPath(params.get("next"));
    if (safeNext) {
      setNextPath(safeNext);
      savePendingAuthNext(safeNext, emailParam);
    } else {
      const pending = resolveAuthNext(null, emailParam);
      if (pending) setNextPath(pending);
    }
    apiRequest("/api/v1/platform-admin/status/").then((res) => {
      if (res.success && res.data && res.data.allow_registrations === false) {
        setRegistrationsDisabled(true);
        setErrorMsg(
          tr("New user registration is currently disabled by platform administration. Existing members can still sign in.")
        );
      }
    });
  }, []);

  // Live Password Criteria (Figma Page 2 & 25)
  const hasMinLen = password.length >= 12;
  const hasUpperLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const strengthCount = [hasMinLen, hasUpperLower, hasNumber, hasSymbol].filter(Boolean).length;
  const strengthLabel = 
    password.length === 0 ? tr("Not entered") :
    strengthCount <= 2 ? tr("Weak") :
    strengthCount === 3 ? tr("Good") : tr("Strong");

  const strengthColor =
    password.length === 0 ? "bg-[#EAE3D6]" :
    strengthCount <= 2 ? "bg-amber-500" :
    strengthCount === 3 ? "bg-blue-500" : "bg-emerald-600";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg(t("auth.valPasswordsMismatch", "Passwords do not match. Please re-enter your password."));
      return;
    }
    if (!agreeTerms) {
      setErrorMsg(tr("Please accept the Terms of Service and Privacy Policy to continue."));
      return;
    }

    setLoading(true);

    const res = await apiRequest("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({
        full_name: fullName,
        email,
        password,
        confirm_password: confirmPassword,
      }),
    });

    setLoading(false);

    if (!res.success) {
      const details = res.error?.details;
      let detailMessage: string | null = null;
      if (details && typeof details === "object") {
        const firstVal = Object.values(details)[0];
        if (Array.isArray(firstVal) && firstVal.length > 0) {
          detailMessage = String(firstVal[0]);
        } else if (typeof firstVal === "string") {
          detailMessage = firstVal;
        }
      }
      setErrorMsg(tr(detailMessage || res.error?.message || "Registration failed. This email may already be in use."));
      return;
    }

    const effectiveNext = resolveAuthNext(nextPath, email);
    if (effectiveNext) {
      savePendingAuthNext(effectiveNext, email);
    }

    if (res.data?.access_token) {
      localStorage.setItem("kinkeep_access_token", res.data.access_token);
      localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
      localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
      const targetNext = resolveAuthNext(effectiveNext, res.data?.user?.email || email);
      if (targetNext) {
        clearPendingAuthNext();
        router.replace(targetNext);
        return;
      }
      router.push("/workspaces");
      return;
    }

    // Redirect to Email Verification page carrying the invitation destination
    router.push(buildAuthLink("/verify-email", { email, next: effectiveNext }));
  };

  const handleGoogleRegister = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    const effectiveNext = resolveAuthNext(nextPath, email);
    const err = await startGoogleOAuth("register", effectiveNext);
    if (err) {
      setGoogleLoading(false);
      setErrorMsg(err);
    }
  };

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="bg-white dark:bg-[#1D1814] py-8 px-6 sm:px-9 shadow-[0_14px_44px_rgba(24,23,22,0.08)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.48)] rounded-3xl border border-[#EAE3D6] dark:border-[#342B22]"
    >
      {/* Header */}
      <div className="text-center mb-6">
        <Link href="/" className="inline-block lg:hidden mb-3">
          <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#F4EDE2]">{tr("Adera")}</span></span>
        </Link>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
          {t("auth.createTitle", "Create Your Account")}
        </h2>
        <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#B9AA95] mt-1 font-light">
          {t("auth.createSubtitle", "Start preserving your family's stories, tree, and traditions.")}
        </p>
      </div>

      <p className="text-[12px] text-[#6B6B6B] dark:text-[#B9AA95] mb-4">
        {tr("All fields marked * are required.")}
      </p>

      {errorMsg && (
        <div className="mb-5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Full Name */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.fullNameLabel", "Full Name")} <span className="text-brand-ink">*</span>
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t("auth.fullNamePlaceholder", "Abebe Bikila")}
            className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent bg-white dark:bg-[#221C17] transition-all"
          />
        </div>

        {/* Email */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.emailLabel", "Email Address")} <span className="text-brand-ink">*</span>
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("auth.emailPlaceholder", "you@example.com")}
            className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent bg-white dark:bg-[#221C17] transition-all"
          />
        </div>

        {/* Password */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.passwordLabel", "Password")} <span className="text-brand-ink">*</span>
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-3.5 pr-10 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent bg-white dark:bg-[#221C17] transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t("auth.hide", "Hide password") : t("auth.show", "Show password")}
              aria-pressed={showPassword}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <PasswordRequirements password={password} />
        </div>

        {/* Confirm Password */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.confirmPasswordLabel", "Confirm Password")} <span className="text-brand-ink">*</span>
          </label>
          <div className="relative">
            <input
              type={showConfirm ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-3.5 pr-10 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent bg-white dark:bg-[#221C17] transition-all"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(!showConfirm)}
              aria-label={showConfirm ? t("auth.hide", "Hide password") : t("auth.show", "Show password")}
              aria-pressed={showConfirm}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Terms Checkbox */}
        <div className="flex items-start space-x-2 pt-1">
          <input
            id="terms"
            type="checkbox"
            checked={agreeTerms}
            onChange={(e) => setAgreeTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] text-brand-ink focus:ring-[#C18B58]"
          />
          <label htmlFor="terms" className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] leading-normal font-light">
            {tr("I agree to the")}{" "}
            <Link href="/terms" className="text-[#2B2B2B] dark:text-[#F4EDE2] underline hover:text-brand-ink">
              {t("pub.terms", "Terms of Service")}
            </Link>{" "}
            {tr("and")}{" "}
            <Link href="/privacy" className="text-[#2B2B2B] dark:text-[#F4EDE2] underline hover:text-brand-ink">
              {t("pub.privacy", "Privacy Policy")}
            </Link>.
          </label>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading || registrationsDisabled}
          className="w-full py-2.5 px-4 rounded-md bg-brand hover:bg-brand-dark text-white font-medium text-sm shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-50 mt-2"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{registrationsDisabled ? tr("Registrations Temporarily Closed") : tr("Create account")}</span>
        </button>

        {/* Divider */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#EAE3D6] dark:border-[#342B22]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white dark:bg-[#1D1814] px-3 text-[#6B6B6B] dark:text-[#B9AA95]">
              {t("auth.orEmail", "or sign up with")}
            </span>
          </div>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          disabled={loading || googleLoading || registrationsDisabled}
          onClick={handleGoogleRegister}
          className="w-full py-2.5 px-4 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-medium hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors flex items-center justify-center space-x-2.5 disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>{t("auth.continueGoogle", "Continue with Google")}</span>
        </button>

        {/* Footer Link */}
        <div className="pt-4 text-center">
          <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95]">
            {t("auth.haveAccount", "Already have an account?")}{" "}
            <Link
              href={buildAuthLink("/login", { next: nextPath, email })}
              className="font-medium text-brand-ink hover:underline"
            >
              {t("common.signIn", "Sign In")}
            </Link>
          </p>
        </div>
      </form>
    </motion.div>
  );
}
