"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, AlertCircle, Check, X, Eye, EyeOff } from "lucide-react";
import { apiRequest } from "@/services/api";
import { startGoogleOAuth } from "@/services/googleAuth";
import { useLanguage } from "@/contexts/LanguageContext";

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
    const nextParam = params.get("next");
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.startsWith("/\\")) {
      setNextPath(nextParam);
    }
    const emailParam = params.get("email");
    if (emailParam) {
      setEmail((prev) => prev || emailParam);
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

    // Redirect to Email Verification page
    const nextQuery = nextPath ? `&next=${encodeURIComponent(nextPath)}` : "";
    router.push(`/verify-email?email=${encodeURIComponent(email)}${nextQuery}`);
  };

  const handleGoogleRegister = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    const err = await startGoogleOAuth("register", nextPath);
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
          <span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#F4EDE2]">KinKeep</span>
        </Link>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
          {t("auth.createTitle", "Create Your Account")}
        </h2>
        <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#B9AA95] mt-1 font-light">
          {t("auth.createSubtitle", "Start preserving your family's stories, tree, and traditions.")}
        </p>
      </div>

      <p className="text-[11px] text-[#7A7A7A] dark:text-[#B9AA95] mb-4">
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
            {t("auth.fullNameLabel", "Full Name")} <span className="text-[#C18B58]">*</span>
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
            {t("auth.emailLabel", "Email Address")} <span className="text-[#C18B58]">*</span>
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
            {t("auth.passwordLabel", "Password")} <span className="text-[#C18B58]">*</span>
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
          <p className="text-[11px] text-[#7A7A7A] mt-1">
            {tr("Use 12+ characters, including a number and symbol.")}
          </p>

          {/* Password Strength Checklist (Figma Style) */}
          {password.length > 0 && (
            <div className="mt-3 p-3 bg-[#F6F1E9]/80 rounded-md border border-[#EAE3D6] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#5A5A5A]">{tr("Password strength:")}</span>
                <span className="font-medium text-[#2B2B2B]">{strengthLabel}</span>
              </div>
              <div className="w-full h-1.5 bg-[#EAE3D6] rounded-full overflow-hidden">
                <div
                  className={`h-full ${strengthColor} transition-all duration-300`}
                  style={{ width: `${(strengthCount / 4) * 100}%` }}
                />
              </div>
              <p className="text-[10px] uppercase tracking-wider text-[#7A7A7A] font-semibold pt-1">
                {tr("YOUR PASSWORD MUST INCLUDE")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-[#5A5A5A]">
                <div className="flex items-center space-x-1.5">
                  {hasMinLen ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-1.5 h-1.5 rounded-full bg-[#9A9A9A] ml-1 mr-1" />}
                  <span>{tr("At least 12 characters")}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  {hasUpperLower ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-1.5 h-1.5 rounded-full bg-[#9A9A9A] ml-1 mr-1" />}
                  <span>{tr("Upper & lowercase")}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  {hasNumber ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-1.5 h-1.5 rounded-full bg-[#9A9A9A] ml-1 mr-1" />}
                  <span>{tr("At least one number")}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  {hasSymbol ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-1.5 h-1.5 rounded-full bg-[#9A9A9A] ml-1 mr-1" />}
                  <span>{tr("At least one symbol")}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Confirm Password */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.confirmPasswordLabel", "Confirm Password")} <span className="text-[#C18B58]">*</span>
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
            className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
          />
          <label htmlFor="terms" className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] leading-normal font-light">
            {tr("I agree to the")}{" "}
            <Link href="/terms" className="text-[#2B2B2B] dark:text-[#F4EDE2] underline hover:text-[#C18B58]">
              {t("pub.terms", "Terms of Service")}
            </Link>{" "}
            {tr("and")}{" "}
            <Link href="/privacy" className="text-[#2B2B2B] dark:text-[#F4EDE2] underline hover:text-[#C18B58]">
              {t("pub.privacy", "Privacy Policy")}
            </Link>.
          </label>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading || registrationsDisabled}
          className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-medium text-sm shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-50 mt-2"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{registrationsDisabled ? "Registrations Temporarily Closed" : t("auth.createAccount", "Create Account")}</span>
        </button>

        {/* Divider */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#EAE3D6] dark:border-[#342B22]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white dark:bg-[#1D1814] px-3 text-[#7A7A7A] dark:text-[#B9AA95]">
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
              href={
                nextPath || email
                  ? `/login?${new URLSearchParams({
                      ...(nextPath ? { next: nextPath } : {}),
                      ...(email ? { email } : {}),
                    }).toString()}`
                  : "/login"
              }
              className="font-medium text-[#C18B58] hover:underline"
            >
              {t("common.signIn", "Sign In")}
            </Link>
          </p>
        </div>
      </form>
    </motion.div>
  );
}
