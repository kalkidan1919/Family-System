"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Trash2,
  Loader2,
  Camera,
  Lock,
  X,
  MapPin,
  Navigation,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import {
  ETHIOPIAN_CITIES,
  buildOsmEmbedUrl,
  buildVenueNavigationUrl,
  findEthiopianCityFallback,
} from "@/lib/ethiopianCalendar";

interface OriginSuggestion {
  place_id: string;
  name: string;
  display_name: string;
  city: string;
  country: string;
  latitude: string | null;
  longitude: string | null;
}

interface RelativeInvite {
  email: string;
  name: string;
  kinshipRelation: string;
  role: string;
}

export default function CreateFamilyPage() {
  const router = useRouter();
  const { tr } = useLanguage();

  const [step, setStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);

  // Step 1 Fields
  const [familyName, setFamilyName] = useState("");
  const [ancestralCity, setAncestralCity] = useState("");
  const [originSuggestions, setOriginSuggestions] = useState<OriginSuggestion[]>([]);
  const [searchingOrigin, setSearchingOrigin] = useState(false);
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showOriginDropdown, setShowOriginDropdown] = useState(false);
  const country = "Ethiopia";
  const [description, setDescription] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState<"PRIVATE" | "RESTRICTED">("PRIVATE");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string>("");

  const fallbackOriginCenter = useMemo(
    () => findEthiopianCityFallback(ancestralCity),
    [ancestralCity]
  );
  const activeMapLat = originCoords ? originCoords.lat : fallbackOriginCenter.latitude;
  const activeMapLng = originCoords ? originCoords.lng : fallbackOriginCenter.longitude;
  const hasSelectedOriginCoords = Boolean(
    originCoords ||
      ETHIOPIAN_CITIES.some((c) => c.name.toLowerCase() === ancestralCity.trim().toLowerCase())
  );
  const ethiopiaMapUrl = useMemo(
    () =>
      buildOsmEmbedUrl(
        activeMapLat,
        activeMapLng,
        true,
        hasSelectedOriginCoords ? 0.045 : 0.14,
        hasSelectedOriginCoords ? 0.032 : 0.095
      ),
    [activeMapLat, activeMapLng, hasSelectedOriginCoords]
  );
  const ethiopiaNavUrl = useMemo(
    () =>
      buildVenueNavigationUrl({
        latitude: activeMapLat,
        longitude: activeMapLng,
        city: ancestralCity.trim() || fallbackOriginCenter.name,
      }),
    [activeMapLat, activeMapLng, ancestralCity, fallbackOriginCenter.name]
  );

  useEffect(() => {
    const q = ancestralCity.trim();
    if (!showOriginDropdown || q.length < 2) {
      setOriginSuggestions([]);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setSearchingOrigin(true);
      const res = await apiRequest<OriginSuggestion[]>(
        `/api/v1/families/locations/search?q=${encodeURIComponent(q)}`
      );
      if (!active) return;
      setSearchingOrigin(false);
      if (res.success && Array.isArray(res.data)) {
        setOriginSuggestions(res.data);
      } else {
        setOriginSuggestions([]);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [ancestralCity, showOriginDropdown]);

  const handleCoverSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(tr("Workspace image must be under 5 MB."));
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["png", "jpg", "jpeg", "webp"].includes(ext)) {
      setErrorMsg(tr("Only PNG, JPG, and WebP images are supported."));
      return;
    }
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
    setErrorMsg(null);
  };

  const clearCoverFile = () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(null);
    setCoverPreview("");
  };

  // Step 2 Fields (Inviting relatives)
  const [invites, setInvites] = useState<RelativeInvite[]>([
    { email: "", name: "", kinshipRelation: "Parent", role: "FAMILY_EDITOR" },
  ]);

  const addInviteRow = () => {
    setInvites([...invites, { email: "", name: "", kinshipRelation: "Sibling", role: "FAMILY_EDITOR" }]);
  };

  const removeInviteRow = (index: number) => {
    setInvites(invites.filter((_, i) => i !== index));
  };

  const updateInvite = (index: number, field: keyof RelativeInvite, value: string) => {
    const updated = [...invites];
    updated[index][field] = value;
    setInvites(updated);
  };

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyName.trim()) return;
    setErrorMsg(null);
    setStep(2);
  };

  const handleFinalSubmit = async (skipInvites = false) => {
    setErrorMsg(null);

    if (skipInvites && createdSlug) {
      router.push(`/${createdSlug}/dashboard`);
      return;
    }

    const activeInvites = skipInvites
      ? []
      : invites.filter((inv) => inv.email.trim() || inv.name.trim());

    if (!skipInvites) {
      const missingEmail = activeInvites.find((inv) => inv.name.trim() && !inv.email.trim());
      if (missingEmail) {
        setErrorMsg(tr("Please enter an email address for each relative you want to invite, or clear the row."));
        return;
      }
    }

    setLoading(true);

    let targetSlug = createdSlug;
    if (!targetSlug) {
      const slug = familyName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      const payload = {
        name: familyName.trim(),
        slug: slug || "family-workspace",
        description: description.trim(),
        origin_city: ancestralCity.trim(),
        origin_country: "Ethiopia",
        privacy_level: privacyLevel,
      };

      const res = await apiRequest<{ slug?: string }>("/api/v1/families/", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!res.success) {
        setLoading(false);
        if (
          res.error?.code === "UNAUTHORIZED" ||
          res.error?.code === "AUTHENTICATION_FAILED" ||
          res.error?.code === "NOT_AUTHENTICATED"
        ) {
          router.push("/login?next=/families/new");
          return;
        }
        setErrorMsg(tr(res.error?.message || "Failed to create family workspace."));
        return;
      }

      targetSlug = res.data?.slug || slug;
      setCreatedSlug(targetSlug);

      if (coverFile && targetSlug) {
        const fd = new FormData();
        fd.append("file", coverFile);
        await apiRequest(`/api/v1/families/by-slug/${targetSlug}/cover-image`, {
          method: "POST",
          body: fd,
        });
      }
    }

    if (activeInvites.length > 0 && targetSlug) {
      const failed: { invite: RelativeInvite; message: string }[] = [];
      for (const inv of activeInvites) {
        const inviteRes = await apiRequest(
          `/api/v1/families/by-slug/${targetSlug}/invitations`,
          {
            method: "POST",
            body: JSON.stringify({
              email: inv.email.trim(),
              full_name: inv.name.trim(),
              kinship: inv.kinshipRelation,
              role: inv.role,
            }),
          }
        );
        if (!inviteRes.success) {
          const detailMsg =
            inviteRes.error?.details?.email?.[0] ||
            inviteRes.error?.details?.role?.[0] ||
            inviteRes.error?.message ||
            `Failed to invite ${inv.email.trim()}.`;
          failed.push({ invite: inv, message: detailMsg });
        }
      }

      if (failed.length > 0) {
        setInvites(failed.map((f) => f.invite));
        setLoading(false);
        setErrorMsg(
          `${tr("Your family workspace was created, but some invitations could not be sent:")} ${failed[0].message}`
        );
        return;
      }
    }

    setLoading(false);
    router.push(`/${targetSlug}/dashboard`);
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      {/* Top Header */}
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-4 sm:px-10 flex items-center justify-between">
        <Link href="/" className="flex items-center">
          <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Adera")}</span></span>
        </Link>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link
            href="/families"
            className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] flex items-center"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span className="hidden sm:inline">{tr("Back to Family Spaces")}</span>
            <span className="sm:hidden">{tr("Back")}</span>
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-12">
        {/* Step Progress Bar (Figma Page 37) */}
        <div className="mb-10">
          <div className="flex items-center justify-center space-x-8 text-xs">
            {/* Step 1 Pill */}
            <div className="flex items-center space-x-2">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                  step === 1 ? "bg-brand text-white" : "bg-emerald-600 text-white"
                }`}
              >
                {step > 1 ? <Check className="w-4 h-4" /> : "1"}
              </div>
              <span className={`font-medium ${step === 1 ? "text-[#2B2B2B] dark:text-[#FAFAFA]" : "text-[#6B6B6B] dark:text-[#A1A1AA]"}`}>
                {tr("Create your family space")}
              </span>
            </div>

            {/* Connecting line */}
            <div className="w-12 h-[1px] bg-[#D5C9B8] dark:bg-[#34343C]" />

            {/* Step 2 Pill */}
            <div className="flex items-center space-x-2">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                  step === 2 ? "bg-brand text-white" : "bg-[#EAE3D6] dark:bg-[#242429] text-[#6B6B6B] dark:text-[#A1A1AA]"
                }`}
              >
                2
              </div>
              <span className={`font-medium ${step === 2 ? "text-[#2B2B2B] dark:text-[#FAFAFA]" : "text-[#6B6B6B] dark:text-[#A1A1AA]"}`}>
                {tr("Invite relatives")}
              </span>
            </div>
          </div>
        </div>

        {/* STEP 1: TELL US ABOUT YOUR FAMILY */}
        {step === 1 && (
          <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 sm:p-10 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_4px_24px_rgba(0,0,0,0.04)]">
            <div className="mb-8">
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Tell us about your family")}
              </h1>
              <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 font-light">
                {tr("Fields marked * are required. You can update these details later.")}
              </p>
            </div>

            {errorMsg && (
              <div className="mb-6 p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-md text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleStep1Submit} className="space-y-6">
              {/* Workspace Profile / Cover Image Upload */}
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-2">
                  {tr("Family Workspace Profile / Cover Image")}
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border border-dashed border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F]">
                  <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#EAE3D6] dark:bg-[#242429] flex items-center justify-center shrink-0 border border-[#D5C9B8] dark:border-[#34343C]">
                    {coverPreview ? (
                      <img src={coverPreview} alt={tr("Family workspace preview")} className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-6 h-6 text-brand-ink" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold transition-colors">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{coverPreview ? tr("Change Image") : tr("Upload Family Image")}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleCoverSelect}
                          className="hidden"
                        />
                      </label>
                      {coverPreview && (
                        <button
                          type="button"
                          onClick={clearCoverFile}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#736B5E] dark:text-[#A1A1AA] hover:text-red-600"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{tr("Remove")}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      {tr("Optional family portrait or heritage banner (PNG, JPG, WebP up to 5 MB). Shown in dashboard and sidebar.")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Family Name */}
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Family name")} <span className="text-brand-ink">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder={tr("e.g. Bekele Family")}
                  className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-sm text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] bg-white dark:bg-[#1A1A1F] transition-all"
                />
              </div>

              {/* Ancestral Origin & Fixed Country (Ethiopia) + Ethiopia Map */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="relative">
                    <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                      {tr("Ancestral City / Town")}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={ancestralCity}
                        onFocus={() => setShowOriginDropdown(true)}
                        onBlur={() => setTimeout(() => setShowOriginDropdown(false), 180)}
                        onChange={(e) => {
                          setAncestralCity(e.target.value);
                          setOriginCoords(null);
                          setShowOriginDropdown(true);
                        }}
                        placeholder={tr("e.g. Gondar, Addis Ababa, Harar")}
                        className="w-full px-3.5 py-2.5 pr-9 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-sm text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] bg-white dark:bg-[#1A1A1F] transition-all"
                      />
                      {searchingOrigin && (
                        <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-brand-ink" />
                      )}
                    </div>
                    {showOriginDropdown && originSuggestions.length > 0 && (
                      <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] shadow-lg">
                        {originSuggestions.map((loc) => (
                          <button
                            key={loc.place_id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setAncestralCity(loc.city || loc.name);
                              const latNum = loc.latitude ? Number(loc.latitude) : NaN;
                              const lngNum = loc.longitude ? Number(loc.longitude) : NaN;
                              if (!Number.isNaN(latNum) && !Number.isNaN(lngNum)) {
                                setOriginCoords({ lat: latNum, lng: lngNum });
                              }
                              setOriginSuggestions([]);
                              setShowOriginDropdown(false);
                            }}
                            className="flex w-full items-start gap-2 border-b border-[#F2ECE1] dark:border-[#242429] px-3 py-2 text-left text-xs hover:bg-[#FAF5EE] dark:hover:bg-[#242429]"
                          >
                            <MapPin className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-brand-ink" />
                            <div>
                              <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{loc.name}</p>
                              <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] line-clamp-1">{loc.display_name}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="flex items-center justify-between text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                      <span>{tr("Country of Origin")}</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-ink">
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
                      className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-sm text-[#5A5A5A] dark:text-[#D4D4D8] bg-[#FAF8F5] dark:bg-[#1A1A1F] cursor-not-allowed"
                    />
                    <p className="mt-1 text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      {tr("Adera is currently built specifically for Ethiopia. Country of origin is fixed to Ethiopia.")}
                    </p>
                  </div>
                </div>

                {/* Quick Ethiopian City Pills + Live Ethiopia Map */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mr-1">
                      {tr("Quick Ethiopia city map:")}
                    </span>
                    {ETHIOPIAN_CITIES.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => {
                          setAncestralCity(c.name);
                          setOriginCoords({ lat: c.latitude, lng: c.longitude });
                          setOriginSuggestions([]);
                          setShowOriginDropdown(false);
                        }}
                        className={`rounded-full border px-2.5 py-0.5 text-[12px] transition ${
                          ancestralCity.trim().toLowerCase() === c.name.toLowerCase()
                            ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] font-semibold text-brand-ink"
                            : "border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>

                  <div className="overflow-hidden rounded-xl border border-[#D5C9B8] dark:border-[#34343C]">
                    <iframe
                      title={tr("Ethiopian family origin map")}
                      src={ethiopiaMapUrl}
                      className="h-44 w-full border-0"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2 text-[12px]">
                      <span className="text-[#736B5E] dark:text-[#A1A1AA]">
                        {hasSelectedOriginCoords
                          ? `${ancestralCity.trim() || fallbackOriginCenter.name}, Ethiopia (${activeMapLat.toFixed(4)}, ${activeMapLng.toFixed(4)})`
                          : `${tr("Ethiopia-centered map:")} ${fallbackOriginCenter.name}, Ethiopia`}
                      </span>
                      {ethiopiaNavUrl && (
                        <a
                          href={ethiopiaNavUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
                        >
                          <Navigation className="h-3 w-3" />
                          <span>{tr("Open in Maps")}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Motto / Description */}
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Family Motto or Heritage Note")}
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr("Preserving our elders' stories, coffee ceremonies, and photos for generations to come.")}
                  className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-sm text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] bg-white dark:bg-[#1A1A1F] transition-all resize-none"
                />
              </div>

              {/* Privacy Posture */}
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-2">
                  {tr("Privacy Setting")}
                </label>
                <div className="space-y-3">
                  <label className="flex items-start p-3.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] cursor-pointer hover:bg-[#F6F1E9]/50 dark:hover:bg-[#1A1A1F] transition-colors">
                    <input
                      type="radio"
                      name="privacy"
                      checked={privacyLevel === "PRIVATE"}
                      onChange={() => setPrivacyLevel("PRIVATE")}
                      className="mt-0.5 text-brand-ink focus:ring-[#C18B58]"
                    />
                    <div className="ml-3">
                      <span className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr("Private Family Circle (Recommended)")}
                      </span>
                      <span className="block text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5 font-light">
                        {tr("Invite-only and hidden from discovery searches. Admin review for tree edits and minor protection are enabled automatically.")}
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start p-3.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] cursor-pointer hover:bg-[#F6F1E9]/50 dark:hover:bg-[#1A1A1F] transition-colors">
                    <input
                      type="radio"
                      name="privacy"
                      checked={privacyLevel === "RESTRICTED"}
                      onChange={() => setPrivacyLevel("RESTRICTED")}
                      className="mt-0.5 text-brand-ink focus:ring-[#C18B58]"
                    />
                    <div className="ml-3">
                      <span className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {tr("Extended Kinship Discoverable")}
                      </span>
                      <span className="block text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5 font-light">
                        {tr("Relatives can find this family name in Join Family and submit a request to join. Your tree, members, stories, and photos stay hidden until an Admin approves them.")}
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-4 flex items-center justify-between">
                <Link
                  href="/families"
                  className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] transition-colors"
                >
                  {tr("Cancel")}
                </Link>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-2"
                >
                  <span>{tr("Continue to Invite Relatives")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 2: INVITE RELATIVES */}
        {step === 2 && (
          <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 sm:p-10 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_4px_24px_rgba(0,0,0,0.04)]">
            <div className="mb-8">
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Invite Relatives")} — {familyName}
              </h1>
              <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 font-light">
                {tr("Bring your family together across cities and generations. You can also do this anytime later.")}
              </p>
            </div>

            {errorMsg && (
              <div className="mb-6 p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="space-y-4">
              {invites.map((inv, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#F6F1E9]/40 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Relative")} #{idx + 1}
                    </span>
                    {invites.length > 1 && (
                      <button aria-label={tr("Remove")}
                        type="button"
                        onClick={() => removeInviteRow(idx)}
                        className="text-red-500 hover:text-red-700 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                        {tr("Full Name")}
                      </label>
                      <input
                        type="text"
                        value={inv.name}
                        onChange={(e) => updateInvite(idx, "name", e.target.value)}
                        placeholder={tr("e.g. Hana Mekonnen")}
                        className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#1A1A1F] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                        {tr("Email Address")}
                      </label>
                      <input
                        type="email"
                        value={inv.email}
                        onChange={(e) => updateInvite(idx, "email", e.target.value)}
                        placeholder={tr("hana@example.com")}
                        className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#1A1A1F] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                        {tr("Kinship Relation")}
                      </label>
                      <select
                        value={inv.kinshipRelation}
                        onChange={(e) => updateInvite(idx, "kinshipRelation", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                      >
                        <option value="Parent">{tr("Parent")}</option>
                        <option value="Grandparent">{tr("Grandparent")}</option>
                        <option value="Sibling">{tr("Sibling")}</option>
                        <option value="Child">{tr("Child")}</option>
                        <option value="Aunt">{tr("Aunt")}</option>
                        <option value="Uncle">{tr("Uncle")}</option>
                        <option value="Cousin">{tr("Cousin")}</option>
                        <option value="Spouse">{tr("Spouse / Partner")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">
                        {tr("Workspace Role")}
                      </label>
                      <select
                        value={inv.role}
                        onChange={(e) => updateInvite(idx, "role", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                      >
                        <option value="FAMILY_ADMIN">{tr("Admin (Can invite members, approve edits & manage settings)")}</option>
                        <option value="FAMILY_EDITOR">{tr("Editor (Can add persons, stories, events & upload photos)")}</option>
                        <option value="FAMILY_REVIEWER">{tr("Reviewer (Can approve tree proposals & guest uploads)")}</option>
                        <option value="FAMILY_VIEWER">{tr("Viewer (Read-only archive access)")}</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addInviteRow}
                className="w-full py-2.5 rounded-lg border border-dashed border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#5A5A5A] dark:text-[#A1A1AA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors flex items-center justify-center space-x-1.5"
              >
                <Plus className="w-3.5 h-3.5 text-brand-ink" />
                <span>{tr("Add Another Relative")}</span>
              </button>
            </div>

            {/* Actions */}
            <div className="pt-8 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] transition-colors"
              >
                &larr; {tr("Back to Details")}
              </button>
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => handleFinalSubmit(true)}
                  className="px-4 py-2.5 text-xs text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] transition-colors"
                >
                  {tr("Skip for Now")}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleFinalSubmit(false)}
                  className="px-6 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-2"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{tr("Finish & Open Workspace")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
