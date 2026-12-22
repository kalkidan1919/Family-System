"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  BookOpen,
  Mic,
  Plus,
  Search,
  Filter,
  Play,
  Clock,
  Sparkles,
  ArrowRight,
  Coffee,
  Heart,
  Loader2,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

interface StoryItem {
  id: string;
  title: string;
  amharicTitle?: string;
  storyteller: string;
  role: string;
  date: string;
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

  const [activeCategory, setActiveCategory] = useState<"ALL" | "AUDIO" | "RECIPE" | "MIGRATION" | "MEMOIR">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [stories, setStories] = useState<StoryItem[]>([]);

  useEffect(() => {
    async function loadStories() {
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/`);
      if (res.success && Array.isArray(res.data)) {
        const liveItems: StoryItem[] = res.data.map((s: any) => ({
          id: s.slug || s.id,
          title: s.title,
          amharicTitle: s.title_amharic,
          storyteller: s.narrator_name || s.author_name || tr("Family Elder"),
          role: s.era || tr("Heritage Oral Record"),
          date: new Date(s.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          category: s.category === "ORAL_HISTORY" ? "AUDIO" : s.category === "RECIPE" ? "RECIPE" : s.category === "MIGRATION" ? "MIGRATION" : "MEMOIR",
          durationOrReadTime: s.audio_duration_seconds
            ? `${Math.max(1, Math.round(s.audio_duration_seconds / 60))} ${tr("min audio")}`
            : tr("5 min read"),
          excerpt: s.summary || s.content?.slice(0, 160) + "...",
          hasAudio: Boolean(s.audio_url),
          avatarColor: s.audio_url ? "bg-[#A75D5D]" : "bg-[#C18B58]",
        }));
        setStories(liveItems);
      }
    }
    loadStories();
  }, [slug]);

  const filtered = stories.filter((s) => {
    const matchesCat = activeCategory === "ALL" || s.category === activeCategory;
    const matchesSearch =
      s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.storyteller.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.excerpt.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-8 pb-16">
      {/* SUB-NAVIGATION TABS (Consolidated Heritage & Stories / Timeline) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] pb-3 text-xs font-semibold">
        <Link
          href={`/${slug}/heritage`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Heritage Overview")}
        </Link>
        <span className="rounded-lg bg-[#FAF5EE] border border-[#EADBC8] px-3 py-1.5 text-[#9C6635]">
          {tr("Stories & Oral Histories")}
        </span>
        <Link
          href={`/${slug}/timeline`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Historical Timeline")}
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 border-b border-[#EAE3D6] gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
            {tr("HERITAGE ARCHIVE")}
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] mt-0.5">
            {tr("Family Stories & Oral Histories")}
          </h1>
          <p className="text-xs text-[#5A5A5A] font-light mt-1">
            {tr("Preserve elder audio memoirs, traditional recipes, folklore, and family migration stories.")}
          </p>
        </div>

        <Link
          href={`/${slug}/stories/new`}
          className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr("Record or Write Story")}</span>
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Category Tabs */}
        <div className="flex border-b sm:border-none border-[#EAE3D6] space-x-6 text-xs font-medium w-full sm:w-auto overflow-x-auto pb-2 sm:pb-0">
          <button
            onClick={() => setActiveCategory("ALL")}
            className={`transition-colors whitespace-nowrap pb-1 ${
              activeCategory === "ALL"
                ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("All Stories")} ({stories.length})
          </button>
          <button
            onClick={() => setActiveCategory("AUDIO")}
            className={`transition-colors whitespace-nowrap pb-1 flex items-center space-x-1 ${
              activeCategory === "AUDIO"
                ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            <Mic className="w-3 h-3 text-[#C18B58]" />
            <span>{tr("Voice Memos")}</span>
          </button>
          <button
            onClick={() => setActiveCategory("RECIPE")}
            className={`transition-colors whitespace-nowrap pb-1 flex items-center space-x-1 ${
              activeCategory === "RECIPE"
                ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            <Coffee className="w-3 h-3 text-[#C18B58]" />
            <span>{tr("Traditions & Recipes")}</span>
          </button>
          <button
            onClick={() => setActiveCategory("MIGRATION")}
            className={`transition-colors whitespace-nowrap pb-1 ${
              activeCategory === "MIGRATION"
                ? "text-[#2B2B2B] font-bold border-b-2 border-[#C18B58]"
                : "text-[#7A7A7A] hover:text-[#2B2B2B]"
            }`}
          >
            {tr("Migrations")}
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#7A7A7A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Search stories or teller...")}
            className="w-full pl-8 pr-3.5 py-1.5 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
          />
        </div>
      </div>

      {/* Stories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filtered.map((story) => (
          <div
            key={story.id}
            className="bg-white rounded-2xl p-6 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)] transition-all flex flex-col justify-between space-y-4 group"
          >
            <div>
              {/* Header: Storyteller Info */}
              <div className="flex items-center justify-between mb-3 pb-3 border-b border-[#F6F1E9]">
                <div className="flex items-center space-x-2.5">
                  <div
                    className={`w-8 h-8 rounded-full ${story.avatarColor} text-white flex items-center justify-center font-serif font-bold text-xs shadow-xs`}
                  >
                    {story.storyteller.charAt(0)}
                  </div>
                  <div>
                    <h5 className="font-semibold text-xs text-[#2B2B2B]">
                      {story.storyteller}
                    </h5>
                    <span className="text-[10px] text-[#7A7A7A]">{story.role}</span>
                  </div>
                </div>

                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F6F1E9] text-[#7A7A7A] font-medium border border-[#EAE3D6]">
                  {story.durationOrReadTime}
                </span>
              </div>

              {/* Title & Excerpt */}
              <h3 className="font-serif text-xl font-bold text-[#2B2B2B] group-hover:text-[#C18B58] transition-colors leading-snug">
                {story.title}
              </h3>
              {story.amharicTitle && (
                <p className="font-serif text-xs text-[#7A7A7A] italic mt-0.5">
                  {story.amharicTitle}
                </p>
              )}
              <p className="text-xs text-[#5A5A5A] font-light leading-relaxed mt-2.5 line-clamp-3">
                {story.excerpt}
              </p>
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-[#F6F1E9] flex items-center justify-between text-xs">
              <span className="text-[10px] text-[#7A7A7A]">{story.date}</span>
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
    </div>
  );
}
