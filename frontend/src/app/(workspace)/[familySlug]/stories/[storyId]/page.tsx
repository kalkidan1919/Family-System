"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Mic,
  Share2,
  Loader2,
  AlertCircle,
  Edit3,
  Trash2,
  CheckCircle2,
  Calendar,
  FileText,
  Download,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";

export default function StoryReaderPage() {
  const params = useParams();
  const router = useRouter();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();
  const slug = (params?.familySlug as string) || "";
  const storyId = (params?.storyId as string) || "";

  const [languageMode, setLanguageMode] = useState<"EN" | "AM">("EN");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [liveStory, setLiveStory] = useState<any | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string>("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = JSON.parse(localStorage.getItem("kinkeep_user") || "{}");
        if (stored?.id) setCurrentUserId(String(stored.id));
      } catch {
        // ignore parse failure
      }
    }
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

  const handlePublish = async () => {
    if (!liveStory) return;
    setActionBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/${liveStory.id}/publish/`, {
      method: "POST",
    });
    setActionBusy(false);
    if (res.success && res.data) {
      setLiveStory(res.data);
    } else {
      setErrorMsg(res.error?.message || tr("Failed to publish story."));
    }
  };

  const handleDelete = async () => {
    if (!liveStory) return;
    if (!confirm(tr("Permanently delete this family story and its attached recordings?"))) return;
    setActionBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/${liveStory.id}/`, {
      method: "DELETE",
    });
    setActionBusy(false);
    if (res.success) {
      router.push(`/${slug}/stories`);
    } else {
      setErrorMsg(res.error?.message || tr("You do not have permission to delete this story."));
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 flex items-center justify-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
        <span>{tr("Loading story...")}</span>
      </div>
    );
  }

  if (errorMsg && !liveStory) {
    return (
      <div className="max-w-3xl mx-auto py-12 space-y-4">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2] inline-flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Stories")}
        </Link>
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-10 border border-[#EAE3D6] dark:border-[#342B22] text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-brand-ink mx-auto" />
          <p className="text-sm font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">{errorMsg || tr("Story not found.")}</p>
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
  const attachments: any[] = Array.isArray(liveStory.attachments) ? liveStory.attachments : [];

  const isCreator = access.isOriginalFounder || access.isOwner;
  const isManager = ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN"].includes(access.roleCode);
  const isAuthor = Boolean(currentUserId && liveStory.author_id && String(liveStory.author_id) === currentUserId);
  const canEditStory = isCreator;
  const canDeleteStory = isManager || isAuthor;

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE3D6] dark:border-[#342B22]">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Stories")}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {hasAmharicVariant && (
            <div className="flex rounded-md border border-[#D5C9B8] dark:border-[#3D3328] overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setLanguageMode("EN")}
                className={`px-2.5 py-1 ${
                  languageMode === "EN"
                    ? "bg-brand text-white font-semibold"
                    : "bg-white dark:bg-[#1D1814] text-[#5A5A5A] dark:text-[#B9AA95]"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguageMode("AM")}
                className={`px-2.5 py-1 ${
                  languageMode === "AM"
                    ? "bg-brand text-white font-semibold"
                    : "bg-white dark:bg-[#1D1814] text-[#5A5A5A] dark:text-[#B9AA95]"
                }`}
              >
                አማርኛ
              </button>
            </div>
          )}

          {canEditStory && liveStory.status === "DRAFT" && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handlePublish}
              className="px-3 py-1.5 rounded-md bg-[#4A7C59] hover:bg-[#3d684a] text-white inline-flex items-center gap-1 text-xs font-semibold"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tr("Publish Draft")}</span>
            </button>
          )}

          {canEditStory && (
            <Link
              href={`/${slug}/stories/${liveStory.slug || liveStory.id}/edit`}
              className="px-2.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#F6F1E9] dark:hover:bg-[#1D1814] inline-flex items-center gap-1 text-xs font-medium"
            >
              <Edit3 className="w-3.5 h-3.5 text-brand-ink" />
              <span>{tr("Edit")}</span>
            </Link>
          )}

          {canDeleteStory && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleDelete}
              className="px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1 text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tr("Delete")}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            aria-label={tr("Share")}
            className="px-2.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-[#5A5A5A] dark:text-[#B9AA95] hover:bg-[#F6F1E9] dark:hover:bg-[#1D1814] inline-flex items-center gap-1.5 text-xs"
          >
            <Share2 className="w-3.5 h-3.5" />
            {copiedNotice && <span>{tr("Copied")}</span>}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {(liveStory.signed_cover_image_url || liveStory.cover_image_url) && (
        <div className="rounded-2xl overflow-hidden border border-[#EAE3D6] dark:border-[#342B22] max-h-80">
          <img
            src={resolveMediaUrl(liveStory.signed_cover_image_url || liveStory.cover_image_url)}
            alt={liveStory.title}
            className="w-full h-full max-h-80 object-cover"
          />
        </div>
      )}

      {/* Story Headline */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase font-bold tracking-[0.2em] text-brand-ink">
            {liveStory.category || "ORAL MEMOIR"}
            {liveStory.location_name ? ` · ${liveStory.location_name}` : ""}
            {liveStory.event_year ? ` · ${liveStory.event_year}` : ""}
          </span>
          {liveStory.status === "DRAFT" && (
            <span className="rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-bold">
              {tr("Draft")}
            </span>
          )}
        </div>

        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2] leading-tight">
          {languageMode === "AM" && liveStory.title_amharic ? liveStory.title_amharic : liveStory.title}
        </h1>
        {languageMode === "EN" && liveStory.title_amharic && (
          <p className="font-serif text-base text-[#6B6B6B] dark:text-[#B9AA95] italic">{liveStory.title_amharic}</p>
        )}
        {liveStory.summary && (
          <p className="text-sm text-[#5A5A5A] dark:text-[#B9AA95] italic">{liveStory.summary}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-[#5A5A5A] dark:text-[#B9AA95]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-full bg-brand text-white flex items-center justify-center font-serif font-bold text-sm">
              {storyteller.charAt(0).toUpperCase()}
            </div>
            <div>
              <span className="font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">{storyteller}</span>
              <span className="text-[12px] text-[#6B6B6B] dark:text-[#B9AA95] block">
                {liveStory.era || tr("Family Archive")}
                {dateLabel ? ` · ${dateLabel}` : ""}
              </span>
            </div>
          </div>

          {liveStory.event_id && liveStory.event_title && (
            <Link
              href={`/${slug}/events/${liveStory.event_id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] px-3 py-1 text-[12px] font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:border-[#C18B58]"
            >
              <Calendar className="w-3.5 h-3.5 text-brand-ink" />
              <span>{liveStory.event_title}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Real Audio Player when audio_url exists */}
      {(liveStory.signed_audio_url || liveStory.audio_url) && (
        <div className="bg-[#2B2B2B] text-white rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#342B22] shadow-md space-y-3">
          <div className="flex items-center space-x-2 text-brand-ink text-xs">
            <Mic className="w-4 h-4" />
            <span className="font-bold tracking-wider uppercase text-[11px]">
              {tr("Elder Oral Voice Recording")}
            </span>
          </div>
          <audio controls preload="metadata" src={resolveMediaUrl(liveStory.signed_audio_url || liveStory.audio_url)} className="w-full" />
        </div>
      )}

      {/* Story Content */}
      <article className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] text-[#2B2B2B] dark:text-[#F4EDE2] leading-relaxed text-sm sm:text-base font-light space-y-4">
        <div className="whitespace-pre-line leading-loose text-[#343434] dark:text-[#EAE3D6]">
          {languageMode === "AM" && liveStory.content_amharic
            ? liveStory.content_amharic
            : liveStory.content}
        </div>
      </article>

      {/* Attachments */}
      {attachments.length > 0 && (
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-5 border border-[#EAE3D6] dark:border-[#342B22] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B6B6B] dark:text-[#B9AA95]">
            {tr("Supporting Documents & Photos")} ({attachments.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {attachments.map((att) => (
              <a
                key={att.id}
                href={resolveMediaUrl(att.file_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] p-3 text-xs hover:border-[#C18B58] transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-brand-ink shrink-0" />
                  <span className="truncate font-medium text-[#2B2B2B] dark:text-[#F4EDE2]">{att.file_name}</span>
                </div>
                <Download className="w-3.5 h-3.5 text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Tagged Relatives */}
      {linkedPersons.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#1D1814] border border-[#EAE3D6] dark:border-[#342B22] flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#6B6B6B] dark:text-[#B9AA95] font-semibold">{tr("Relatives Tagged:")}</span>
          {linkedPersons.map((p) => (
            <Link
              key={p.id}
              href={`/${slug}/tree/person/${p.id}`}
              className="px-2.5 py-1 rounded bg-[#F6F1E9] dark:bg-[#2A231B] text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink font-medium"
            >
              {p.full_name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
