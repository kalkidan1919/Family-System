"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Plus,
  MapPin,
  X,
  Trash2,
  Loader2,
  AlertCircle,
  Edit3,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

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

export default function FamilyTimelinePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "";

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
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [milestones, setMilestones] = useState<Milestone[]>([]);

  const canCreate = ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
    access.roleCode
  );
  const canManageAll = ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN"].includes(access.roleCode);

  const loadMilestones = useCallback(async () => {
    if (!slug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/timeline/`);
    if (res.success && Array.isArray(res.data)) {
      const liveMilestones: Milestone[] = res.data.map((m: any) => ({
        id: m.id,
        year: String(m.year),
        rawDate: m.date || "",
        isApproximateDate: Boolean(m.is_approximate_date),
        exactDate: m.is_approximate_date ? `${tr("Circa")} ${m.year}` : m.date || String(m.year),
        title: m.title,
        location: m.location || "",
        category: BACKEND_TO_CATEGORY[m.category] || "COMMUNITY",
        description: m.description || "",
      }));
      setMilestones(liveMilestones);
    } else {
      setErrorMsg(res.error?.message || tr("Failed to load family timeline."));
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadMilestones();
  }, [loadMilestones]);

  const resetForm = () => {
    setEditingId(null);
    setNewTitle("");
    setNewYear("");
    setNewDate("");
    setIsApproximate(true);
    setNewLocation("Addis Ababa");
    setNewCategory("BIRTH");
    setNewDesc("");
  };

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (item: Milestone) => {
    setEditingId(item.id);
    setNewTitle(item.title);
    setNewYear(item.year);
    setNewDate(item.rawDate || "");
    setIsApproximate(item.isApproximateDate);
    setNewLocation(item.location || "");
    setNewCategory(item.category);
    setNewDesc(item.description || "");
    setShowModal(true);
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = parseInt(newYear, 10);
    if (!newTitle.trim() || !Number.isFinite(parsedYear)) {
      setErrorMsg(tr("Please enter a valid title and numeric year."));
      return;
    }
    setSaving(true);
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

    setSaving(false);
    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Could not save milestone."));
      return;
    }
    resetForm();
    setShowModal(false);
    await loadMilestones();
  };

  const handleDeleteMilestone = async (id: string) => {
    if (!confirm(tr("Remove this milestone from the family timeline?"))) return;
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/timeline/${id}/`, {
      method: "DELETE",
    });
    if (res.success) {
      setMilestones((prev) => prev.filter((m) => m.id !== id));
    } else {
      setErrorMsg(res.error?.message || tr("You do not have permission to delete this milestone."));
    }
  };

  const filtered = milestones.filter((m) => {
    const y = Number(m.year);
    if (selectedEra === "EARLY") return y < 1970;
    if (selectedEra === "MID") return y >= 1970 && y < 1990;
    if (selectedEra === "LATE") return y >= 1990 && y < 2010;
    if (selectedEra === "MODERN") return y >= 2010;
    return true;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] dark:border-[#342B22] pb-3 text-xs font-semibold">
        <Link
          href={`/${slug}/heritage`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] dark:text-[#B9AA95] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1814] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
        >
          {tr("Heritage Overview")}
        </Link>
        <Link
          href={`/${slug}/stories`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] dark:text-[#B9AA95] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1814] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
        >
          {tr("Stories & Oral Histories")}
        </Link>
        <span className="rounded-lg bg-[#FAF5EE] dark:bg-[#231D17] border border-[#EADBC8] dark:border-[#3D3328] px-3 py-1.5 text-[#9C6635] dark:text-[#E4BD88]">
          {tr("Historical Timeline")}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 border-b border-[#EAE3D6] dark:border-[#342B22] gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {tr("FAMILY CONTINUUM")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-0.5">
            {tr("Historical Timeline & Milestones")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light mt-1">
            {tr("Chronological continuum of births, marriages, migrations, and achievements.")}
          </p>
        </div>

        {canCreate && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr("Add Milestone")}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex border-b border-[#EAE3D6] dark:border-[#342B22] space-x-6 text-xs font-medium overflow-x-auto pb-2">
        {[
          { id: "ALL", label: `${tr("All Eras")} (${milestones.length})` },
          { id: "EARLY", label: tr("1940s–1960s (Foundational Roots)") },
          { id: "MID", label: tr("1970s–1980s (Migrations & Capital)") },
          { id: "LATE", label: tr("1990s–2000s (New Generations)") },
          { id: "MODERN", label: tr("2010s–Present (Living Heritage)") },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSelectedEra(tab.id)}
            className={`pb-2 transition-colors whitespace-nowrap ${
              selectedEra === tab.id
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
          <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
          <span>{tr("Loading timeline milestones...")}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#1D1814] p-10 text-center text-xs text-[#736B5E] dark:text-[#B9AA95]">
          {tr("No milestones recorded yet. Add your first family milestone above.")}
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-8 space-y-8 border-l-2 border-[#C18B58]/40 my-8">
          {filtered.map((item) => (
            <div key={item.id} className="relative group">
              <div className="w-4 h-4 rounded-full bg-[#C18B58] border-2 border-white dark:border-[#14110E] absolute -left-[33px] sm:-left-[41px] top-1.5 shadow-xs group-hover:scale-125 transition-transform" />

              <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm hover:shadow-md transition-all space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-serif text-2xl font-bold text-[#C18B58]">
                    {item.year}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FAF5EE] dark:bg-[#231D17] text-[#9C6635] dark:text-[#E4BD88] border border-[#EAE3D6] dark:border-[#342B22]">
                    {tr(item.category)}
                  </span>
                </div>

                <div>
                  <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#7A7A7A] dark:text-[#B9AA95] flex items-center mt-0.5">
                    <MapPin className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
                    {item.location ? `${item.location} · ` : ""}
                    {item.exactDate}
                  </p>
                </div>

                {item.description && (
                  <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light leading-relaxed">
                    {item.description}
                  </p>
                )}

                {canCreate && (
                  <div className="pt-2 border-t border-[#F6F1E9] dark:border-[#2B241D] flex items-center justify-end gap-4 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1 text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#C18B58] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{tr("Edit")}</span>
                    </button>
                    {canManageAll && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMilestone(item.id)}
                        className="inline-flex items-center gap-1 text-[#7A7A7A] dark:text-[#B9AA95] hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{tr("Remove")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1D1814] rounded-2xl max-w-md w-full p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-2xl space-y-5">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
                  {tr("TIMELINE REGISTRATION")}
                </span>
                <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-0.5">
                  {editingId ? tr("Edit Historical Milestone") : tr("Add Historical Milestone")}
                </h3>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-md text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMilestone} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Year")} *
                  </label>
                  <input
                    type="number"
                    required
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    placeholder="1974"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                    {tr("Category")}
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as Milestone["category"])}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]"
                  >
                    <option value="BIRTH">{tr("Birth")}</option>
                    <option value="WEDDING">{tr("Wedding")}</option>
                    <option value="MIGRATION">{tr("Migration")}</option>
                    <option value="COMMUNITY">{tr("Community / Reunion")}</option>
                    <option value="CULTURAL">{tr("Cultural Event")}</option>
                    <option value="ACHIEVEMENT">{tr("Achievement")}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#5A5A5A] dark:text-[#B9AA95]">
                  <input
                    type="checkbox"
                    checked={!isApproximate}
                    onChange={(e) => setIsApproximate(!e.target.checked)}
                    className="rounded border-[#D5C9B8] dark:border-[#34343C]"
                  />
                  <span>{tr("Specify exact calendar date")}</span>
                </label>
                {!isApproximate && (
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => {
                      setNewDate(e.target.value);
                      if (e.target.value && e.target.value.length >= 4) {
                        setNewYear(e.target.value.slice(0, 4));
                      }
                    }}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]"
                  />
                )}
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Milestone Title")} *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={tr("e.g. Enkutatash Celebration in Gondar")}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Location / City")}
                </label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Description")}
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={tr("Tell what occurred during this milestone...")}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-[#2B2B2B] dark:text-[#F4EDE2] resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-[#5A5A5A] dark:text-[#B9AA95] hover:bg-[#F6F1E9] dark:hover:bg-[#14110E]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-70"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingId ? tr("Update Milestone") : tr("Save Milestone")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
