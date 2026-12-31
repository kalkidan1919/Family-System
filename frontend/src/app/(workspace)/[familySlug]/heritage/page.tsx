"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import {
  BookOpen,
  Mic,
  ArrowRight,
  Plus,
  Clock,
  Compass,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  MapPin,
  Edit3,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

interface StorySummary {
  id: string;
  slug?: string;
  title: string;
  title_amharic?: string;
  narrator_name?: string;
  author_name?: string;
  era?: string;
  summary?: string;
  content?: string;
  audio_url?: string;
}

interface Milestone {
  id: string;
  year: string;
  rawDate?: string;
  isApproximateDate: boolean;
  exactDate: string;
  title: string;
  location: string;
  category: "BIRTH" | "WEDDING" | "MIGRATION" | "COMMUNITY" | "ACHIEVEMENT" | "CULTURAL";
  description: string;
}

const CATEGORY_TO_BACKEND: Record<Milestone["category"], string> = {
  BIRTH: "BIRTH",
  WEDDING: "MARRIAGE",
  MIGRATION: "MIGRATION",
  COMMUNITY: "COMMUNITY",
  ACHIEVEMENT: "FOUNDATION",
  CULTURAL: "CULTURAL",
};

const BACKEND_TO_CATEGORY: Record<string, Milestone["category"]> = {
  FOUNDATION: "ACHIEVEMENT",
  MARRIAGE: "WEDDING",
  MIGRATION: "MIGRATION",
  BIRTH: "BIRTH",
  ACADEMIC: "ACHIEVEMENT",
  COMMUNITY: "COMMUNITY",
  CULTURAL: "CULTURAL",
};

export default function FamilyHeritagePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "";

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [familyInfo, setFamilyInfo] = useState<{
    name?: string;
    origin_city?: string;
    origin_country?: string;
    description?: string;
    cover_image_url?: string;
  } | null>(null);
  const [overview, setOverview] = useState<{
    featured_stories: StorySummary[];
    audio_memoirs: StorySummary[];
    milestones: any[];
    total_stories: number;
    total_audio_recordings: number;
    total_milestones: number;
  } | null>(null);

  // Integrated Milestones State (replaces standalone Timeline page)
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [selectedEra, setSelectedEra] = useState<string>("ALL");
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newYear, setNewYear] = useState("");
  const [newDate, setNewDate] = useState("");
  const [isApproximate, setIsApproximate] = useState(true);
  const [newTitle, setNewTitle] = useState("");
  const [newLocation, setNewLocation] = useState("Addis Ababa");
  const [newCategory, setNewCategory] = useState<Milestone["category"]>("BIRTH");
  const [newDesc, setNewDesc] = useState("");
  const [savingMilestone, setSavingMilestone] = useState(false);

  const canManageMilestones = ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
    access.roleCode
  );

  const loadHeritage = useCallback(async () => {
    if (!slug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const [famRes, overRes, tlRes] = await Promise.all([
      apiRequest<any>(`/api/v1/families/by-slug/${slug}`),
      apiRequest<any>(`/api/v1/families/by-slug/${slug}/heritage/overview/`),
      apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/timeline/`),
    ]);
    if (famRes.success && famRes.data) setFamilyInfo(famRes.data);
    if (overRes.success && overRes.data) {
      setOverview(overRes.data);
    } else {
      setErrorMsg(overRes.error?.message || tr("Failed to load heritage overview."));
    }
    if (tlRes.success && Array.isArray(tlRes.data)) {
      setMilestones(
        tlRes.data.map((m: any) => ({
          id: m.id,
          year: String(m.year || ""),
          rawDate: m.date || "",
          isApproximateDate: Boolean(m.is_approximate_date ?? !m.date),
          exactDate: m.date ? `${m.date}${m.ethiopian_date ? ` (${m.ethiopian_date})` : ""}` : String(m.year || ""),
          title: m.title,
          location: m.location || "",
          category: BACKEND_TO_CATEGORY[m.category] || "COMMUNITY",
          description: m.description || "",
        }))
      );
    }
    setLoading(false);
  }, [slug, tr]);

  useEffect(() => {
    loadHeritage();
  }, [loadHeritage]);

  const resetMilestoneForm = () => {
    setEditingId(null);
    setNewYear("");
    setNewDate("");
    setIsApproximate(true);
    setNewTitle("");
    setNewLocation("Addis Ababa");
    setNewCategory("BIRTH");
    setNewDesc("");
  };

  const openEditMilestone = (m: Milestone) => {
    setEditingId(m.id);
    setNewYear(m.year);
    setNewDate(m.rawDate || "");
    setIsApproximate(m.isApproximateDate);
    setNewTitle(m.title);
    setNewLocation(m.location);
    setNewCategory(m.category);
    setNewDesc(m.description);
    setShowModal(true);
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const parsedYear = Number(newYear) || (newDate ? Number(newDate.slice(0, 4)) : new Date().getFullYear());
    setSavingMilestone(true);
    setErrorMsg(null);
    const payload: Record<string, any> = {
      title: newTitle.trim(),
      year: parsedYear,
      date: !isApproximate && newDate ? newDate : null,
      location: newLocation.trim(),
      category: CATEGORY_TO_BACKEND[newCategory] || "COMMUNITY",
      description: newDesc.trim(),
      is_approximate_date: isApproximate,
    };
    const url = editingId
      ? `/api/v1/families/by-slug/${slug}/timeline/${editingId}/`
      : `/api/v1/families/by-slug/${slug}/timeline/`;
    const res = await apiRequest(url, {
      method: editingId ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    });
    setSavingMilestone(false);
    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Could not save milestone."));
      return;
    }
    resetMilestoneForm();
    setShowModal(false);
    await loadHeritage();
  };

  const handleDeleteMilestone = async (id: string) => {
    if (!confirm(tr("Remove this milestone from your family heritage?"))) return;
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/timeline/${id}/`, {
      method: "DELETE",
    });
    if (res.success) {
      setMilestones((prev) => prev.filter((m) => m.id !== id));
    } else {
      setErrorMsg(res.error?.message || tr("You do not have permission to delete this milestone."));
    }
  };

  const filteredMilestones = milestones.filter((m) => {
    const yr = Number(m.year) || 0;
    if (selectedEra === "PRE_1960") return yr > 0 && yr < 1960;
    if (selectedEra === "1960_1989") return yr >= 1960 && yr <= 1989;
    if (selectedEra === "1990_PLUS") return yr >= 1990;
    return true;
  });

  const familyName =
    familyInfo?.name ||
    slug
      .split("-")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const originLabel = [familyInfo?.origin_city, familyInfo?.origin_country].filter(Boolean).join(", ");
  const coverImage = resolveMediaUrl(familyInfo?.cover_image_url || access.coverImageUrl);

  return (
    <div className="space-y-8 pb-20">
      {/* SUB-NAVIGATION TABS (Consolidated Heritage, Stories & Milestones) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] dark:border-[#242429] pb-3 text-xs font-semibold">
        <span className="rounded-lg bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EADBC8] px-3 py-1.5 text-[#9C6635] dark:text-[#E4BD88]">
          {tr("Heritage & Milestones")}
        </span>
        <Link
          href={`/${slug}/stories`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
        >
          {tr("Stories & Oral Histories")}
        </Link>
      </div>

      {/* HERO COVER */}
      <div className="kk-banner relative rounded-3xl overflow-hidden bg-[#1D140D] text-white p-8 sm:p-12 border border-[#EAE3D6] shadow-sm">
        <div className="absolute inset-0 z-0">
          {coverImage ? (
            <img
              src={coverImage}
              alt={familyName}
              className="w-full h-full object-cover opacity-35 mix-blend-overlay"
            />
          ) : (
            <Image
              src="/assets/images/hero-family.jpeg"
              alt="Family gathered together"
              fill
              className="object-cover object-center opacity-30 mix-blend-overlay"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#120D0A] via-[#120D0A]/75 to-[#120D0A]/25" />
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-6">
          {coverImage && (
            <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-white/30 shadow-lg shrink-0 bg-black/30">
              <img src={coverImage} alt={familyName} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="max-w-2xl space-y-4">
            {originLabel && (
              <div className="inline-flex items-center space-x-2 text-[11px] uppercase tracking-widest px-2.5 py-1 rounded bg-white/10 text-[#EAE3D6] font-semibold border border-white/20">
                <Compass className="w-3.5 h-3.5 text-brand-ink" />
                <span>{originLabel.toUpperCase()}</span>
              </div>
            )}

            <h1 className="font-serif text-3xl sm:text-5xl font-normal leading-tight">
              {familyName} {tr("Heritage")}
            </h1>

            <p className="text-xs sm:text-sm text-[#EAE3D6] font-light leading-relaxed max-w-xl">
              {familyInfo?.description ||
                tr("Oral histories, elders' voice recordings, historical milestones, and preserved family photographs.")}
            </p>

            <div className="pt-2 flex flex-wrap gap-3">
              {canManageMilestones && (
                <>
                  <Link
                    href={`/${slug}/stories/new`}
                    className="inline-flex items-center px-4 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr("Write or Record Story")}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      resetMilestoneForm();
                      setShowModal(true);
                    }}
                    className="inline-flex items-center px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors space-x-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{tr("Add Milestone")}</span>
                  </button>
                </>
              )}
              <Link
                href={`/${slug}/memories`}
                className="inline-flex items-center px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors space-x-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{tr("Memory Vault")}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 space-x-2 text-[#6B6B6B] dark:text-[#B9AA95] text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-brand-ink" />
          <span>{tr("Loading heritage overview...")}</span>
        </div>
      ) : (
        <>
          {/* REAL STATS SUMMARY */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href={`/${slug}/stories`}
              className="bg-white dark:bg-[#1D1814] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#342B22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[12px] uppercase tracking-wider text-[#6B6B6B] dark:text-[#B9AA95] font-semibold">
                  {tr("Written Stories")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
                  {overview?.total_stories ?? 0}
                </p>
              </div>
              <BookOpen className="w-7 h-7 text-brand-ink" />
            </Link>

            <Link
              href={`/${slug}/stories`}
              className="bg-white dark:bg-[#1D1814] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#342B22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[12px] uppercase tracking-wider text-[#6B6B6B] dark:text-[#B9AA95] font-semibold">
                  {tr("Voice Recordings")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
                  {overview?.total_audio_recordings ?? 0}
                </p>
              </div>
              <Mic className="w-7 h-7 text-brand-ink" />
            </Link>

            <a
              href="#family-milestones"
              className="bg-white dark:bg-[#1D1814] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#342B22] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[12px] uppercase tracking-wider text-[#6B6B6B] dark:text-[#B9AA95] font-semibold">
                  {tr("Historical Milestones")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-1">
                  {milestones.length}
                </p>
              </div>
              <Clock className="w-7 h-7 text-brand-ink" />
            </a>
          </div>

          {/* FEATURED STORIES */}
          <div className="space-y-4">
            <div className="flex items-end justify-between pb-3 border-b border-[#EAE3D6] dark:border-[#342B22]">
              <div>
                <span className="text-[11px] uppercase font-bold tracking-widest text-[#6B6B6B] dark:text-[#B9AA95]">
                  {tr("ORAL HISTORIES & MEMOIRS")}
                </span>
                <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-0.5">
                  {tr("Stories & Voices")}
                </h2>
              </div>
              <Link href={`/${slug}/stories`} className="text-xs font-semibold text-brand-ink hover:underline">
                {tr("View all stories")} &rarr;
              </Link>
            </div>

            {!overview || overview.featured_stories.length === 0 ? (
              <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-12 border border-dashed border-[#D5C9B8] dark:border-[#3D3328] text-center space-y-3">
                <p className="text-sm font-medium text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {tr("No family stories have been recorded yet.")}
                </p>
                <p className="text-xs text-[#6B6B6B] dark:text-[#B9AA95] max-w-md mx-auto">
                  {tr("Invite grandparents and elders to record voice memories or write down how your family began.")}
                </p>
                {canManageMilestones && (
                  <Link
                    href={`/${slug}/stories/new`}
                    className="inline-flex items-center px-4 py-2 rounded-md bg-brand text-white text-xs font-semibold hover:bg-brand-dark"
                  >
                    {tr("Add First Story")}
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {overview.featured_stories.map((story) => (
                  <Link
                    key={story.id}
                    href={`/${slug}/stories/${story.id}`}
                    className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#342B22] hover:border-[#C18B58] hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      {story.era && (
                        <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F6F1E9] dark:bg-[#14110E] text-brand-ink">
                          {story.era}
                        </span>
                      )}
                      <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2] line-clamp-2">
                        {story.title}
                      </h3>
                      <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light line-clamp-3">
                        {story.summary || story.content || ""}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-[#F4F0E8] text-[12px] text-[#6B6B6B] dark:text-[#B9AA95]">
                      <span>{story.narrator_name || story.author_name || tr("Family Author")}</span>
                      <span className="text-brand-ink font-semibold inline-flex items-center">
                        {tr("Read story")} <ArrowRight className="w-3 h-3 ml-1" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* INTEGRATED HISTORICAL MILESTONES SECTION (Replaces duplicated Timeline page) */}
          <div id="family-milestones" className="space-y-5 scroll-mt-20">
            <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#EAE3D6] dark:border-[#342B22]">
              <div>
                <span className="text-[11px] uppercase font-bold tracking-widest text-[#6B6B6B] dark:text-[#B9AA95]">
                  {tr("GENERATIONAL CHRONICLE")}
                </span>
                <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-0.5">
                  {tr("Historical Milestones & Eras")}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: "ALL", label: `${tr("All Eras")} (${milestones.length})` },
                  { id: "PRE_1960", label: tr("Before 1960") },
                  { id: "1960_1989", label: "1960–1989" },
                  { id: "1990_PLUS", label: tr("1990–Present") },
                ].map((era) => (
                  <button
                    key={era.id}
                    type="button"
                    onClick={() => setSelectedEra(era.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      selectedEra === era.id
                        ? "bg-brand text-white"
                        : "border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] text-[#6B6B6B] dark:text-[#B9AA95] hover:border-[#C18B58]"
                    }`}
                  >
                    {era.label}
                  </button>
                ))}
                {canManageMilestones && (
                  <button
                    type="button"
                    onClick={() => {
                      resetMilestoneForm();
                      setShowModal(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2B2B2B] dark:bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {tr("Add Milestone")}
                  </button>
                )}
              </div>
            </div>

            {filteredMilestones.length === 0 ? (
              <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-10 border border-dashed border-[#D5C9B8] dark:border-[#3D3328] text-center space-y-3">
                <p className="text-sm font-medium text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {tr("No historical milestones recorded for this era yet.")}
                </p>
                {canManageMilestones && (
                  <button
                    type="button"
                    onClick={() => {
                      resetMilestoneForm();
                      setShowModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#14110E]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {tr("Add First Milestone")}
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredMilestones.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-[#1D1814] p-5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-xl font-bold text-brand-ink">{m.exactDate || m.year}</span>
                        <span className="rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#9C6635] dark:text-[#E4BD88]">
                          {tr(m.category)}
                        </span>
                      </div>
                      <h3 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#F4EDE2]">{m.title}</h3>
                      {m.location && (
                        <p className="inline-flex items-center gap-1 text-[12px] text-[#6B6B6B] dark:text-[#B9AA95]">
                          <MapPin className="w-3 h-3 text-brand-ink" />
                          {m.location}
                        </p>
                      )}
                      {m.description && (
                        <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light line-clamp-3">
                          {m.description}
                        </p>
                      )}
                    </div>

                    {canManageMilestones && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F4F0E8] dark:border-[#2C241D]">
                        <button
                          type="button"
                          onClick={() => openEditMilestone(m)}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-brand-ink"
                        >
                          <Edit3 className="w-3 h-3" />
                          {tr("Edit")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMilestone(m.id)}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-red-600"
                        >
                          <Trash2 className="w-3 h-3" />
                          {tr("Delete")}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* ADD / EDIT MILESTONE MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAE3D6] dark:border-[#342B22]">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {editingId ? tr("Edit Historical Milestone") : tr("Add Historical Milestone")}
              </h3>
              <button aria-label={tr("Close")}
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-[#6B6B6B] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#14110E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMilestone} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Milestone Title *")}
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={tr("e.g. Family move from Gondar to Addis Ababa")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Year *")}
                  </label>
                  <input
                    type="number"
                    min={1700}
                    max={2030}
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    placeholder="1974"
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Category")}
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as Milestone["category"])}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                  >
                    <option value="BIRTH">{tr("Birth / Lineage")}</option>
                    <option value="WEDDING">{tr("Marriage / Union")}</option>
                    <option value="MIGRATION">{tr("Migration / Move")}</option>
                    <option value="ACHIEVEMENT">{tr("Foundation / Milestone")}</option>
                    <option value="CULTURAL">{tr("Cultural / Tradition")}</option>
                    <option value="COMMUNITY">{tr("Community")}</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-[#5A5A5A] dark:text-[#B9AA95]">
                <input
                  type="checkbox"
                  checked={isApproximate}
                  onChange={(e) => setIsApproximate(e.target.checked)}
                />
                {tr("Approximate year only (no exact calendar date)")}
              </label>

              {!isApproximate && (
                <div>
                  <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Exact Date")}
                  </label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Location")}
                </label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder={tr("e.g. Addis Ababa, Ethiopia")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Story / Notes")}
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={tr("Describe why this historical moment mattered to your family...")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#14110E] px-3.5 py-2.5 text-[#2B2B2B] dark:text-[#F4EDE2]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#342B22] px-4 py-2 font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingMilestone}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  {savingMilestone && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingId ? tr("Save Changes") : tr("Save Milestone")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
