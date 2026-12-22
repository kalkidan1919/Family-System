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
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface Milestone {
  id: string;
  year: string;
  exactDate?: string;
  title: string;
  location: string;
  category: "BIRTH" | "WEDDING" | "MIGRATION" | "REUNION" | "ACHIEVEMENT";
  description: string;
}

export default function FamilyTimelinePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const [selectedEra, setSelectedEra] = useState<string>("ALL");
  const [showAddModal, setShowAddModal] = useState(false);

  // New milestone form
  const [newYear, setNewYear] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newLocation, setNewLocation] = useState("Addis Ababa");
  const [newCategory, setNewCategory] = useState<Milestone["category"]>("BIRTH");
  const [newDesc, setNewDesc] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [milestones, setMilestones] = useState<Milestone[]>([]);

  const loadMilestones = useCallback(async () => {
    if (!slug) return;
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/timeline/`);
    if (res.success && Array.isArray(res.data)) {
      const liveMilestones: Milestone[] = res.data.map((m: any) => ({
        id: m.id,
        year: String(m.year),
        exactDate: m.is_approximate_date ? `Circa ${m.year}` : m.date || String(m.year),
        title: m.title,
        location: m.location || "",
        category: (
          m.category === "FOUNDATION"
            ? "ACHIEVEMENT"
            : m.category === "MARRIAGE"
            ? "WEDDING"
            : m.category
        ) as Milestone["category"],
        description: m.description || "",
      }));
      setMilestones(liveMilestones);
    }
  }, [slug]);

  useEffect(() => {
    loadMilestones();
  }, [loadMilestones]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle || !newYear) return;
    setSaving(true);
    setErrorMsg(null);

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/timeline/`, {
      method: "POST",
      body: JSON.stringify({
        title: newTitle.trim(),
        year: parseInt(newYear, 10),
        location: newLocation.trim(),
        category:
          newCategory === "WEDDING"
            ? "MARRIAGE"
            : newCategory === "ACHIEVEMENT"
            ? "FOUNDATION"
            : newCategory,
        description: newDesc.trim(),
        is_approximate_date: true,
      }),
    });

    setSaving(false);
    if (!res.success) {
      setErrorMsg(res.error?.message || tr("Could not save milestone."));
      return;
    }
    setNewTitle("");
    setNewYear("");
    setNewDesc("");
    setShowAddModal(false);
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
      {/* SUB-NAVIGATION TABS (Consolidated Heritage & Stories / Timeline) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] pb-3 text-xs font-semibold">
        <Link
          href={`/${slug}/heritage`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Heritage Overview")}
        </Link>
        <Link
          href={`/${slug}/stories`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Stories & Oral Histories")}
        </Link>
        <span className="rounded-lg bg-[#FAF5EE] border border-[#EADBC8] px-3 py-1.5 text-[#9C6635]">
          {tr("Historical Timeline")}
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 border-b border-[#EAE3D6] gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
            {tr("FAMILY CONTINUUM")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] mt-0.5">
            {tr("Historical Timeline & Milestones")}
          </h1>
          <p className="text-xs text-[#5A5A5A] font-light mt-1">
            {tr("Chronological continuum of births, marriages, migrations, and achievements.")}
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr("Add Milestone")}</span>
        </button>
      </div>

      {/* Error Feedback */}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Era Filter Bar */}
      <div className="flex border-b border-[#EAE3D6] space-x-6 text-xs font-medium overflow-x-auto pb-2">
        <button
          onClick={() => setSelectedEra("ALL")}
          className={`pb-2 transition-colors whitespace-nowrap ${
            selectedEra === "ALL"
              ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("All Eras")} ({milestones.length})
        </button>
        <button
          onClick={() => setSelectedEra("EARLY")}
          className={`pb-2 transition-colors whitespace-nowrap ${
            selectedEra === "EARLY"
              ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("1940s–1960s (Foundational Roots)")}
        </button>
        <button
          onClick={() => setSelectedEra("MID")}
          className={`pb-2 transition-colors whitespace-nowrap ${
            selectedEra === "MID"
              ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("1970s–1980s (Migrations & Capital)")}
        </button>
        <button
          onClick={() => setSelectedEra("LATE")}
          className={`pb-2 transition-colors whitespace-nowrap ${
            selectedEra === "LATE"
              ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("1990s–2000s (New Generations)")}
        </button>
        <button
          onClick={() => setSelectedEra("MODERN")}
          className={`pb-2 transition-colors whitespace-nowrap ${
            selectedEra === "MODERN"
              ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          {tr("2010s–Present (Living Heritage)")}
        </button>
      </div>

      {/* CONTINUUM VERTICAL TIMELINE */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D5C9B8] bg-white p-10 text-center text-xs text-[#736B5E]">
          {tr("No milestones recorded yet. Add your first family milestone above.")}
        </div>
      ) : null}

      {/* CONTINUUM VERTICAL TIMELINE */}
      <div className="relative pl-6 sm:pl-8 space-y-8 border-l-2 border-[#C18B58]/40 my-8">
        {filtered.map((item) => (
          <div key={item.id} className="relative group">
            {/* Timeline Marker Dot */}
            <div className="w-4 h-4 rounded-full bg-[#C18B58] border-2 border-white absolute -left-[33px] sm:-left-[41px] top-1.5 shadow-xs group-hover:scale-125 transition-transform" />

            {/* Content Card */}
            <div className="bg-white rounded-2xl p-6 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)] transition-all space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-serif text-2xl font-bold text-[#C18B58]">
                  {item.year}
                </span>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    item.category === "BIRTH"
                      ? "bg-blue-100 text-blue-800"
                      : item.category === "WEDDING"
                      ? "bg-purple-100 text-purple-800"
                      : item.category === "MIGRATION"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {item.category}
                </span>
              </div>

              <div>
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
                  {item.title}
                </h3>
                <p className="text-xs text-[#7A7A7A] flex items-center mt-0.5">
                  <MapPin className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
                  {item.location} · {item.exactDate}
                </p>
              </div>

              <p className="text-xs text-[#5A5A5A] font-light leading-relaxed">
                {item.description}
              </p>

              <div className="pt-2 border-t border-[#F6F1E9] flex items-center justify-end text-[11px]">
                <button
                  type="button"
                  onClick={() => handleDeleteMilestone(item.id)}
                  className="inline-flex items-center gap-1 text-[#7A7A7A] hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr("Remove")}</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ADD MILESTONE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-8 border border-[#EAE3D6] shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
                  {tr("TIMELINE REGISTRATION")}
                </span>
                <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] mt-0.5">
                  {tr("Add Historical Milestone")}
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-md text-[#7A7A7A] hover:text-[#2B2B2B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddMilestone} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">
                    {tr("Year")} *
                  </label>
                  <input
                    type="text"
                    required
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    placeholder={tr("1974")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">
                    {tr("Category")}
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as Milestone["category"])}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="BIRTH">{tr("Birth")}</option>
                    <option value="WEDDING">{tr("Wedding")}</option>
                    <option value="MIGRATION">{tr("Migration")}</option>
                    <option value="REUNION">{tr("Reunion")}</option>
                    <option value="ACHIEVEMENT">{tr("Achievement")}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">
                  {tr("Milestone Title")} *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={tr("e.g. Enkutatash Celebration in Gondar")}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">
                  {tr("Location / City")}
                </label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">
                  {tr("Description")}
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={tr("Tell what occurred during this milestone...")}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-md border border-[#D5C9B8] text-[#5A5A5A] hover:bg-[#F6F1E9]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-70"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{tr("Save Milestone")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
