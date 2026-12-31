"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, AlertCircle, Eye, EyeOff, Mail, Lock, ArrowRight, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/services/api";
import {
  buildAuthLink,
  clearPendingAuthNext,
  resolveAuthNext,
  sanitizeNextPath,
  savePendingAuthNext,
} from "@/services/authRedirect";
import { startGoogleOAuth } from "@/services/googleAuth";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

export default function LoginPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const emailParam = params.get("email");
    if (emailParam) {
      setEmail((prev) => prev || emailParam);
    }
    const safeNext = sanitizeNextPath(params.get("next"));
    if (safeNext) {
      setNextPath(safeNext);
      savePendingAuthNext(safeNext, emailParam);
    } else {
      const pending = resolveAuthNext(null, emailParam);
      if (pending) setNextPath(pending);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    const effectiveNext = resolveAuthNext(nextPath, email);
    if (effectiveNext) {
      savePendingAuthNext(effectiveNext, email);
    }

    const res = twoFactorChallenge
      ? await apiRequest("/api/v1/auth/2fa/verify", {
          method: "POST",
          body: JSON.stringify({ challenge_token: twoFactorChallenge, code: totpCode.trim() }),
        })
      : await apiRequest("/api/v1/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password, remember_me: rememberMe }),
        });

    setLoading(false);

    if (!res.success) {
      if (res.error?.code === "EMAIL_NOT_VERIFIED") {
        router.push(buildAuthLink("/verify-email", { email, next: effectiveNext }));
        return;
      }
      setErrorMsg(tr(res.error?.message || "Incorrect email or password. Please try again."));
      return;
    }

    if (res.data?.requires_2fa && res.data?.challenge_token) {
      setTwoFactorChallenge(res.data.challenge_token);
      setTotpCode("");
      return;
    }

    if (res.data?.access_token) {
      localStorage.setItem("kinkeep_access_token", res.data.access_token);
      localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
      localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
    }

    const authenticatedEmail = res.data?.user?.email || email;
    const targetNext = resolveAuthNext(nextPath, authenticatedEmail);
    if (targetNext) {
      clearPendingAuthNext();
      router.replace(targetNext);
      return;
    }

    const isSuperAdmin = Boolean(res.data?.user?.is_staff || res.data?.user?.is_superuser);
    router.push(isSuperAdmin ? "/admin/dashboard" : "/workspaces");
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    const effectiveNext = resolveAuthNext(nextPath, email);
    const err = await startGoogleOAuth("login", effectiveNext);
    if (err) {
      setGoogleLoading(false);
      setErrorMsg(tr(err));
    }
  };

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="bg-white dark:bg-[#141417] py-8 px-6 sm:px-9 shadow-[0_14px_44px_rgba(24,23,22,0.08)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.48)] rounded-3xl border border-[#EAE3D6] dark:border-[#242429]"
    >
      {/* Brand Crest & Welcome Header */}
      <div className="text-center mb-6">
        <Link href="/" aria-label="Adera" className="group inline-flex flex-col items-center gap-2 mb-3">
          <motion.span
            whileHover={shouldReduceMotion ? undefined : { rotate: [-4, 5, -2, 0] }}
            transition={{ duration: 0.45 }}
            className="inline-block"
          >
            <KinKeepLogoMark className="w-11 h-11" />
          </motion.span>
          <span className="lg:hidden font-serif font-bold text-xl text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Adera")}
          </span>
        </Link>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {t("auth.welcomeBack", "Welcome Back")}
        </h1>
        <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-1.5 font-light">
          {t("auth.signInSubtitle", "Sign in to access your private family heritage vault.")}
        </p>
      </div>

      {errorMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center space-x-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {twoFactorChallenge ? (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#FAF5EE] dark:bg-[#1E1A14] border border-[#EAE3D6] dark:border-[#34302A] text-xs text-[#5A5A5A] dark:text-[#D4D4D8]">
              {tr("Enter the 6-digit verification code from your authenticator app to complete sign-in.")}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] mb-1.5">
                {tr("Authenticator Code")}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#2D2D34] text-sm tracking-widest text-center text-[#2B2B2B] dark:text-[#FAFAFA] bg-[#FAF8F5]/60 dark:bg-[#101013] focus:outline-none focus:ring-2 focus:ring-[#C18B58]/80 focus:border-[#C18B58]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setTwoFactorChallenge(null);
                setTotpCode("");
                setErrorMsg(null);
              }}
              className="text-xs font-semibold text-brand-ink hover:underline"
            >
              {tr("Back to password sign-in")}
            </button>
          </div>
        ) : (
          <>
            {/* Email Address */}
            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] mb-1.5">
                {t("auth.emailLabel", "Email Address")}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("auth.emailPlaceholder", "you@example.com")}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#2D2D34] text-sm text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58]/80 focus:border-[#C18B58] bg-[#FAF8F5]/60 dark:bg-[#101013] transition-all"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#E4E4E7] mb-1.5">
                {t("auth.passwordLabel", "Password")}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#2D2D34] text-sm text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58]/80 focus:border-[#C18B58] bg-[#FAF8F5]/60 dark:bg-[#101013] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? tr("Hide password") : tr("Show password")}
                  aria-pressed={showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] hover:bg-[#EAE3D6]/40 dark:hover:bg-[#242429] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me & Forgot Password Row */}
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center space-x-2">
                <input
                  id="remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D5C9B8] text-brand-ink focus:ring-[#C18B58]"
                />
                <label htmlFor="remember" className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                  {tr("Remember Me")}
                </label>
              </div>
              <Link
                href={buildAuthLink("/forgot-password", { next: nextPath, email })}
                className="text-xs font-semibold text-brand-ink hover:underline"
              >
                {t("auth.forgotPassword", "Forgot password?")}
              </Link>
            </div>
          </>
        )}

        {/* Sign In Button */}
        <button
          type="submit"
          disabled={loading}
          className="group w-full py-3 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold text-sm shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 flex items-center justify-center space-x-2 disabled:opacity-70 disabled:hover:translate-y-0 mt-2"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <span>{t("common.signIn", "Sign In")}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </button>

        {/* Divider */}
        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#EAE3D6] dark:border-[#242429]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white dark:bg-[#141417] px-3 text-[#6B6B6B] dark:text-[#9898A4]">
              {t("auth.orEmail", "or sign in with")}
            </span>
          </div>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          disabled={loading || googleLoading}
          onClick={handleGoogleLogin}
          className="w-full py-2.5 px-4 rounded-xl border border-[#D5C9B8] dark:border-[#2D2D34] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] text-xs font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#242429] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 flex items-center justify-center space-x-2.5 disabled:opacity-70 shadow-xs"
        >
          {googleLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
          ) : (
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
          )}
          <span>{t("auth.continueGoogle", "Continue with Google")}</span>
        </button>

        {/* Footer Link */}
        <div className="pt-4 text-center space-y-2.5">
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
            {t("auth.noAccount", "New to Adera?")}{" "}
            <Link
              href={buildAuthLink("/register", { next: nextPath, email })}
              className="font-semibold text-brand-ink hover:underline"
            >
              {t("auth.createAccount", "Create Account")}
            </Link>
          </p>

          <p className="text-[12px] text-[#6B6B6B] dark:text-[#9898A4]">
            {tr("By signing in, you agree to our")}{" "}
            <Link href="/terms" className="underline hover:text-brand-ink">
              {t("pub.terms", "Terms of Service")}
            </Link>{" "}
            {tr("and")}{" "}
            <Link href="/privacy" className="underline hover:text-brand-ink">
              {t("pub.privacy", "Privacy Policy")}
            </Link>
            .
          </p>

          <div className="pt-2 border-t border-[#F2ECE1] dark:border-[#242429] flex items-center justify-center gap-1.5 text-[11px] text-[#736B5E] dark:text-[#9898A4]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#3F6B4C] dark:text-[#7BC894]" />
            <span>{tr("Private to your family")}</span>
          </div>
        </div>
      </form>
    </motion.div>
  );
}
