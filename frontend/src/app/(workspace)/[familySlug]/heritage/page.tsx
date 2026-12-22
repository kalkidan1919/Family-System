"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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

interface MilestoneSummary {
  id: string;
  year: number;
  title: string;
  description?: string;
  location?: string;
}

export default function FamilyHeritagePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "";

  const [loading, setLoading] = useState(true);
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
    milestones: MilestoneSummary[];
    total_stories: number;
    total_audio_recordings: number;
    total_milestones: number;
  } | null>(null);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      return;
    }
    let active = true;
    async function loadHeritage() {
      setLoading(true);
      const [famRes, overRes] = await Promise.all([
        apiRequest<any>(`/api/v1/families/by-slug/${slug}`),
        apiRequest<any>(`/api/v1/families/by-slug/${slug}/heritage/overview/`),
      ]);
      if (!active) return;
      if (famRes.success && famRes.data) setFamilyInfo(famRes.data);
      if (overRes.success && overRes.data) setOverview(overRes.data);
      setLoading(false);
    }
    loadHeritage();
    return () => {
      active = false;
    };
  }, [slug]);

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
      {/* SUB-NAVIGATION TABS (Consolidated Heritage & Stories / Timeline) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE3D6] pb-3 text-xs font-semibold">
        <span className="rounded-lg bg-[#FAF5EE] border border-[#EADBC8] px-3 py-1.5 text-[#9C6635]">
          {tr("Heritage Overview")}
        </span>
        <Link
          href={`/${slug}/stories`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Stories & Oral Histories")}
        </Link>
        <Link
          href={`/${slug}/timeline`}
          className="rounded-lg px-3 py-1.5 text-[#736B5E] hover:bg-[#FAF8F5] hover:text-[#2B2B2B]"
        >
          {tr("Historical Timeline")}
        </Link>
      </div>

      {/* HERO COVER */}
      <div className="relative rounded-2xl overflow-hidden bg-[#2B2B2B] text-white p-8 sm:p-12 border border-[#EAE3D6] shadow-sm">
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
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-6">
          {coverImage && (
            <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-white/30 shadow-lg shrink-0 bg-black/30">
              <img src={coverImage} alt={familyName} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="max-w-2xl space-y-4">
          {originLabel && (
            <div className="inline-flex items-center space-x-2 text-[10px] uppercase tracking-widest px-2.5 py-1 rounded bg-white/10 text-[#EAE3D6] font-semibold border border-white/20">
              <Compass className="w-3.5 h-3.5 text-[#C18B58]" />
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
            <Link
              href={`/${slug}/stories/new`}
              className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr("Write or Record Story")}</span>
            </Link>
            <Link
              href={`/${slug}/timeline`}
              className="inline-flex items-center px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors space-x-1.5"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{tr("View Full Timeline")}</span>
            </Link>
            <Link
              href={`/${slug}/memories`}
              className="inline-flex items-center px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium border border-white/20 transition-colors space-x-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{tr("Memories & Albums")}</span>
            </Link>
          </div>
          </div>
        </div>
      </div>

      {/* LIVE ARCHIVE SUMMARY */}
      {loading ? (
        <div className="py-12 flex items-center justify-center text-xs text-[#7A7A7A] gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
          <span>{tr("Loading heritage overview...")}</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href={`/${slug}/stories`}
              className="bg-white rounded-xl p-6 border border-[#EAE3D6] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A7A7A] font-semibold">
                  {tr("Published Stories")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">
                  {overview?.total_stories ?? 0}
                </p>
              </div>
              <BookOpen className="w-7 h-7 text-[#C18B58]" />
            </Link>

            <Link
              href={`/${slug}/stories`}
              className="bg-white rounded-xl p-6 border border-[#EAE3D6] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A7A7A] font-semibold">
                  {tr("Audio Oral Histories")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">
                  {overview?.total_audio_recordings ?? 0}
                </p>
              </div>
              <Mic className="w-7 h-7 text-[#C18B58]" />
            </Link>

            <Link
              href={`/${slug}/timeline`}
              className="bg-white rounded-xl p-6 border border-[#EAE3D6] hover:border-[#C18B58] transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A7A7A] font-semibold">
                  {tr("Timeline Milestones")}
                </p>
                <p className="font-serif text-3xl font-bold text-[#2B2B2B] mt-1">
                  {overview?.total_milestones ?? 0}
                </p>
              </div>
              <Clock className="w-7 h-7 text-[#C18B58]" />
            </Link>
          </div>

          {/* FEATURED STORIES */}
          <div className="space-y-4">
            <div className="flex items-end justify-between pb-3 border-b border-[#EAE3D6]">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-widest text-[#7A7A7A]">
                  {tr("ORAL HISTORIES & MEMOIRS")}
                </span>
                <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] mt-0.5">
                  {tr("Stories & Oral Histories")}
                </h2>
              </div>
              <Link href={`/${slug}/stories`} className="text-xs font-semibold text-[#C18B58] hover:underline">
                {tr("Browse all stories")} &rarr;
              </Link>
            </div>

            {!overview || overview.featured_stories.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 border border-dashed border-[#D5C9B8] text-center space-y-3">
                <p className="text-sm font-medium text-[#2B2B2B]">
                  {tr("No family stories published yet.")}
                </p>
                <p className="text-xs text-[#7A7A7A] max-w-md mx-auto">
                  {tr("Capture oral histories, recipes, and ancestral memories from your elders.")}
                </p>
                <Link
                  href={`/${slug}/stories/new`}
                  className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  {tr("Add First Story")}
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {overview.featured_stories.map((st) => (
                  <Link
                    key={st.id}
                    href={`/${slug}/stories/${st.slug || st.id}`}
                    className="bg-white rounded-xl p-6 border border-[#EAE3D6] hover:border-[#C18B58] transition-colors space-y-2"
                  >
                    <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">{st.title}</h3>
                    {st.title_amharic && (
                      <p className="text-xs text-[#C18B58] font-medium">{st.title_amharic}</p>
                    )}
                    <p className="text-xs text-[#5A5A5A] line-clamp-2">
                      {st.summary || st.content}
                    </p>
                    <div className="pt-2 flex items-center justify-between text-[11px] text-[#7A7A7A]">
                      <span>{st.narrator_name || st.author_name || tr("Family Contributor")}</span>
                      <span className="text-[#C18B58] font-semibold inline-flex items-center">
                        {tr("Read story")} <ArrowRight className="w-3 h-3 ml-1" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* TIMELINE MILESTONES */}
          <div className="space-y-4">
            <div className="flex items-end justify-between pb-3 border-b border-[#EAE3D6]">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-widest text-[#7A7A7A]">
                  {tr("HISTORICAL MOMENTS")}
                </span>
                <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] mt-0.5">
                  {tr("Recent Family Milestones")}
                </h2>
              </div>
              <Link href={`/${slug}/timeline`} className="text-xs font-semibold text-[#C18B58] hover:underline">
                {tr("Open full timeline")} &rarr;
              </Link>
            </div>

            {!overview || overview.milestones.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 border border-dashed border-[#D5C9B8] text-center space-y-3">
                <p className="text-sm font-medium text-[#2B2B2B]">
                  {tr("No historical milestones recorded yet.")}
                </p>
                <Link
                  href={`/${slug}/timeline`}
                  className="inline-flex items-center px-4 py-2 rounded-md border border-[#D5C9B8] text-[#2B2B2B] text-xs font-semibold hover:bg-[#F6F1E9]"
                >
                  {tr("Add First Milestone")}
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {overview.milestones.map((m) => (
                  <div key={m.id} className="bg-white p-5 rounded-xl border border-[#EAE3D6] space-y-2">
                    <span className="font-serif text-xl font-bold text-[#C18B58]">{m.year}</span>
                    <h3 className="font-serif font-bold text-sm text-[#2B2B2B]">{m.title}</h3>
                    {m.location && <p className="text-[11px] text-[#7A7A7A]">{m.location}</p>}
                    {m.description && (
                      <p className="text-xs text-[#5A5A5A] font-light line-clamp-2">{m.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
