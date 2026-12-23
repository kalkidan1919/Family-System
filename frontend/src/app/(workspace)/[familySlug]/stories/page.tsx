"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Mic,
  Plus,
  Search,
  ArrowRight,
  Coffee,
  Loader2,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

interface StoryItem {
  id: string;
  title: string;
  amharicTitle?: string;
  storyteller: string;
  role: string;
  date: string;
  status: string;
  category: "AUDIO" | "RECIPE" | "MIGRATION" | "MEMOIR";
  durationOrReadTime: string;
  excerpt: string;
  hasAudio: boolean;
  avatarColor: string;
}

export default function FamilyStoriesPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();

  const [activeCategory, setActiveCategory] = useState<"ALL" | "AUDIO" | "RECIPE" | "MIGRATION" | "MEMOIR">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreateStory = ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
    access.roleCode
  );

  useEffect(() => {
    let active = true;
    async function loadStories() {
      if (!slug) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/`);
      if (!active) return;
      if (res.success && Array.isArray(res.data)) {
        const liveItems: StoryItem[] = res.data.map((s: any) => ({
          id: s.slug || s.id,
          title: s.title,
          amharicTitle: s.title_amharic,
          storyteller: s.narrator_name || s.author_name || tr("Family Elder"),
          role: s.era || tr("Heritage Oral Record"),
          date: new Date(s.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }),
          status: s.status || "PUBLISHED",
          category:
            s.category === "ORAL_HISTORY"
              ? "AUDIO"
              : s.category === "RECIPE"
              ? "RECIPE"
              : s.category === "MIGRATION"
              ? "MIGRATION"
              : "MEMOIR",
          durationOrReadTime: s.audio_duration_seconds
            ? `${Math.max(1, Math.round(s.audio_duration_seconds / 60))} ${tr("min audio")}`
            : s.audio_url
            ? tr("Voice Recording")
            : tr("Written Story"),
          excerpt: s.summary || (s.content ? `${s.content.slice(0, 160)}${s.content.length > 160 ? "..." : ""}` : ""),
          hasAudio: Boolean(s.audio_url),
          avatarColor: s.audio_url ? "bg-[#A75D5D]" : "bg-[#C18B58]",
        }));
        setStories(liveItems);
      } else {
        setErrorMsg(res.error?.message || tr("Failed to load family stories."));
      }
      setLoading(false);
    }
    loadStories();
    return () => {
      active = false;
    };
  }, [slug]);

  const filtered = stories.filter((s) => {
    const matchesCat =
      activeCategory === "ALL" ||
      (activeCategory === "AUDIO" ? s.hasAudio || s.category === "AUDIO" : s.category === activeCategory);
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      s.title.toLowerCase().includes(q) ||
      (s.amharicTitle || "").toLowerCase().includes(q) ||
      s.storyteller.toLowerCase().includes(q) ||
      s.excerpt.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] dark:border-[#342B22] pb-3 text-xs font-semibold">
        <Link
          href={`/${slug}/heritage`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] dark:text-[#B9AA95] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1814] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
        >
          {tr("Heritage Overview")}
        </Link>
        <span className="rounded-lg bg-[#FAF5EE] dark:bg-[#231D17] border border-[#EADBC8] dark:border-[#3D3328] px-3 py-1.5 text-[#9C6635] dark:text-[#E4BD88]">
          {tr("Stories & Oral Histories")}
        </span>
        <Link
          href={`/${slug}/timeline`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] dark:text-[#B9AA95] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1814] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2]"
        >
          {tr("Historical Timeline")}
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 border-b border-[#EAE3D6] dark:border-[#342B22] gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#B9AA95] font-semibold">
            {tr("HERITAGE ARCHIVE")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] mt-0.5">
            {tr("Family Stories & Oral Histories")}
          </h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light mt-1">
            {tr("Preserve elder audio memoirs, traditional recipes, folklore, and family migration stories.")}
          </p>
        </div>

        {canCreateStory && (
          <Link
            href={`/${slug}/stories/new`}
            className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr("Record or Write Story")}</span>
          </Link>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex border-b sm:border-none border-[#EAE3D6] dark:border-[#342B22] space-x-6 text-xs font-medium w-full sm:w-auto overflow-x-auto pb-2 sm:pb-0">
          <button
            onClick={() => setActiveCategory("ALL")}
            className={`transition-colors whitespace-nowrap pb-1 ${
              activeCategory === "ALL"
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("All Stories")} ({stories.length})
          </button>
          <button
            onClick={() => setActiveCategory("AUDIO")}
            className={`transition-colors whitespace-nowrap pb-1 flex items-center space-x-1 ${
              activeCategory === "AUDIO"
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            <Mic className="w-3 h-3 text-[#C18B58]" />
            <span>{tr("Voice Memos")}</span>
          </button>
          <button
            onClick={() => setActiveCategory("RECIPE")}
            className={`transition-colors whitespace-nowrap pb-1 flex items-center space-x-1 ${
              activeCategory === "RECIPE"
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            <Coffee className="w-3 h-3 text-[#C18B58]" />
            <span>{tr("Traditions & Recipes")}</span>
          </button>
          <button
            onClick={() => setActiveCategory("MIGRATION")}
            className={`transition-colors whitespace-nowrap pb-1 ${
              activeCategory === "MIGRATION"
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("Migrations")}
          </button>
          <button
            onClick={() => setActiveCategory("MEMOIR")}
            className={`transition-colors whitespace-nowrap pb-1 ${
              activeCategory === "MEMOIR"
                ? "text-[#2B2B2B] dark:text-[#F4EDE2] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] dark:text-[#B9AA95] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("Biographies & Memoirs")}
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#7A7A7A] dark:text-[#A1A1AA]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Search stories or teller...")}
            className="w-full pl-8 pr-3.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#1D1814] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#7A7A7A] dark:text-[#A1A1AA]">
          <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
          <span>{tr("Loading stories...")}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#1D1814] p-12 text-center space-y-2">
          <BookOpen className="w-7 h-7 text-[#C18B58] mx-auto" />
          <p className="text-sm font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
            {stories.length === 0
              ? tr("No family stories recorded yet.")
              : tr("No stories match your filter.")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((story) => (
            <div
              key={story.id}
              className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 group"
            >
              <div>
                <div className="flex items-center justify-between mb-3 pb-3 border-b border-[#F6F1E9] dark:border-[#2B241D]">
                  <div className="flex items-center space-x-2.5">
                    <div
                      className={`w-8 h-8 rounded-full ${story.avatarColor} text-white flex items-center justify-center font-serif font-bold text-xs shadow-xs`}
                    >
                      {story.storyteller.charAt(0)}
                    </div>
                    <div>
                      <h5 className="font-semibold text-xs text-[#2B2B2B] dark:text-[#F4EDE2]">
                        {story.storyteller}
                      </h5>
                      <span className="text-[10px] text-[#7A7A7A] dark:text-[#B9AA95]">{story.role}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {story.status === "DRAFT" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-bold">
                        {tr("Draft")}
                      </span>
                    )}
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F6F1E9] dark:bg-[#2A231B] text-[#7A7A7A] dark:text-[#B9AA95] font-medium border border-[#EAE3D6] dark:border-[#342B22]">
                      {story.durationOrReadTime}
                    </span>
                  </div>
                </div>

                <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] group-hover:text-[#C18B58] transition-colors leading-snug">
                  {story.title}
                </h3>
                {story.amharicTitle && (
                  <p className="font-serif text-xs text-[#7A7A7A] dark:text-[#B9AA95] italic mt-0.5">
                    {story.amharicTitle}
                  </p>
                )}
                <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light leading-relaxed mt-2.5 line-clamp-3">
                  {story.excerpt}
                </p>
              </div>

              <div className="pt-3 border-t border-[#F6F1E9] dark:border-[#2B241D] flex items-center justify-between text-xs">
                <span className="text-[10px] text-[#7A7A7A] dark:text-[#B9AA95]">{story.date}</span>
                <Link
                  href={`/${slug}/stories/${story.id}`}
                  className="inline-flex items-center font-semibold text-[#C18B58] hover:underline space-x-1"
                >
                  <span>{story.hasAudio ? tr("Listen & Read") : tr("Read Story")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
