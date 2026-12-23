"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Save, Check, AlertTriangle, Loader2, Building2, Camera, Lock, X } from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { useLanguage } from "@/contexts/LanguageContext";

export default function WorkspaceSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const slug = (params?.familySlug as string) || "";
  const access = useWorkspaceAccess();
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [familyMeta, setFamilyMeta] = useState<{
    id?: string;
    slug?: string;
    status?: string;
    member_count?: number;
    created_at?: string;
  } | null>(null);
  const [familyName, setFamilyName] = useState("");
  const [ancestralTown, setAncestralTown] = useState("");
  const country = "Ethiopia";
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [foundationYear, setFoundationYear] = useState("");
  const [motto, setMotto] = useState("");
  const [privacyMode, setPrivacyMode] = useState("PRIVATE");
  const [approvalMode, setApprovalMode] = useState("ADMIN_APPROVAL");
  const [maskMinors, setMaskMinors] = useState(true);
  const [allowCrossSpaceLinking, setAllowCrossSpaceLinking] = useState(false);
  const [allowCrossSpaceDiscovery, setAllowCrossSpaceDiscovery] = useState(false);
  const [languageMode, setLanguageMode] = useState("AMHARIC_ENGLISH");

  const hydrateFromFamily = (data: any) => {
    setFamilyMeta({
      id: data.id,
      slug: data.slug,
      status: data.status,
      member_count: data.member_count,
      created_at: data.created_at,
    });
    setFamilyName(data.name || "");
    setAncestralTown(data.origin_city || "");
    setCoverImageUrl(data.cover_image_url || "");
    setMotto(data.description || "");
    const st = data.settings || {};
    setFoundationYear(st.foundation_year ? String(st.foundation_year) : "");
    const pMode = String(st.privacy || "PRIVATE").toUpperCase();
    setPrivacyMode(pMode === "MEMBERS_ONLY" ? "PRIVATE" : pMode);
    setApprovalMode(st.approval_mode || "ADMIN_APPROVAL");
    setMaskMinors(Boolean(st.mask_minors));
    setAllowCrossSpaceLinking(Boolean(st.allow_cross_space_linking));
    setAllowCrossSpaceDiscovery(Boolean(st.allow_cross_space_discovery));
    const savedLang = st.language_mode;
    setLanguageMode(
      savedLang === "ENGLISH_ONLY" || savedLang === "AMHARIC_ONLY"
        ? savedLang
        : "AMHARIC_ENGLISH"
    );
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage(tr("Workspace image must be under 5 MB."));
      return;
    }
    setUploadingCover(true);
    setErrorMessage("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await apiRequest<{ cover_image_url?: string }>(`/api/v1/families/by-slug/${slug}/cover-image`, {
      method: "POST",
      body: fd,
    });
    setUploadingCover(false);
    if (res.success && res.data) {
      setCoverImageUrl(res.data.cover_image_url || "");
      access.refreshAccess();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      setErrorMessage(tr(res.error?.message || "Failed to upload workspace image."));
    }
  };

  const handleCoverRemove = async () => {
    setUploadingCover(true);
    setErrorMessage("");
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/cover-image`, {
      method: "DELETE",
    });
    setUploadingCover(false);
    if (res.success) {
      setCoverImageUrl("");
      access.refreshAccess();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      setErrorMessage(tr(res.error?.message || "Failed to remove workspace image."));
    }
  };

  useEffect(() => {
    if (!slug) return;
    let active = true;
    async function loadFamily() {
      setLoading(true);
      setLoadError("");
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}`);
      if (!active) return;
      if (res.success && res.data) {
        hydrateFromFamily(res.data);
      } else {
        setLoadError(tr(res.error?.message || "Unable to load family settings."));
      }
      setLoading(false);
    }
    loadFamily();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyName.trim()) {
      setErrorMessage(tr("Family Space Name cannot be empty."));
      return;
    }

    setSaving(true);
    setErrorMessage("");
    setSaved(false);

    const effectiveApproval = privacyMode === "STRICT_PRIVATE" ? "ADMIN_APPROVAL" : approvalMode;
    const effectiveMaskMinors = privacyMode === "STRICT_PRIVATE" ? true : maskMinors;
    const effectiveCrossDiscovery =
      privacyMode === "STRICT_PRIVATE" || privacyMode === "PRIVATE"
        ? false
        : allowCrossSpaceDiscovery;
    const effectiveCrossLinking = privacyMode === "STRICT_PRIVATE" ? false : allowCrossSpaceLinking;

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: familyName.trim(),
        origin_city: ancestralTown.trim(),
        origin_country: "Ethiopia",
        description: motto.trim(),
        settings: {
          foundation_year: foundationYear.trim(),
          privacy: privacyMode,
          approval_mode: effectiveApproval,
          mask_minors: effectiveMaskMinors,
          allow_cross_space_linking: effectiveCrossLinking,
          allow_cross_space_discovery: effectiveCrossDiscovery,
          language_mode: languageMode,
        },
      }),
    });

    setSaving(false);
    if (res.success && res.data) {
      hydrateFromFamily(res.data);
      access.refreshAccess();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      setErrorMessage(tr(res.error?.message || "Failed to update settings."));
    }
  };

  const handleArchiveWorkspace = async () => {
    if (
      confirm(
        `${tr("Archive")} "${familyName || slug}"? ${tr("You can switch to another workspace, while archived data remains preserved safely.")}`
      )
    ) {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "ARCHIVED" }),
      });
      if (res.success) {
        access.refreshAccess();
        router.push("/families");
      } else {
        setErrorMessage(tr(res.error?.message || "Failed to archive family workspace."));
      }
    }
  };

  const handleDeleteWorkspace = async () => {
    if (
      confirm(
        `${tr("PERMANENTLY DELETE")} "${familyName || slug}" ${tr("and all its tree, event, and memory data? This cannot be undone.")}`
      )
    ) {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}`, {
        method: "DELETE",
      });
      if (res.success) {
        router.push("/families");
      } else {
        setErrorMessage(tr(res.error?.message || "Failed to delete family workspace."));
      }
    }
  };

  return (
    <WorkspacePermissionGuard familySlug={slug} required="settings.manage">
      <div className="max-w-4xl mx-auto space-y-8 pb-16">
        <div className="pb-4 border-b border-[#EAE3D6] dark:border-[#342B22] flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
              {t("nav.settings", "Settings")}
            </span>
            <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
              {familyName ? `${familyName} — ${t("settings.title", "Family Settings")}` : t("settings.title", "Family Settings")}
            </h1>
            <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light mt-1">
              {t("settings.subtitle", "Manage live family profile details, genealogy rules, cultural preferences, and privacy policies.")}
            </p>
          </div>
          {familyMeta && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-3.5 py-2 text-xs text-[#736B5E] dark:text-[#B9AA95]">
              <Building2 className="h-4 w-4 text-[#C18B58]" />
              <span>
                Slug: <strong className="text-[#2B2B2B] dark:text-[#F4EDE2]">{familyMeta.slug}</strong> &bull;{" "}
                {familyMeta.member_count ?? 1} {t("families.membersCount", "members")}
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-12 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#B9AA95]">{t("common.loading", "Loading...")}</p>
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-6 text-xs text-red-700 dark:text-red-300">
            {loadError}
          </div>
        ) : (
          <>
            {saved && (
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 rounded-lg text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>{t("settings.saveSuccess", "Family settings updated and synchronized across your workspace.")}</span>
              </div>
            )}

            {errorMessage && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-lg text-xs text-red-800 dark:text-red-300">
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-8">
              {/* 1. GENERAL INFORMATION */}
              <div className="bg-white dark:bg-[#1D1814] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-5">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2] pb-3 border-b border-[#F6F1E9] dark:border-[#342B22]">
                  {t("settings.title", "General Information")}
                </h2>

                {/* Family Workspace Profile / Cover Image */}
                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-2">
                    {tr("Family Workspace Profile / Cover Image")}
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border border-dashed border-[#D5C9B8] dark:border-[#3B3025] bg-[#FAF8F5] dark:bg-[#221C17]">
                    <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#EAE3D6] dark:bg-[#2A221B] flex items-center justify-center shrink-0 border border-[#D5C9B8] dark:border-[#3B3025]">
                      {coverImageUrl ? (
                        <img
                          src={resolveMediaUrl(coverImageUrl)}
                          alt={familyName || slug}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-[#C18B58]" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold transition-colors">
                          {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                          <span>{coverImageUrl ? tr("Change Image") : tr("Upload Family Image")}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploadingCover}
                            onChange={handleCoverUpload}
                            className="hidden"
                          />
                        </label>
                        {coverImageUrl && (
                          <button
                            type="button"
                            disabled={uploadingCover}
                            onClick={handleCoverRemove}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#736B5E] dark:text-[#B9AA95] hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{tr("Remove")}</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#B9AA95]">
                        {tr("Displayed on your Family Workspaces dashboard, dashboard hero banner, and navigation sidebar.")}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                      {t("settings.familyNameLabel", "Family Space Name *")}
                    </label>
                    <input
                      type="text"
                      required
                      value={familyName}
                      onChange={(e) => setFamilyName(e.target.value)}
                      placeholder={tr("Enter your family workspace name")}
                      className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#221C17] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                      {t("settings.foundedYearLabel", "Founded Year")}
                    </label>
                    <input
                      type="text"
                      value={foundationYear}
                      onChange={(e) => setFoundationYear(e.target.value)}
                      placeholder={tr("e.g. 1950 (optional)")}
                      className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#221C17] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                      {t("settings.originLabel", "Ancestral City / Region")}
                    </label>
                    <input
                      type="text"
                      value={ancestralTown}
                      onChange={(e) => setAncestralTown(e.target.value)}
                      placeholder={tr("e.g. Addis Ababa, Gondar, Hawassa")}
                      className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#221C17] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                      <span>{tr("Country")}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C18B58]">
                        <Lock className="w-3 h-3" />
                        {tr("Fixed")}
                      </span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      aria-readonly="true"
                      data-keyboard-mode="latin"
                      value={tr(country)}
                      className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#5A5A5A] dark:text-[#B9AA95] bg-[#FAF8F5] dark:bg-[#221C17] cursor-not-allowed"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Family Motto / Heritage Statement")}
                  </label>
                  <textarea
                    rows={2}
                    value={motto}
                    onChange={(e) => setMotto(e.target.value)}
                    placeholder={tr("Share a short description or motto for your family...")}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#221C17] focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                  />
                </div>
              </div>

              {/* 2. GENEALOGY & TREE RULES */}
              <div className="bg-white dark:bg-[#1D1814] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-5">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2] pb-3 border-b border-[#F6F1E9] dark:border-[#342B22]">
                  {tr("Genealogy Tree Rules & Privacy")}
                </h2>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Workspace Privacy Level")}
                  </label>
                  <select
                    value={privacyMode}
                    onChange={(e) => {
                      const nextPrivacy = e.target.value;
                      setPrivacyMode(nextPrivacy);
                      if (nextPrivacy === "STRICT_PRIVATE") {
                        setApprovalMode("ADMIN_APPROVAL");
                        setMaskMinors(true);
                        setAllowCrossSpaceDiscovery(false);
                        setAllowCrossSpaceLinking(false);
                      } else if (nextPrivacy === "RESTRICTED") {
                        setAllowCrossSpaceDiscovery(true);
                      } else {
                        setAllowCrossSpaceDiscovery(false);
                      }
                    }}
                    className="w-full max-w-md px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#221C17] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="PRIVATE">{tr("Private Family Circle (Invite-Only)")}</option>
                    <option value="RESTRICTED">{tr("Extended Kinship Discoverable (Search & Join Requests)")}</option>
                    <option value="STRICT_PRIVATE">{tr("Strict Private (Admin Approval + Masked Minors)")}</option>
                  </select>
                  <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] mt-1">
                    {tr("All KinKeep Family Spaces are invite-only and isolated from non-members.")}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-2">
                    {tr("Tree Edit Verification Policy")}
                  </label>
                  <div className="space-y-2">
                    <label className="flex items-start p-3 rounded-md border border-[#D5C9B8] dark:border-[#34343C] cursor-pointer hover:bg-[#F6F1E9]/40">
                      <input
                        type="radio"
                        name="approval"
                        checked={approvalMode === "ADMIN_APPROVAL"}
                        onChange={() => setApprovalMode("ADMIN_APPROVAL")}
                        className="mt-0.5 text-[#C18B58] focus:ring-[#C18B58]"
                      />
                      <div className="ml-3 text-xs">
                        <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Require Admin Review for Tree Changes (Recommended)")}
                        </span>
                        <p className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">
                          {tr("Changes by contributors enter a review proposal queue before merging into the main tree.")}
                        </p>
                      </div>
                    </label>

                    <label className="flex items-start p-3 rounded-md border border-[#D5C9B8] dark:border-[#34343C] cursor-pointer hover:bg-[#F6F1E9]/40">
                      <input
                        type="radio"
                        name="approval"
                        checked={approvalMode === "IMMEDIATE"}
                        onChange={() => setApprovalMode("IMMEDIATE")}
                        className="mt-0.5 text-[#C18B58] focus:ring-[#C18B58]"
                      />
                      <div className="ml-3 text-xs">
                        <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {tr("Immediate Merge (Collaborative Mode)")}
                        </span>
                        <p className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5">
                          {tr("Editors can directly update the family tree without waiting for approval.")}
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="pt-2 space-y-3">
                  <label className="flex items-center space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={maskMinors}
                      onChange={(e) => setMaskMinors(e.target.checked)}
                      className="h-4 w-4 rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58] focus:ring-[#C18B58]"
                    />
                    <span className="text-xs text-[#2B2B2B] dark:text-[#FAFAFA] font-medium">
                      {tr("Mask exact birth dates and location for living minors from non-admin relatives")}
                    </span>
                  </label>

                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowCrossSpaceLinking}
                      onChange={(e) => setAllowCrossSpaceLinking(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58] focus:ring-[#C18B58]"
                    />
                    <div className="text-xs">
                      <span className="text-[#2B2B2B] dark:text-[#FAFAFA] font-medium block">
                        {tr("Allow Cross-Space Person Identity Linking")}
                      </span>
                      <span className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Permits verified cross-family identity links without sharing private stories, media, or billing.")}
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowCrossSpaceDiscovery}
                      onChange={(e) => setAllowCrossSpaceDiscovery(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58] focus:ring-[#C18B58]"
                    />
                    <div className="text-xs">
                      <span className="text-[#2B2B2B] dark:text-[#FAFAFA] font-medium block">
                        {tr("Allow Cross-Space Family Relationship Discovery")}
                      </span>
                      <span className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                        {tr("Optional cross-space path hints only between verified linked workspaces (off by default; does not expose private records).")}
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* 3. CULTURAL HERITAGE PREFERENCES */}
              <div className="bg-white dark:bg-[#141417] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4">
                <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] pb-3 border-b border-[#F6F1E9] dark:border-[#242429]">
                  {tr("Ethiopian Heritage & Localization")}
                </h2>

                <div>
                  <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {tr("Kinship Naming Display")}
                  </label>
                  <select
                    value={languageMode}
                    onChange={(e) => setLanguageMode(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="AMHARIC_ENGLISH">{tr("Dual: English & Amharic (e.g. Grandmother / አያት)")}</option>
                    <option value="ENGLISH_ONLY">{tr("English Only (e.g. Grandmother)")}</option>
                    <option value="AMHARIC_ONLY">{tr("Amharic Only (አማርኛ)")}</option>
                  </select>
                </div>
              </div>

              {/* 4. SAVE BUTTON */}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? tr("Saving Changes...") : tr("Save Workspace Settings")}</span>
                </button>
              </div>

              {/* 5. DANGER ZONE (Family Owner Only) */}
              {access.isOwner && (
                <div className="bg-red-50/50 rounded-xl p-6 border border-red-200 space-y-4">
                  <div className="flex items-center space-x-2 text-red-800">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    <h3 className="font-serif text-sm font-bold uppercase tracking-wider">
                      {tr("Stewardship & Workspace Lifecycle")}
                    </h3>
                  </div>
                  <p className="text-xs text-red-700 font-light">
                    {tr("Only the Family Owner can transfer generational stewardship, archive the workspace, or permanently delete records.")}
                  </p>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <Link
                      href={`/${slug}/legacy`}
                      className="px-3.5 py-2 rounded-md border border-red-300 text-xs font-medium text-red-800 bg-white dark:bg-[#141417] hover:bg-red-50 transition-colors"
                    >
                      {tr("Manage Ownership Succession")} &rarr;
                    </Link>
                    <button
                      type="button"
                      onClick={handleArchiveWorkspace}
                      className="px-3.5 py-2 rounded-md border border-red-400 bg-white dark:bg-[#141417] hover:bg-red-50 text-red-700 text-xs font-medium transition-colors"
                    >
                      {tr("Archive Family Workspace")}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteWorkspace}
                      className="px-3.5 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors"
                    >
                      {tr("Delete Permanently")}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </>
        )}
      </div>
    </WorkspacePermissionGuard>
  );
}
