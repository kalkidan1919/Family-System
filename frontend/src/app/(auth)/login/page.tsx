"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertCircle, Eye, EyeOff } from "lucide-react";
import { apiRequest } from "@/services/api";
import { startGoogleOAuth } from "@/services/googleAuth";
import { useLanguage } from "@/contexts/LanguageContext";

export default function LoginPage() {
  const router = useRouter();
  const { t, tr } = useLanguage();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const nextParam = params.get("next");
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
      setNextPath(nextParam);
    }
    const emailParam = params.get("email");
    if (emailParam) {
      setEmail((prev) => prev || emailParam);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    const res = await apiRequest("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, remember_me: rememberMe }),
    });

    setLoading(false);

    if (!res.success) {
      if (res.error?.code === "EMAIL_NOT_VERIFIED") {
        const nextQuery = nextPath ? `&next=${encodeURIComponent(nextPath)}` : "";
        router.push(`/verify-email?email=${encodeURIComponent(email)}${nextQuery}`);
        return;
      }
      setErrorMsg(tr(res.error?.message || "Incorrect email or password. Please try again."));
      return;
    }

    // Save tokens and user session in browser
    if (res.data?.access_token) {
      localStorage.setItem("kinkeep_access_token", res.data.access_token);
      localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
      localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
    }

    // Redirect back to requested invitation/page if safe; otherwise Super Admins go to /admin/dashboard and normal users to /workspaces
    const isSuperAdmin = Boolean(res.data?.user?.is_staff || res.data?.user?.is_superuser);
    router.push(nextPath || (isSuperAdmin ? "/admin/dashboard" : "/workspaces"));
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    const err = await startGoogleOAuth("login", nextPath);
    if (err) {
      setGoogleLoading(false);
      setErrorMsg(err);
    }
  };

  return (
    <div className="bg-white dark:bg-[#1D1814] py-10 px-6 sm:px-9 shadow-[0_4px_24px_rgba(0,0,0,0.06)] rounded-2xl border border-[#EAE3D6] dark:border-[#342B22]">
      {/* Header */}
      <div className="text-center mb-8">
        <Link href="/" className="inline-block lg:hidden mb-3">
          <span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#F4EDE2]">KinKeep</span>
        </Link>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
          {t("auth.welcomeBack", "Welcome Back")}
        </h2>
        <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#B9AA95] mt-1 font-light">
          {t("auth.signInSubtitle", "Sign in to access your private family heritage vault.")}
        </p>
      </div>

      {errorMsg && (
        <div className="mb-6 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Email Address */}
        <div>
          <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
            {t("auth.emailLabel", "Email Address")}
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
            {t("auth.passwordLabel", "Password")}
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full pl-3.5 pr-10 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] focus:border-transparent bg-white dark:bg-[#221C17] transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? tr("Hide password") : tr("Show password")}
              aria-pressed={showPassword}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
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
              className="h-4 w-4 rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
            />
            <label htmlFor="remember" className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light">
              {tr("Remember Me")}
            </label>
          </div>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-[#C18B58] hover:underline"
          >
            {t("auth.forgotPassword", "Forgot password?")}
          </Link>
        </div>

        {/* Sign In Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-medium text-sm shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-70 mt-2"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{t("common.signIn", "Sign In")}</span>
        </button>

        {/* Divider */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#EAE3D6] dark:border-[#342B22]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white dark:bg-[#1D1814] px-3 text-[#7A7A7A] dark:text-[#B9AA95]">
              {t("auth.orEmail", "or sign in with")}
            </span>
          </div>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          disabled={loading || googleLoading}
          onClick={handleGoogleLogin}
          className="w-full py-2.5 px-4 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-medium hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B] transition-colors flex items-center justify-center space-x-2.5 disabled:opacity-70"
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
            {t("auth.noAccount", "New to KinKeep?")}{" "}
            <Link
              href={
                nextPath || email
                  ? `/register?${new URLSearchParams({
                      ...(nextPath ? { next: nextPath } : {}),
                      ...(email ? { email } : {}),
                    }).toString()}`
                  : "/register"
              }
              className="font-medium text-[#C18B58] hover:underline"
            >
              {t("auth.createAccount", "Create Account")}
            </Link>
          </p>
          <p className="mt-3 text-[11px] text-[#7A7A7A] dark:text-[#B9AA95]">
            {tr("By signing in, you agree to our")}{" "}
            <Link href="/terms" className="underline hover:text-[#C18B58]">
              {t("pub.terms", "Terms of Service")}
            </Link>{" "}
            {tr("and")}{" "}
            <Link href="/privacy" className="underline hover:text-[#C18B58]">
              {t("pub.privacy", "Privacy Policy")}
            </Link>.
          </p>
        </div>
      </form>
    </div>
  );
}
