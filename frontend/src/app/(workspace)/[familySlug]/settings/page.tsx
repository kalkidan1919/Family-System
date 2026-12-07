"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Shield, Save, Check, AlertTriangle, Trash2, MapPin, Globe, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";

export default function WorkspaceSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const slug = (params?.familySlug as string) || "bekele-family";
  const access = useWorkspaceAccess();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [familyName, setFamilyName] = useState("Bekele Family");
  const [ancestralTown, setAncestralTown] = useState("Gondar");
  const [country, setCountry] = useState("Ethiopia");
  const [foundationYear, setFoundationYear] = useState("1948");
  const [motto, setMotto] = useState("Rooted in love, preserved for eternity across generations.");
  const [approvalMode, setApprovalMode] = useState("ADMIN_APPROVAL");
  const [maskMinors, setMaskMinors] = useState(true);
  const [allowCrossSpaceLinking, setAllowCrossSpaceLinking] = useState(false);
  const [allowCrossSpaceDiscovery, setAllowCrossSpaceDiscovery] = useState(false);
  const [languageMode, setLanguageMode] = useState("AMHARIC_ENGLISH");

  useEffect(() => {
    async function loadFamily() {
      setLoading(true);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}`);
      if (res.success && res.data) {
        setFamilyName(res.data.name || "");
        setAncestralTown(res.data.origin_city || "");
        setCountry(res.data.origin_country || "Ethiopia");
        setMotto(res.data.description || "");
        if (res.data.settings) {
          if (res.data.settings.foundation_year) setFoundationYear(res.data.settings.foundation_year);
          if (res.data.settings.approval_mode) setApprovalMode(res.data.settings.approval_mode);
          if (res.data.settings.mask_minors !== undefined) setMaskMinors(res.data.settings.mask_minors);
          if (res.data.settings.allow_cross_space_linking !== undefined) {
            setAllowCrossSpaceLinking(Boolean(res.data.settings.allow_cross_space_linking));
          }
          if (res.data.settings.allow_cross_space_discovery !== undefined) {
            setAllowCrossSpaceDiscovery(Boolean(res.data.settings.allow_cross_space_discovery));
          }
          if (res.data.settings.language_mode) setLanguageMode(res.data.settings.language_mode);
        }
      }
      setLoading(false);
    }
    loadFamily();
  }, [slug]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage("");

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: familyName,
        origin_city: ancestralTown,
        origin_country: country,
        description: motto,
        settings: {
          foundation_year: foundationYear,
          approval_mode: approvalMode,
          mask_minors: maskMinors,
          allow_cross_space_linking: allowCrossSpaceLinking,
          allow_cross_space_discovery: allowCrossSpaceDiscovery,
          language_mode: languageMode,
        },
      }),
    });

    setSaving(false);
    if (res.success) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } else {
      setErrorMessage(res.error?.message || "Failed to update settings.");
    }
  };

  const handleArchive = async () => {
    if (confirm("Are you sure you want to archive this family workspace?")) {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}`, {
        method: "DELETE",
      });
      if (res.success) {
        router.push("/families");
      } else {
        alert(res.error?.message || "Failed to archive family workspace.");
      }
    }
  };

  return (
    <WorkspacePermissionGuard familySlug={slug} required="settings.manage">
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      {/* Header (Figma ui_part2 Page 5) */}
      <div className="pb-4 border-b border-[#EAE3D6]">
        <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
          SETTINGS & POLICIES
        </span>
        <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">
          Workspace Settings
        </h1>
        <p className="text-xs text-[#5A5A5A] font-light mt-1">
          Manage family profile details, genealogy permissions, cultural preferences, and access rules.
        </p>
      </div>

      {saved && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center space-x-2">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>Workspace settings updated successfully.</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-8">
        {/* 1. GENERAL INFORMATION */}
        <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-5">
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] pb-3 border-b border-[#F6F1E9]">
            General Information
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                Family Space Name
              </label>
              <input
                type="text"
                required
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                Foundation / Historical Year
              </label>
              <input
                type="text"
                value={foundationYear}
                onChange={(e) => setFoundationYear(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                Ancestral City / Region
              </label>
              <input
                type="text"
                value={ancestralTown}
                onChange={(e) => setAncestralTown(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                Country
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
              Family Motto / Heritage Statement
            </label>
            <textarea
              rows={2}
              value={motto}
              onChange={(e) => setMotto(e.target.value)}
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
            />
          </div>
        </div>

        {/* 2. GENEALOGY & TREE RULES */}
        <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-5">
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] pb-3 border-b border-[#F6F1E9]">
            Genealogy Tree Rules & Privacy
          </h2>

          <div>
            <label className="block text-xs font-medium text-[#2B2B2B] mb-2">
              Tree Edit Verification Policy
            </label>
            <div className="space-y-2">
              <label className="flex items-start p-3 rounded-md border border-[#D5C9B8] cursor-pointer hover:bg-[#F6F1E9]/40">
                <input
                  type="radio"
                  name="approval"
                  checked={approvalMode === "ADMIN_APPROVAL"}
                  onChange={() => setApprovalMode("ADMIN_APPROVAL")}
                  className="mt-0.5 text-[#C18B58] focus:ring-[#C18B58]"
                />
                <div className="ml-3 text-xs">
                  <span className="font-semibold text-[#2B2B2B]">
                    Require Admin Review for Tree Changes (Recommended)
                  </span>
                  <p className="text-[11px] text-[#5A5A5A] mt-0.5">
                    When contributors or members add branches or edit biological relations, a change proposal is submitted for admin review before merging into the main graph.
                  </p>
                </div>
              </label>

              <label className="flex items-start p-3 rounded-md border border-[#D5C9B8] cursor-pointer hover:bg-[#F6F1E9]/40">
                <input
                  type="radio"
                  name="approval"
                  checked={approvalMode === "IMMEDIATE"}
                  onChange={() => setApprovalMode("IMMEDIATE")}
                  className="mt-0.5 text-[#C18B58] focus:ring-[#C18B58]"
                />
                <div className="ml-3 text-xs">
                  <span className="font-semibold text-[#2B2B2B]">
                    Immediate Merge (Collaborative Mode)
                  </span>
                  <p className="text-[11px] text-[#5A5A5A] mt-0.5">
                    Editors can directly modify the tree canvas without an approval checkpoint.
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
                className="h-4 w-4 rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
              />
              <span className="text-xs text-[#2B2B2B] font-medium">
                Mask exact birth dates and location for living minors from non-admin relatives
              </span>
            </label>

            <label className="flex items-start space-x-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowCrossSpaceLinking}
                onChange={(e) => setAllowCrossSpaceLinking(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
              />
              <div className="text-xs">
                <span className="text-[#2B2B2B] font-medium block">
                  Allow Cross-Space Person Identity Linking
                </span>
                <span className="text-[11px] text-[#5A5A5A]">
                  Allows authorized managers from this Family Space and another participating space to verify that two separate Person profiles represent the same individual. Never shares private stories, memories, contacts, or billing.
                </span>
              </div>
            </label>

            <label className="flex items-start space-x-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowCrossSpaceDiscovery}
                onChange={(e) => setAllowCrossSpaceDiscovery(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
              />
              <div className="text-xs">
                <span className="text-[#2B2B2B] font-medium block">
                  Allow Cross-Space Family Relationship Discovery
                </span>
                <span className="text-[11px] text-[#5A5A5A]">
                  Allows verified members belonging to participating spaces to discover family paths across spaces in future network discovery views.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* 3. CULTURAL HERITAGE PREFERENCES */}
        <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4">
          <h2 className="font-serif text-lg font-bold text-[#2B2B2B] pb-3 border-b border-[#F6F1E9]">
            Ethiopian Heritage & Localization
          </h2>

          <div>
            <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
              Kinship Naming Display
            </label>
            <select
              value={languageMode}
              onChange={(e) => setLanguageMode(e.target.value)}
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            >
              <option value="AMHARIC_ENGLISH">Dual: English & Amharic (e.g. Grandmother / አያት)</option>
              <option value="ENGLISH_ONLY">English Only (e.g. Grandmother)</option>
              <option value="AMHARIC_ONLY">Amharic Only (አማርኛ)</option>
              <option value="OROMO">Afaan Oromoo</option>
              <option value="TIGRINYA">Tigrinya (ትግርኛ)</option>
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
            <span>{saving ? "Saving Changes..." : "Save Workspace Settings"}</span>
          </button>
        </div>

        {/* 5. DANGER ZONE (Family Owner Only) */}
        {access.isOwner && (
          <div className="bg-red-50/50 rounded-xl p-6 border border-red-200 space-y-4">
            <div className="flex items-center space-x-2 text-red-800">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <h3 className="font-serif text-sm font-bold uppercase tracking-wider">
                Danger Zone
              </h3>
            </div>
            <p className="text-xs text-red-700 font-light">
              Actions performed here cannot be easily undone. Only the workspace Owner can initiate these actions.
            </p>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => alert("Ownership transfer dialog opened")}
                className="px-3.5 py-2 rounded-md border border-red-300 text-xs font-medium text-red-800 bg-white hover:bg-red-50 transition-colors"
              >
                Transfer Workspace Ownership
              </button>
              <button
                type="button"
                onClick={handleArchive}
                className="px-3.5 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors"
              >
                Archive Family Workspace
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
    </WorkspacePermissionGuard>
  );
}
