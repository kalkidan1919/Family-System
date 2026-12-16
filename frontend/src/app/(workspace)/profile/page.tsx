"use client";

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
  Monitor,
  Loader2,
  Camera,
  Trash2,
  Sun,
  Moon,
  LogOut,
  Building2,
  AlertTriangle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { ThemePreference, useTheme } from "@/contexts/ThemeContext";
import { SupportedLanguage, useLanguage } from "@/contexts/LanguageContext";
import { AmharicInputHelper } from "@/components/common/AmharicInputHelper";
import { PreferenceControls } from "@/components/common/PreferenceControls";

export default function UserProfilePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { themePreference, setThemePreference } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const [userMeta, setUserMeta] = useState<any>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [timezone, setTimezone] = useState("Africa/Addis_Ababa");
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>("en");
  const [selectedTheme, setSelectedTheme] = useState<ThemePreference>("LIGHT");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const [sessions, setSessions] = useState<any[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hydrateUser = (u: any) => {
    setUserMeta(u);
    setFullName(u.full_name || "");
    setEmail(u.email || "");
    setPhone(u.phone_number || "");
    setBio(u.profile?.bio || "");
    setCountry(u.profile?.location_country || "");
    setCity(u.profile?.location_city || "");
    setTimezone(u.profile?.timezone || "Africa/Addis_Ababa");
    setAvatarUrl(u.profile?.avatar_url || null);
    setSelectedLang(u.preferred_language === "am" ? "am" : "en");
    setSelectedTheme((u.profile?.theme_preference || themePreference || "LIGHT") as ThemePreference);
  };

  useEffect(() => {
    async function loadProfileAndSessions() {
      setLoading(true);
      const [meRes, sessRes] = await Promise.all([
        apiRequest("/api/v1/auth/me"),
        apiRequest("/api/v1/auth/sessions"),
      ]);
      setLoading(false);

      if (meRes.success && meRes.data?.user) {
        hydrateUser(meRes.data.user);
      } else {
        setErrorMsg(meRes.error?.message || "Please sign in to view your profile.");
      }

      if (sessRes.success && Array.isArray(sessRes.data)) {
        setSessions(sessRes.data);
      }
    }
    loadProfileAndSessions();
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
        theme_preference: selectedTheme,
      }),
    });

    setSaving(false);
    if (res.success && res.data?.user) {
      hydrateUser(res.data.user);
      await setLanguage(selectedLang);
      await setThemePreference(selectedTheme);
      if (typeof window !== "undefined") {
        localStorage.setItem("kinkeep_user", JSON.stringify(res.data.user));
      }
      setSavedMsg(res.message || "Profile saved.");
      setTimeout(() => setSavedMsg(null), 4000);
    } else {
      setErrorMsg(res.error?.message || "Failed to update profile.");
    }
  };

  const handleAvatarUpload = async (file: File) => {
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
      hydrateUser(res.data.user);
      setSavedMsg(res.message || "Profile photo uploaded.");
    } else {
      setErrorMsg(res.error?.message || "Failed to upload photo.");
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setErrorMsg(null);
    const res = await apiRequest("/api/v1/auth/me/avatar", { method: "DELETE" });
    setAvatarBusy(false);
    if (res.success && res.data?.user) {
      hydrateUser(res.data.user);
      setSavedMsg("Profile photo removed.");
    } else {
      setErrorMsg(res.error?.message || "Failed to remove photo.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password confirmation does not match.");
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
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSavedMsg(res.message || "Password changed successfully.");
    } else {
      setErrorMsg(res.error?.message || "Failed to change password.");
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await apiRequest(`/api/v1/auth/sessions/${sessionId}`, { method: "DELETE" });
    if (res.success) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSavedMsg("Session revoked.");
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
      setSavedMsg(res.message || "Other sessions revoked.");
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
    <div className="min-h-screen bg-[#F6F1E9] flex flex-col">
      {/* Header */}
      <header className="h-20 bg-white border-b border-[#EAE3D6] px-6 sm:px-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center">
            <span className="font-serif font-bold text-2xl text-[#2B2B2B]">KinKeep</span>
          </Link>
          {isPlatformAdmin && (
            <Link
              href="/admin/dashboard"
              className="hidden sm:inline-flex rounded-xl border border-[#C18B58]/40 bg-[#FAF5EE] px-3 py-1.5 text-[11px] font-bold text-[#8E5C36] hover:border-[#C18B58]"
            >
              Super Admin Console &rarr;
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link
            href="/families"
            className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] flex items-center"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span className="hidden sm:inline">{t("support.backToWorkspaces")}</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t("common.signOut")}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
            {t("profile.accountInfo")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">{t("profile.title")}</h1>
          <p className="text-xs text-[#5A5A5A] font-light mt-1">{t("profile.subtitle")}</p>
        </div>

        {loading && (
          <div className="p-8 bg-white rounded-xl border border-[#EAE3D6] flex items-center justify-center gap-2 text-xs text-[#7A7A7A]">
            <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
            <span>{t("common.loading")}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedMsg && (
          <div className="p-4 bg-[#EAF3EC] border border-[#4A7C59]/40 rounded-xl text-xs text-[#2B5338] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {!loading && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Main Form Column */}
            <div className="lg:col-span-8 space-y-6">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white rounded-xl border border-[#EAE3D6] p-6 sm:p-8 shadow-sm space-y-6"
              >
                {/* Real Avatar Section */}
                <div className="flex flex-wrap items-center gap-4 pb-6 border-b border-[#F6F1E9]">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={fullName || "Avatar"}
                      className="w-18 h-18 w-[72px] h-[72px] rounded-full object-cover border-2 border-[#C18B58]"
                    />
                  ) : (
                    <div className="w-[72px] h-[72px] rounded-full bg-[#FAF5EE] border-2 border-[#C18B58] flex items-center justify-center text-[#C18B58] font-serif font-bold text-2xl">
                      {initials}
                    </div>
                  )}
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-[#2B2B2B]">{fullName || email}</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleAvatarUpload(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5C9B8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] hover:border-[#C18B58]"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#C18B58]" />
                        <span>{avatarBusy ? t("common.saving") : t("profile.uploadPhoto")}</span>
                      </button>
                      {avatarUrl && (
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={handleRemoveAvatar}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t("profile.removePhoto")}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[#7A7A7A]">PNG, JPG, or WEBP up to 5 MB.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.fullName")}</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.email")}</label>
                    <input
                      type="email"
                      value={email}
                      disabled
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#EAE3D6] bg-[#FAF8F5] text-xs opacity-80"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.phone")}</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+251 9..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.timezone")}</label>
                    <input
                      type="text"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      placeholder="Africa/Addis_Ababa"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.country")}</label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="Ethiopia"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("profile.city")}</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Addis Ababa"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1.5 text-xs">{t("profile.bio")}</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share a short biographical introduction in English or አማርኛ..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                  />
                </div>

                <AmharicInputHelper compact />

                {/* Language & Theme Preferences */}
                <div className="pt-4 border-t border-[#F6F1E9] space-y-4">
                  <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B]">
                    <Globe className="w-4 h-4 text-[#C18B58]" />
                    <span>{t("lang.label")} &amp; {t("theme.label")}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("lang.label")}</label>
                      <select
                        value={selectedLang}
                        onChange={(e) => {
                          const next = (e.target.value === "am" ? "am" : "en") as SupportedLanguage;
                          setSelectedLang(next);
                          void setLanguage(next);
                        }}
                        className="w-full px-3 py-2.5 rounded-lg border border-[#D5C9B8] text-xs"
                      >
                        <option value="en">English</option>
                        <option value="am">አማርኛ (Amharic)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-[#2B2B2B] mb-1.5">{t("theme.label")}</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { val: "LIGHT", icon: Sun, label: "Light" },
                          { val: "DARK", icon: Moon, label: "Dark" },
                          { val: "SYSTEM", icon: Monitor, label: "System" },
                        ] as const).map((opt) => {
                          const Icon = opt.icon;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => {
                                setSelectedTheme(opt.val);
                                void setThemePreference(opt.val);
                              }}
                              className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                                selectedTheme === opt.val
                                  ? "border-[#C18B58] bg-[#C18B58] text-white"
                                  : "border-[#D5C9B8] bg-[#FAF8F5] text-[#2B2B2B]"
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
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2.5 rounded-lg bg-[#C18B58] text-white text-xs font-semibold hover:bg-[#AA7345] transition-colors shadow-sm disabled:opacity-50"
                  >
                    {saving ? t("common.saving") : t("common.save")}
                  </button>
                </div>
              </form>

              {/* Password Change Card */}
              <form
                onSubmit={handleChangePassword}
                className="bg-white rounded-xl border border-[#EAE3D6] p-6 sm:p-8 shadow-sm space-y-4 text-xs"
              >
                <div className="flex items-center space-x-2 text-xs font-bold text-[#2B2B2B]">
                  <Lock className="w-4 h-4 text-[#C18B58]" />
                  <span>{t("profile.security")}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t("profile.currentPassword")}
                    className="px-3 py-2 rounded-lg border border-[#D5C9B8]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t("profile.newPassword")}
                    className="px-3 py-2 rounded-lg border border-[#D5C9B8]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("profile.confirmPassword")}
                    className="px-3 py-2 rounded-lg border border-[#D5C9B8]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="px-4 py-2 rounded-lg bg-[#2B2B2B] dark:bg-[#C18B58] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {passwordLoading ? t("common.saving") : t("profile.updatePassword")}
                  </button>
                </div>
              </form>

              {/* Active Sessions */}
              <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 sm:p-8 shadow-sm space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 font-bold text-[#2B2B2B]">
                    <Shield className="w-4 h-4 text-[#C18B58]" />
                    <span>{t("profile.sessions")} ({sessions.length})</span>
                  </div>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={handleRevokeOtherSessions}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      {t("profile.revokeOtherSessions")}
                    </button>
                  )}
                </div>

                {sessions.length === 0 ? (
                  <p className="text-[#7A7A7A]">{t("profile.noSessions")}</p>
                ) : (
                  <div className="divide-y divide-[#EAE3D6]">
                    {sessions.map((s) => (
                      <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Monitor className="w-4 h-4 text-[#C18B58] shrink-0" />
                          <div>
                            <p className="font-semibold text-[#2B2B2B]">{s.device_label}</p>
                            <p className="text-[10px] text-[#7A7A7A]">
                              IP: {s.ip_address} · Started: {new Date(s.created_at).toLocaleString()}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.id)}
                          className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                        >
                          {t("profile.revokeSession")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Metadata Column */}
            <div className="lg:col-span-4 space-y-6 text-xs">
              <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 shadow-sm space-y-3">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B]">{t("profile.accountInfo")}</h3>
                <div className="space-y-2 border-t border-[#EAE3D6] pt-3">
                  <div className="flex justify-between">
                    <span className="text-[#7A7A7A]">{t("profile.accountStatus")}</span>
                    <span className="font-semibold text-[#4A7C59]">{userMeta?.status || "ACTIVE"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#7A7A7A]">{t("profile.platformRole")}</span>
                    <span className="font-semibold">
                      {userMeta?.is_superuser
                        ? "Root Superuser"
                        : userMeta?.is_staff
                        ? "Platform Staff"
                        : "Family User"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#7A7A7A]">{t("profile.joinedDate")}</span>
                    <span className="font-semibold">
                      {userMeta?.created_at ? new Date(userMeta.created_at).toLocaleDateString() : "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#EAE3D6] p-6 shadow-sm space-y-3">
                <h3 className="font-serif text-base font-bold text-[#2B2B2B] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#C18B58]" />
                  <span>{t("profile.workspaces")}</span>
                </h3>
                {memberships.length === 0 ? (
                  <p className="text-[#7A7A7A]">No family workspaces joined yet.</p>
                ) : (
                  <div className="space-y-2">
                    {memberships.map((m) => (
                      <Link
                        key={m.family_id}
                        href={`/${m.family_slug}/dashboard`}
                        className="block rounded-lg border border-[#EAE3D6] bg-[#FAF8F5] p-3 hover:border-[#C18B58] transition"
                      >
                        <p className="font-semibold text-[#2B2B2B]">{m.family_name}</p>
                        <p className="text-[11px] text-[#C18B58] font-medium">{m.role_name}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
