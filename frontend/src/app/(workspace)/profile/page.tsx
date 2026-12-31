"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  User as UserIcon,
  Shield,
  Globe,
  Lock,
  Check,
  Loader2,
  Camera,
  Trash2,
  LogOut,
  Building2,
  AlertTriangle,
  Eye,
  EyeOff,
  Copy,
  RefreshCw,
} from "lucide-react";
import QRCode from "qrcode";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { SupportedLanguage, useLanguage } from "@/contexts/LanguageContext";
import { ThemePreference, useTheme } from "@/contexts/ThemeContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { PasswordRequirements } from "@/components/common/PasswordRequirements";
import { PhotoCropAdjusterModal } from "@/components/chat/PhotoCropAdjusterModal";
import { Sun, Moon, Monitor } from "lucide-react";

export default function UserProfilePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { setLanguage, t, tr } = useLanguage();
  const { theme, setTheme } = useTheme();

  const [userMeta, setUserMeta] = useState<any>(null);
  const [fullName, setFullName] = useState("");
  const [detectedTimezone, setDetectedTimezone] = useState<string | null>(null);
  const [dismissTimezonePrompt, setDismissTimezonePrompt] = useState(false);
  const [showCurPw, setShowCurPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [timezone, setTimezone] = useState("Africa/Addis_Ababa");
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>("en");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const [sessions, setSessions] = useState<any[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorSecret, setTwoFactorSecret] = useState<string | null>(null);
  const [twoFactorUri, setTwoFactorUri] = useState<string | null>(null);
  const [twoFactorQrDataUrl, setTwoFactorQrDataUrl] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorDisablePassword, setTwoFactorDisablePassword] = useState("");
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [cropAvatarFile, setCropAvatarFile] = useState<File | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  // Keep the header, sidebar and other tabs in step with what was just saved
  const shareUser = (user: any) => {
    localStorage.setItem("kinkeep_user", JSON.stringify(user));
    window.dispatchEvent(new Event("kinkeep-auth-changed"));
  };

  useEffect(() => {
    if (!savedMsg) return;
    const timer = window.setTimeout(() => setSavedMsg(null), 4500);
    return () => window.clearTimeout(timer);
  }, [savedMsg]);

  const hydrateUser = (u: any) => {
    setUserMeta(u);
    setFullName(u.full_name || "");
    setEmail(u.email || "");
    setPhone(u.phone_number || "");
    setBio(u.profile?.bio || "");
    setCountry(u.profile?.location_country || "");
    setCity(u.profile?.location_city || "");
    const savedTz = u.profile?.timezone || "";
    const browserTz =
      typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
    if ((!savedTz || savedTz === "UTC") && browserTz) {
      setDetectedTimezone(browserTz);
      setTimezone(savedTz || browserTz);
    } else {
      setTimezone(savedTz || browserTz || "Africa/Addis_Ababa");
    }
    setAvatarUrl(u.profile?.avatar_url || null);
    setSelectedLang(u.preferred_language === "am" ? "am" : "en");
    setTwoFactorEnabled(Boolean(u.two_factor_enabled));
  };

  const loadProfileAndSessions = async () => {
      setLoading(true);
      setLoadFailed(false);
      setErrorMsg(null);
      const [meRes, sessRes] = await Promise.all([
        apiRequest("/api/v1/auth/me"),
        apiRequest("/api/v1/auth/sessions"),
      ]);
      setLoading(false);

      if (meRes.success && meRes.data?.user) {
        hydrateUser(meRes.data.user);
      } else {
        if (!localStorage.getItem("kinkeep_access_token")) {
          router.replace("/login?next=/profile");
          return;
        }
        // Never show an empty form here: saving it would erase the real profile
        setLoadFailed(true);
        setErrorMsg(tr(meRes.error?.message || "Could not load your profile. Please try again."));
      }
      try {
        const body = (localStorage.getItem("kinkeep_access_token") || "").split(".")[1];
        setCurrentSessionId(JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/"))).sid || null);
      } catch {
        setCurrentSessionId(null);
      }

      if (sessRes.success && Array.isArray(sessRes.data)) {
        setSessions(sessRes.data);
      }
  };

  useEffect(() => {
    void loadProfileAndSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);

    const res = await apiRequest("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: fullName,
        phone_number: phone,
        bio,
        location_country: country,
        location_city: city,
        timezone,
        preferred_language: selectedLang,
      }),
    });

    setSaving(false);
    if (res.success && res.data?.user) {
      hydrateUser(res.data.user);
      await setLanguage(selectedLang);
      shareUser(res.data.user);
      setSavedMsg(tr(res.message || "Profile saved."));
    } else {
      const detail = Object.values(res.error?.details || {}).flat()[0];
      setErrorMsg(tr((typeof detail === "string" && detail) || res.error?.message || "Failed to update profile."));
    }
  };

  // Only the photo changes here, so anything typed but not yet saved stays in the form
  const applyAvatar = (user: any) => {
    setUserMeta(user);
    setAvatarUrl(user.profile?.avatar_url || null);
    shareUser(user);
  };

  const handleAvatarUpload = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setErrorMsg(tr("Please choose a PNG, JPG, or WEBP image."));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(tr("Profile photo must be 5 MB or smaller."));
      return;
    }
    setAvatarBusy(true);
    setErrorMsg(null);
    setSavedMsg(null);
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiRequest("/api/v1/auth/me/avatar", {
      method: "POST",
      body: formData,
    });
    setAvatarBusy(false);
    if (res.success && res.data?.user) {
      applyAvatar(res.data.user);
      setSavedMsg(tr(res.message || "Profile photo uploaded."));
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to upload photo."));
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setErrorMsg(null);
    const res = await apiRequest("/api/v1/auth/me/avatar", { method: "DELETE" });
    setAvatarBusy(false);
    if (res.success && res.data?.user) {
      applyAvatar(res.data.user);
      setSavedMsg(tr("Profile photo removed."));
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to remove photo."));
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg(tr("New password confirmation does not match."));
      return;
    }
    setPasswordLoading(true);
    const res = await apiRequest("/api/v1/auth/password/change", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      }),
    });
    setPasswordLoading(false);
    if (res.success) {
      if (typeof window !== "undefined") {
        if (res.data?.access_token) {
          localStorage.setItem("kinkeep_access_token", res.data.access_token);
        }
        if (res.data?.refresh_token) {
          localStorage.setItem("kinkeep_refresh_token", res.data.refresh_token);
        }
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSavedMsg(tr(res.message || "Password changed successfully."));
      const sessRes = await apiRequest("/api/v1/auth/sessions");
      if (sessRes.success && Array.isArray(sessRes.data)) setSessions(sessRes.data);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to change password."));
    }
  };

  const handleStartTwoFactorSetup = async (regenerate = false) => {
    setErrorMsg(null);
    setTwoFactorError(null);
    setSavedMsg(null);
    setTwoFactorBusy(true);
    const res = await apiRequest<{ secret: string; otpauth_uri: string }>("/api/v1/auth/2fa/setup", {
      method: "POST",
      body: JSON.stringify(regenerate ? { regenerate: true } : {}),
    });
    setTwoFactorBusy(false);
    if (res.success && res.data) {
      setTwoFactorSecret(res.data.secret);
      setTwoFactorUri(res.data.otpauth_uri);
      setTwoFactorCode("");
      try {
        const qrDataUrl = await QRCode.toDataURL(res.data.otpauth_uri, {
          width: 180,
          margin: 2,
          color: { dark: "#2B2B2B", light: "#FFFFFF" },
        });
        setTwoFactorQrDataUrl(qrDataUrl);
      } catch {
        setTwoFactorQrDataUrl(null);
      }
    } else {
      setTwoFactorError(tr(res.error?.message || "Unable to initialize two-factor authentication."));
    }
  };

  const handleEnableTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setTwoFactorError(null);
    setSavedMsg(null);
    setTwoFactorBusy(true);
    const res = await apiRequest("/api/v1/auth/2fa/enable", {
      method: "POST",
      body: JSON.stringify({ code: twoFactorCode.trim() }),
    });
    setTwoFactorBusy(false);
    if (res.success) {
      setTwoFactorEnabled(true);
      setTwoFactorSecret(null);
      setTwoFactorUri(null);
      setTwoFactorQrDataUrl(null);
      setTwoFactorCode("");
      setSavedMsg(tr(res.message || "Two-factor authentication is now enabled."));
    } else {
      setTwoFactorError(
        tr(
          res.error?.message ||
            "Invalid 6-digit authenticator code. Check that your device clock is set to automatic time."
        )
      );
    }
  };

  const handleDisableTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setTwoFactorError(null);
    setSavedMsg(null);
    setTwoFactorBusy(true);
    const res = await apiRequest("/api/v1/auth/2fa/disable", {
      method: "POST",
      body: JSON.stringify({
        password: twoFactorDisablePassword,
        code: twoFactorCode.trim(),
      }),
    });
    setTwoFactorBusy(false);
    if (res.success) {
      setTwoFactorEnabled(false);
      setTwoFactorCode("");
      setTwoFactorDisablePassword("");
      setSavedMsg(tr(res.message || "Two-factor authentication has been disabled."));
    } else {
      setTwoFactorError(tr(res.error?.message || "Could not disable two-factor authentication."));
    }
  };

  const handleCopyTwoFactorSecret = async () => {
    if (!twoFactorSecret || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(twoFactorSecret);
      setSecretCopied(true);
      window.setTimeout(() => setSecretCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await apiRequest(`/api/v1/auth/sessions/${sessionId}`, { method: "DELETE" });
    if (res.success) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSavedMsg(tr("Session revoked."));
    } else {
      setErrorMsg(tr(res.error?.message || "Could not end that session. Please try again."));
    }
  };

  const handleRevokeOtherSessions = async () => {
    const currentRefresh =
      typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : "";
    const res = await apiRequest("/api/v1/auth/sessions/revoke-others", {
      method: "POST",
      body: JSON.stringify({ current_refresh_token: currentRefresh || "" }),
    });
    if (res.success) {
      const sessRes = await apiRequest("/api/v1/auth/sessions");
      if (sessRes.success && Array.isArray(sessRes.data)) setSessions(sessRes.data);
      setSavedMsg(tr("Other sessions revoked."));
    } else {
      setErrorMsg(tr(res.error?.message || "Could not end the other sessions. Please try again."));
    }
  };

  const handleLogout = async () => {
    const refreshToken =
      typeof window !== "undefined" ? localStorage.getItem("kinkeep_refresh_token") : null;
    await apiRequest("/api/v1/auth/logout", {
      method: "POST",
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
    });
    if (typeof window !== "undefined") {
      localStorage.removeItem("kinkeep_access_token");
      localStorage.removeItem("kinkeep_refresh_token");
      localStorage.removeItem("kinkeep_user");
      window.dispatchEvent(new Event("kinkeep-auth-changed"));
    }
    router.push("/login");
  };

  const initials = (fullName || email || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isPlatformAdmin = Boolean(userMeta?.is_staff || userMeta?.is_superuser);
  const memberships: any[] = Array.isArray(userMeta?.family_memberships) ? userMeta.family_memberships : [];

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      {/* Header */}
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-4 sm:px-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center">
            <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Adera")}</span></span>
          </Link>
          {isPlatformAdmin && (
            <Link
              href="/admin/dashboard"
              className="hidden sm:inline-flex rounded-xl border border-[#C18B58]/40 bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1.5 text-[12px] font-bold text-[#8E5C36] hover:border-[#C18B58]"
            >
              Super Admin Console &rarr;
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link
            href="/families"
            aria-label={t("support.backToWorkspaces")}
            className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] flex items-center"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span className="hidden sm:inline">{t("support.backToWorkspaces")}</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label={t("common.signOut")}
            title={t("common.signOut")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t("common.signOut")}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-[#6B6B6B] dark:text-[#A1A1AA] font-semibold">
            {t("profile.accountInfo")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">{t("profile.title")}</h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">{t("profile.subtitle")}</p>
        </div>

        {loading && (
          <div className="p-8 bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] flex items-center justify-center gap-2 text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
            <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
            <span>{t("common.loading")}</span>
          </div>
        )}

        {errorMsg && (
          <div
            key={errorMsg}
            role="alert"
            data-error-banner="true"
            className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedMsg && (
          <div role="status" className="animate-kk-pop fixed bottom-6 left-1/2 z-50 w-max max-w-[90vw] -translate-x-1/2 px-4 py-3 bg-[#EAF3EC] border border-[#4A7C59]/40 rounded-xl text-xs font-semibold text-[#2B5338] shadow-lg flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {!loading && loadFailed && (
          <button type="button" onClick={() => void loadProfileAndSessions()} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark">
            <RefreshCw className="h-3.5 w-3.5" /> {tr("Try again")}
          </button>
        )}

        {!loading && !loadFailed && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Main Form Column */}
            <div className="lg:col-span-8 space-y-6">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 sm:p-8 shadow-sm space-y-6"
              >
                {/* Real Avatar Section */}
                <div className="flex flex-wrap items-center gap-4 pb-6 border-b border-[#F6F1E9] dark:border-[#242429]">
                  {avatarUrl ? (
                    <img
                      src={resolveMediaUrl(avatarUrl)}
                      alt={fullName || "Avatar"}
                      className="w-18 h-18 w-[72px] h-[72px] rounded-full object-cover border-2 border-[#C18B58]"
                    />
                  ) : (
                    <div className="w-[72px] h-[72px] rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border-2 border-[#C18B58] flex items-center justify-center text-brand-ink font-serif font-bold text-2xl">
                      {initials}
                    </div>
                  )}
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{fullName || email}</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setCropAvatarFile(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                      >
                        <Camera className="w-3.5 h-3.5 text-brand-ink" />
                        <span>{avatarBusy ? t("common.saving") : t("profile.uploadPhoto")}</span>
                      </button>
                      {avatarUrl && (
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={handleRemoveAvatar}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t("profile.removePhoto")}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("PNG, JPG, or WEBP up to 5 MB.")}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5">{t("profile.fullName")}</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5">{t("profile.email")}</label>
                    <input
                      type="email"
                      value={email}
                      disabled
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-xs opacity-80"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5">{t("profile.phone")}</label>
                    <input
                      type="text"
                      data-keyboard-mode="latin"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+251 9..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{t("profile.timezone")}</label>
                      <button
                        type="button"
                        onClick={() => {
                          const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
                          if (tz) setTimezone(tz);
                        }}
                        className="text-[12px] font-semibold text-brand-ink hover:underline"
                      >
                        {tr("Detect")}
                      </button>
                    </div>
                    <input
                      type="text"
                      list="kinkeep-timezones"
                      data-keyboard-mode="latin"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      placeholder={tr("Africa/Addis_Ababa")}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                    />
                    <datalist id="kinkeep-timezones">
                      <option value="Africa/Addis_Ababa" />
                      <option value="Africa/Nairobi" />
                      <option value="Europe/London" />
                      <option value="Europe/Berlin" />
                      <option value="America/New_York" />
                      <option value="America/Chicago" />
                      <option value="America/Los_Angeles" />
                      <option value="Asia/Dubai" />
                      <option value="UTC" />
                    </datalist>
                    {detectedTimezone && detectedTimezone !== timezone && !dismissTimezonePrompt && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-[#736B5E] dark:text-[#A1A1AA] bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-1.5 rounded border border-[#EAE3D6] dark:border-[#242429]">
                        <span>{tr("Detected:")} <strong>{detectedTimezone}</strong></span>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => { setTimezone(detectedTimezone); setDismissTimezonePrompt(true); }} className="font-semibold text-brand-ink hover:underline">{tr("Use")}</button>
                          <button type="button" onClick={() => setDismissTimezonePrompt(true)} className="text-[#736B5E] dark:text-[#A1A1AA] hover:underline">{tr("Dismiss")}</button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5">{t("profile.country")}</label>
                    <input
                      type="text"
                      list="kinkeep-countries"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder={tr("Ethiopia")}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                    />
                    <datalist id="kinkeep-countries">
                      <option value="Ethiopia" />
                      <option value="United States" />
                      <option value="United Kingdom" />
                      <option value="Canada" />
                      <option value="Germany" />
                      <option value="Sweden" />
                      <option value="United Arab Emirates" />
                      <option value="Kenya" />
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5">{t("profile.city")}</label>
                    <input
                      type="text"
                      list="kinkeep-cities"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={tr("Addis Ababa")}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                    />
                    <datalist id="kinkeep-cities">
                      <option value="Addis Ababa" />
                      <option value="Debre Birhan" />
                      <option value="Gondar" />
                      <option value="Bahir Dar" />
                      <option value="Hawassa" />
                      <option value="Mekelle" />
                      <option value="Dire Dawa" />
                      <option value="Adama" />
                      <option value="Jimma" />
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1.5 text-xs">{t("profile.bio")}</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={tr("Share a short biographical introduction in English or አማርኛ...")}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                  />
                </div>

                {/* Language & Theme Preferences */}
                <div className="pt-4 border-t border-[#F6F1E9] dark:border-[#242429] grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      <Globe className="w-4 h-4 text-brand-ink" />
                      <span>{t("lang.label")}</span>
                    </div>
                    <div className="text-xs">
                      <select
                        value={selectedLang}
                        onChange={(e) => {
                          const next = (e.target.value === "am" ? "am" : "en") as SupportedLanguage;
                          setSelectedLang(next);
                          void setLanguage(next);
                        }}
                        className="w-full px-3 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs bg-white dark:bg-[#141417]"
                      >
                        <option value="en">English</option>
                        <option value="am">አማርኛ (Amharic)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      <Sun className="w-4 h-4 text-brand-ink" />
                      <span>{t("theme.label", "Appearance Theme")}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(
                        [
                          { id: "light", label: t("theme.light", "Light"), icon: Sun },
                          { id: "dark", label: t("theme.dark", "Dark"), icon: Moon },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void setTheme(opt.id as ThemePreference)}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border font-semibold transition ${
                              active
                                ? "border-[#C18B58] bg-[#FAF5EE] text-brand-ink"
                                : "border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2.5 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-dark transition-colors shadow-sm disabled:opacity-50"
                  >
                    {saving ? t("common.saving") : t("common.save")}
                  </button>
                </div>
              </form>

              {/* Password Change Card */}
              <form
                onSubmit={handleChangePassword}
                className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 sm:p-8 shadow-sm space-y-4 text-xs"
              >
                <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  <Lock className="w-4 h-4 text-brand-ink" />
                  <span>{t("profile.security")}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="relative">
                    <input
                      type={showCurPw ? "text" : "password"}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={t("profile.currentPassword")}
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurPw(!showCurPw)}
                      aria-label={showCurPw ? "Hide current password" : "Show current password"}
                      aria-pressed={showCurPw}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                    >
                      {showCurPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showNewPw ? "text" : "password"}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={t("profile.newPassword")}
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw(!showNewPw)}
                      aria-label={showNewPw ? "Hide new password" : "Show new password"}
                      aria-pressed={showNewPw}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showConfPw ? "text" : "password"}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t("profile.confirmPassword")}
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfPw(!showConfPw)}
                      aria-label={showConfPw ? "Hide confirm password" : "Show confirm password"}
                      aria-pressed={showConfPw}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                    >
                      {showConfPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <PasswordRequirements password={newPassword} />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="px-4 py-2 rounded-lg bg-[#2B2B2B] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {passwordLoading ? t("common.saving") : t("profile.updatePassword")}
                  </button>
                </div>
              </form>

              {/* Two-Factor Authentication (Optional, recommended for Super Admin) */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 sm:p-8 shadow-sm space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <Shield className="w-4 h-4 text-brand-ink" />
                    <span>{tr("Two-Factor Authentication (TOTP)")}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[12px] font-semibold ${
                      twoFactorEnabled
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "bg-[#FAF8F5] text-[#6B6B6B] dark:bg-[#1A1A1F] dark:text-[#A1A1AA]"
                    }`}
                  >
                    {twoFactorEnabled ? tr("Enabled") : tr("Not enabled")}
                  </span>
                </div>

                {twoFactorError && (
                  <div
                    role="alert"
                    data-error-banner="true"
                    className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-lg text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{twoFactorError}</span>
                  </div>
                )}

                {!twoFactorEnabled ? (
                  twoFactorSecret ? (
                    <form onSubmit={handleEnableTwoFactor} className="space-y-4">
                      <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Scan this QR code with Google Authenticator, Authy, or 1Password (or copy the setup key below), then enter the current 6-digit code.")}
                      </p>
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34]">
                        {twoFactorQrDataUrl && (
                          <div className="p-2 bg-white rounded-lg border border-[#EAE3D6] shrink-0">
                            <img
                              src={twoFactorQrDataUrl}
                              alt="Adera 2FA QR Code"
                              className="w-36 h-36 block"
                            />
                          </div>
                        )}
                        <div className="space-y-2 min-w-0 flex-1">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                            {tr("Manual Setup Key (Time-Based / TOTP)")}
                          </span>
                          <p className="font-mono text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] break-all select-all">
                            {twoFactorSecret}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={handleCopyTwoFactorSecret}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[12px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                            >
                              <Copy className="w-3 h-3 text-brand-ink" />
                              <span>{secretCopied ? tr("Copied!") : tr("Copy Key")}</span>
                            </button>
                            <button
                              type="button"
                              disabled={twoFactorBusy}
                              onClick={() => void handleStartTwoFactorSetup(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-[12px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>{tr("Generate New Key")}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                      <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {tr("Tip: Your phone's Date & Time must be set to Automatic (network time) for 6-digit codes to match.")}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          required
                          value={twoFactorCode}
                          onChange={(e) => setTwoFactorCode(e.target.value)}
                          placeholder={tr("6-digit authenticator code")}
                          className="px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs w-48"
                        />
                        <button
                          type="submit"
                          disabled={twoFactorBusy}
                          className="px-4 py-2 rounded-lg bg-brand text-white font-semibold hover:bg-brand-dark disabled:opacity-50"
                        >
                          {twoFactorBusy ? tr("Verifying...") : tr("Confirm & Enable 2FA")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTwoFactorSecret(null);
                            setTwoFactorUri(null);
                            setTwoFactorQrDataUrl(null);
                            setTwoFactorError(null);
                          }}
                          className="px-3 py-2 rounded-lg border border-[#D5C9B8] text-[#5A5A5A] hover:bg-[#FAF8F5]"
                        >
                          {tr("Cancel")}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Protect your account (especially Super Admin and Family Owner access) with an authenticator app.")}
                      </p>
                      <button
                        type="button"
                        disabled={twoFactorBusy}
                        onClick={() => void handleStartTwoFactorSetup(false)}
                        className="px-4 py-2 rounded-lg bg-[#2B2B2B] text-white font-semibold hover:opacity-90 disabled:opacity-50"
                      >
                        {twoFactorBusy ? tr("Starting...") : tr("Set Up 2FA")}
                      </button>
                    </div>
                  )
                ) : (
                  <form onSubmit={handleDisableTwoFactor} className="space-y-3">
                    <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">
                      {tr("Your account is protected with two-factor authentication. Enter your current password and a valid 6-digit code to turn it off.")}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={twoFactorDisablePassword}
                        onChange={(e) => setTwoFactorDisablePassword(e.target.value)}
                        placeholder={tr("Current password (if set)")}
                        className="px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        required
                        value={twoFactorCode}
                        onChange={(e) => setTwoFactorCode(e.target.value)}
                        placeholder={tr("6-digit code")}
                        className="px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs w-40"
                      />
                      <button
                        type="submit"
                        disabled={twoFactorBusy}
                        className="px-4 py-2 rounded-lg border border-red-300 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50"
                      >
                        {twoFactorBusy ? tr("Disabling...") : tr("Disable 2FA")}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Active Sessions */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 sm:p-8 shadow-sm space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <Shield className="w-4 h-4 text-brand-ink" />
                    <span>{t("profile.sessions")} ({sessions.length})</span>
                  </div>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={handleRevokeOtherSessions}
                      className="text-[12px] font-semibold text-red-600 hover:underline"
                    >
                      {t("profile.revokeOtherSessions")}
                    </button>
                  )}
                </div>

                {sessions.length === 0 ? (
                  <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{t("profile.noSessions")}</p>
                ) : (
                  <div className="divide-y divide-[#EAE3D6] dark:divide-[#242429]">
                    {sessions.map((s) => (
                      <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Monitor className="w-4 h-4 text-brand-ink shrink-0" />
                          <div>
                            <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{s.device_label}</p>
                            <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                              IP: {s.ip_address} · Started: {new Date(s.created_at).toLocaleString()}
                            </p>
                          </div>
                        </div>
                        {s.id === currentSessionId ? (
                          <span className="shrink-0 rounded-full bg-[#EAF3EC] px-2.5 py-1 text-[12px] font-semibold text-[#2B5338]">{tr("This device")}</span>
                        ) : (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.id)}
                          className="rounded-lg border border-red-200 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          {t("profile.revokeSession")}
                        </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Metadata Column */}
            <div className="lg:col-span-4 space-y-6 text-xs">
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 shadow-sm space-y-3">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{t("profile.accountInfo")}</h3>
                <div className="space-y-2 border-t border-[#EAE3D6] dark:border-[#242429] pt-3">
                  <div className="flex justify-between">
                    <span className="text-[#6B6B6B] dark:text-[#A1A1AA]">{t("profile.accountStatus")}</span>
                    <span className="font-semibold text-[#3F6B4C] dark:text-[#7BC894]">{userMeta?.status || "ACTIVE"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B6B6B] dark:text-[#A1A1AA]">{t("profile.platformRole")}</span>
                    <span className="font-semibold">
                      {userMeta?.is_superuser
                        ? "Root Superuser"
                        : userMeta?.is_staff
                        ? "Platform Staff"
                        : "Family User"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B6B6B] dark:text-[#A1A1AA]">{t("profile.joinedDate")}</span>
                    <span className="font-semibold">
                      {userMeta?.created_at ? new Date(userMeta.created_at).toLocaleDateString() : "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#141417] rounded-xl border border-[#EAE3D6] dark:border-[#242429] p-6 shadow-sm space-y-3">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-brand-ink" />
                  <span>{t("profile.workspaces")}</span>
                </h3>
                {memberships.length === 0 ? (
                  <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("No family workspaces joined yet.")}</p>
                ) : (
                  <div className="space-y-2">
                    {memberships.map((m) => (
                      <Link
                        key={m.family_id}
                        href={`/${m.family_slug}/dashboard`}
                        className="block rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 hover:border-[#C18B58] transition"
                      >
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{m.family_name}</p>
                        <p className="text-[12px] text-brand-ink font-medium">{m.role_name}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <PhotoCropAdjusterModal
        file={cropAvatarFile}
        title={tr("Adjust profile photo")}
        confirmLabel={tr("Upload Photo")}
        busy={avatarBusy}
        onCancel={() => setCropAvatarFile(null)}
        onConfirm={async (cropped) => {
          await handleAvatarUpload(cropped);
          setCropAvatarFile(null);
        }}
        tr={tr}
      />
    </div>
  );
}
