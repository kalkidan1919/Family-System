"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound, Mail, Loader2, AlertCircle, ArrowLeft } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    const res = await apiRequest("/api/v1/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    });

    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error?.message || "Failed to process request. Please try again.");
      return;
    }

    setSubmitted(true);
  };

  return (
    <div className="bg-white py-10 px-6 sm:px-9 shadow-[0_4px_24px_rgba(0,0,0,0.06)] rounded-2xl border border-[#EAE3D6] text-center">
      {/* Brand Header */}
      <Link href="/" className="inline-block mb-4">
        <span className="font-serif font-bold text-2xl text-[#2B2B2B]">KinKeep</span>
      </Link>

      {/* STATE 2: CHECK YOUR EMAIL (Figma Page 22) */}
      {submitted ? (
        <div className="space-y-6">
          <div className="w-14 h-14 rounded-full bg-[#F6F1E9] text-[#C18B58] flex items-center justify-center mx-auto mb-4 border border-[#EAE3D6] shadow-sm">
            <Mail className="w-6 h-6" />
          </div>

          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B]">
              Check Your Email
            </h2>
            <p className="text-xs sm:text-sm text-[#5A5A5A] mt-2 max-w-sm mx-auto font-light leading-relaxed">
              If this email is linked to a KinKeep account, we’ve sent a secure password reset link.
            </p>
          </div>

          {/* Requested Email Box */}
          <div className="p-3.5 bg-[#F6F1E9]/70 rounded-md border border-[#EAE3D6] text-left">
            <p className="text-[10px] uppercase tracking-wider text-[#7A7A7A] font-semibold mb-1">
              RESET LINK REQUESTED FOR
            </p>
            <p className="text-sm font-medium text-[#2B2B2B]">{email}</p>
          </div>

          <p className="text-xs text-[#7A7A7A] font-light">
            Check your inbox and spam folder.
          </p>

          <div className="space-y-3 pt-2">
            <Link
              href="/login"
              className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-medium text-sm transition-colors text-center inline-block shadow-sm"
            >
              Back to Login
            </Link>
            <div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-xs text-[#7A7A7A] hover:text-[#2B2B2B] transition-colors"
              >
                Use a different email
              </button>
            </div>
          </div>

          {/* Bottom Security Note */}
          <div className="pt-6 border-t border-[#EAE3D6] text-left">
            <p className="text-[10px] uppercase tracking-wider text-[#7A7A7A] font-semibold mb-1">
              Your stories are still here.
            </p>
            <p className="text-xs text-[#5A5A5A] font-light">
              Let’s help you find your way back. For your security, your password hasn’t changed yet.
            </p>
          </div>
        </div>
      ) : (
        /* STATE 1: REQUEST FORM (Figma Page 19) */
        <div className="space-y-6">
          <div className="w-14 h-14 rounded-full bg-[#F6F1E9] dark:bg-[#221C17] text-[#C18B58] flex items-center justify-center mx-auto mb-4 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm">
            <KeyRound className="w-6 h-6" />
          </div>

          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {t("auth.forgotTitle", "Reset Password")}
            </h2>
            <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#B9AA95] mt-2 max-w-sm mx-auto font-light leading-relaxed">
              {t("auth.forgotSubtitle", "We’ll send you a secure link to reset your password and return to your family’s story.")}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center justify-center space-x-2 text-left">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-left">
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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-medium text-sm shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-70 mt-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t("auth.sendResetCode", "Send Reset Link")}</span>
            </button>

            <div className="pt-2 text-center">
              <Link
                href="/login"
                className="text-xs text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2] transition-colors"
              >
                {t("common.back", "Back")} · {t("common.signIn", "Sign In")}
              </Link>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
