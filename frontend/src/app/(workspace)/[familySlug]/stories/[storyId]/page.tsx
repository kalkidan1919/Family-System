"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Mic, Share2, Loader2, AlertCircle } from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function StoryReaderPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const storyId = (params?.storyId as string) || "";

  const [languageMode, setLanguageMode] = useState<"EN" | "AM">("EN");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveStory, setLiveStory] = useState<any | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadStory() {
      if (!slug || !storyId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/${storyId}/`);
      if (!active) return;
      if (res.success && res.data) {
        setLiveStory(res.data);
      } else {
        setErrorMsg(res.error?.message || tr("Story not found in this Family Space."));
      }
      setLoading(false);
    }
    loadStory();
    return () => {
      active = false;
    };
  }, [slug, storyId]);

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof window !== "undefined") {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 flex items-center justify-center text-xs text-[#7A7A7A] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
        <span>{tr("Loading story...")}</span>
      </div>
    );
  }

  if (errorMsg || !liveStory) {
    return (
      <div className="max-w-3xl mx-auto py-12 space-y-4">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] inline-flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Stories")}
        </Link>
        <div className="bg-white rounded-2xl p-10 border border-[#EAE3D6] text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-[#C18B58] mx-auto" />
          <p className="text-sm font-semibold text-[#2B2B2B]">{errorMsg || tr("Story not found.")}</p>
        </div>
      </div>
    );
  }

  const storyteller = liveStory.narrator_name || liveStory.author_name || tr("Family Contributor");
  const dateLabel = liveStory.created_at
    ? new Date(liveStory.created_at).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
  const hasAmharicVariant = Boolean(liveStory.title_amharic || liveStory.content_amharic);
  const linkedPersons: { id: string; full_name: string }[] = Array.isArray(liveStory.linked_persons)
    ? liveStory.linked_persons
    : [];

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-16">
      <div className="flex items-center justify-between pb-4 border-b border-[#EAE3D6]">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Stories")}
        </Link>
        <div className="flex items-center space-x-2">
          {hasAmharicVariant && (
            <div className="flex rounded-md border border-[#D5C9B8] overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setLanguageMode("EN")}
                className={`px-2.5 py-1 ${
                  languageMode === "EN" ? "bg-[#C18B58] text-white font-semibold" : "bg-white text-[#5A5A5A]"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguageMode("AM")}
                className={`px-2.5 py-1 ${
                  languageMode === "AM" ? "bg-[#C18B58] text-white font-semibold" : "bg-white text-[#5A5A5A]"
                }`}
              >
                አማርኛ
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="px-2.5 py-1.5 rounded-md border border-[#D5C9B8] text-[#5A5A5A] hover:bg-[#F6F1E9] inline-flex items-center gap-1.5 text-xs"
          >
            <Share2 className="w-3.5 h-3.5" />
            {copiedNotice && <span>{tr("Copied")}</span>}
          </button>
        </div>
      </div>

      {/* Story Headline */}
      <div className="space-y-3">
        <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#C18B58]">
          {liveStory.category || "ORAL MEMOIR"}
          {liveStory.location_name ? ` · ${liveStory.location_name}` : ""}
        </span>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2B2B2B] leading-tight">
          {languageMode === "AM" && liveStory.title_amharic ? liveStory.title_amharic : liveStory.title}
        </h1>
        {languageMode === "EN" && liveStory.title_amharic && (
          <p className="font-serif text-base text-[#7A7A7A] italic">{liveStory.title_amharic}</p>
        )}

        <div className="flex items-center space-x-3 pt-2 text-xs text-[#5A5A5A]">
          <div className="w-9 h-9 rounded-full bg-[#C18B58] text-white flex items-center justify-center font-serif font-bold text-sm">
            {storyteller.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className="font-bold text-[#2B2B2B]">{storyteller}</span>
            <span className="text-[11px] text-[#7A7A7A] block">
              {liveStory.era || tr("Family Archive")}
              {dateLabel ? ` · ${dateLabel}` : ""}
            </span>
          </div>
        </div>
      </div>

      {/* Real Audio Player when audio_url exists */}
      {liveStory.audio_url && (
        <div className="bg-[#2B2B2B] text-white rounded-2xl p-6 border border-[#EAE3D6] shadow-md space-y-3">
          <div className="flex items-center space-x-2 text-[#C18B58] text-xs">
            <Mic className="w-4 h-4" />
            <span className="font-bold tracking-wider uppercase text-[10px]">
              {tr("Elder Oral Voice Recording")}
            </span>
          </div>
          <audio controls src={resolveMediaUrl(liveStory.audio_url)} className="w-full" />
        </div>
      )}

      {/* Story Content */}
      <article className="bg-white rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] text-[#2B2B2B] leading-relaxed text-sm sm:text-base font-light space-y-4">
        <div className="whitespace-pre-line leading-loose text-[#343434]">
          {languageMode === "AM" && liveStory.content_amharic
            ? liveStory.content_amharic
            : liveStory.content}
        </div>
      </article>

      {/* Tagged Relatives (only when real linked_persons exist) */}
      {linkedPersons.length > 0 && (
        <div className="p-4 rounded-xl bg-white border border-[#EAE3D6] flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#7A7A7A] font-semibold">{tr("Relatives Tagged:")}</span>
          {linkedPersons.map((p) => (
            <Link
              key={p.id}
              href={`/${slug}/tree/person/${p.id}`}
              className="px-2.5 py-1 rounded bg-[#F6F1E9] text-[#2B2B2B] hover:text-[#C18B58] font-medium"
            >
              {p.full_name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
