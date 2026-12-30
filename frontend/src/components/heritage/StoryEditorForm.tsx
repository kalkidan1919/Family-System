"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Mic,
  Square,
  Pause,
  Play,
  Upload,
  Check,
  Sparkles,
  Save,
  Loader2,
  AlertCircle,
  Trash2,
  Image as ImageIcon,
  FileText,
  Calendar,
  MapPin,
  Users,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { StorageQuotaBanner } from "@/components/billing/StorageQuotaBanner";

interface AttachmentItem {
  assetId: string;
  fileName: string;
  fileUrl: string;
  mediaType: string;
}

export interface InitialStoryData {
  id: string;
  slug: string;
  title: string;
  title_amharic?: string;
  narrator_name?: string;
  summary?: string;
  content: string;
  content_amharic?: string;
  category: string;
  status: string;
  era?: string;
  event_year?: number | null;
  location_name?: string;
  event_id?: string | null;
  audio_url?: string;
  audio_duration_seconds?: number | null;
  cover_image_url?: string;
  linked_persons?: { id: string; full_name: string }[];
  attachments?: {
    id: string;
    media_asset_id?: string | null;
    file_name: string;
    file_url: string;
    media_type: string;
  }[];
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) || "";
}

function extensionForMime(mime: string): string {
  const lower = (mime || "").toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("aac")) return "aac";
  return "webm";
}

export function StoryEditorForm({
  slug,
  mode,
  initialStory,
}: {
  slug: string;
  mode: "create" | "edit";
  initialStory?: InitialStoryData | null;
}) {
  const router = useRouter();
  const { tr } = useLanguage();
  const access = useWorkspaceAccess();

  const canCreateOrEdit =
    mode === "edit"
      ? access.isOriginalFounder || access.isOwner
      : ["FAMILY_OWNER", "FAMILY_LEGACY_STEWARD", "FAMILY_ADMIN", "FAMILY_EDITOR"].includes(
          access.roleCode
        );

  const [title, setTitle] = useState(initialStory?.title || "");
  const [amharicTitle, setAmharicTitle] = useState(initialStory?.title_amharic || "");
  const [storyteller, setStoryteller] = useState(initialStory?.narrator_name || "");
  const [category, setCategory] = useState(initialStory?.category || "ORAL_HISTORY");
  const [summary, setSummary] = useState(initialStory?.summary || "");
  const [content, setContent] = useState(initialStory?.content || "");
  const [contentAmharic, setContentAmharic] = useState(initialStory?.content_amharic || "");
  const [era, setEra] = useState(initialStory?.era || "");
  const [eventYear, setEventYear] = useState(
    initialStory?.event_year ? String(initialStory.event_year) : ""
  );
  const [locationName, setLocationName] = useState(initialStory?.location_name || "");
  const [eventId, setEventId] = useState(initialStory?.event_id || "");

  const [familyPersons, setFamilyPersons] = useState<{ id: string; full_name: string }[]>([]);
  const [familyEvents, setFamilyEvents] = useState<{ id: string; title: string; start_date?: string }[]>([]);
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>(
    (initialStory?.linked_persons || []).map((p) => p.id)
  );

  // Real voice recording & audio state
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(initialStory?.audio_duration_seconds || 0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioUrl, setAudioUrl] = useState(initialStory?.audio_url || "");
  const [audioAssetId, setAudioAssetId] = useState("");
  const [audioFileName, setAudioFileName] = useState(initialStory?.audio_url ? tr("Saved voice recording") : "");

  // Cover & attachments
  const [coverImageUrl, setCoverImageUrl] = useState(initialStory?.cover_image_url || "");
  const [coverAssetId, setCoverAssetId] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentItem[]>(
    (initialStory?.attachments || [])
      .filter((a) => a.media_asset_id)
      .map((a) => ({
        assetId: String(a.media_asset_id),
        fileName: a.file_name,
        fileUrl: a.file_url,
        mediaType: a.media_type,
      }))
  );
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [loadingStatus, setLoadingStatus] = useState<"DRAFT" | "PUBLISHED" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const secondsRef = useRef<number>(initialStory?.audio_duration_seconds || 0);
  const pausedRef = useRef<boolean>(false);

  useEffect(() => {
    if (mode === "create" && !storyteller && typeof window !== "undefined") {
      try {
        const stored = JSON.parse(localStorage.getItem("kinkeep_user") || "{}");
        if (stored?.full_name) setStoryteller(stored.full_name);
      } catch {
        // ignore storage parse failure
      }
    }
    if (!slug) return;
    let active = true;
    Promise.all([
      apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/persons/`),
      apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/events/`),
    ]).then(([pRes, eRes]) => {
      if (!active) return;
      if (pRes.success && Array.isArray(pRes.data)) {
        setFamilyPersons(pRes.data.map((p) => ({ id: p.id, full_name: p.full_name })).filter((p) => p.full_name));
      }
      if (eRes.success && Array.isArray(eRes.data)) {
        setFamilyEvents(eRes.data.map((ev) => ({ id: ev.id, title: ev.title, start_date: ev.start_date })));
      }
    });

    return () => {
      active = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup failure
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [slug, mode]);

  const uploadAudioBlobOrFile = async (file: File | Blob, displayName: string, durationSec?: number) => {
    setUploadingAudio(true);
    setErrorMsg(null);
    const formData = new FormData();
    formData.append("file", file, displayName);
    formData.append("media_type", "AUDIO");

    const res = await apiRequest<{ url: string; media_asset_id?: string }>(
      `/api/v1/families/by-slug/${slug}/memories/upload/`,
      {
        method: "POST",
        body: formData,
      }
    );
    setUploadingAudio(false);
    if (!res.success || !res.data?.url) {
      setErrorMsg(res.error?.message || tr("Failed to upload audio recording."));
      return;
    }
    if (audioAssetId) {
      apiRequest(`/api/v1/families/by-slug/${slug}/media/${audioAssetId}/`, { method: "DELETE" });
    }
    setAudioUrl(res.data.url);
    setAudioAssetId(res.data.media_asset_id || "");
    setAudioFileName(displayName);
    if (durationSec && durationSec > 0) setRecordSeconds(durationSec);
  };

  const stopRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    pausedRef.current = false;
    setIsPaused(false);
    setIsRecording(false);
    mediaRecorderRef.current?.stop();
  };

  const toggleRecording = async () => {
    setErrorMsg(null);
    if (isRecording) {
      stopRecording();
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg(tr("Microphone recording is not supported in this browser. Please upload an audio file instead."));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const chosenMime = pickSupportedAudioMime();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      secondsRef.current = 0;
      pausedRef.current = false;
      setRecordSeconds(0);
      setIsPaused(false);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        setErrorMsg(tr("Audio recording encountered an error. Please try again or upload an audio file."));
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        setIsPaused(false);
        if (timerRef.current) clearInterval(timerRef.current);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const actualMime = recorder.mimeType || chosenMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size <= 0) {
          setErrorMsg(tr("Recorded audio was empty. Please check your microphone input and try again."));
          return;
        }
        const ext = extensionForMime(actualMime);
        uploadAudioBlobOrFile(blob, `voice-memo-${Date.now()}.${ext}`, secondsRef.current);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        if (pausedRef.current) return;
        secondsRef.current += 1;
        setRecordSeconds(secondsRef.current);
        if (secondsRef.current >= 300) {
          stopRecording();
        }
      }, 1000);
    } catch {
      setErrorMsg(tr("Microphone permission denied or unavailable. You can upload an audio file instead."));
    }
  };

  const togglePauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || !isRecording) return;
    if (rec.state === "recording" && typeof rec.pause === "function") {
      rec.pause();
      pausedRef.current = true;
      setIsPaused(true);
    } else if (rec.state === "paused" && typeof rec.resume === "function") {
      rec.resume();
      pausedRef.current = false;
      setIsPaused(false);
    }
  };

  const handleRemoveAudio = async () => {
    const idToDelete = audioAssetId;
    setAudioUrl("");
    setAudioAssetId("");
    setAudioFileName("");
    setRecordSeconds(0);
    if (idToDelete) {
      await apiRequest(`/api/v1/families/by-slug/${slug}/media/${idToDelete}/`, { method: "DELETE" });
    }
  };

  const handleAudioFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadAudioBlobOrFile(file, file.name);
    e.target.value = "";
  };

  const handleCoverSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingCover(true);
    setErrorMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("media_type", "IMAGE");
    const res = await apiRequest<{ url: string; media_asset_id: string }>(
      `/api/v1/families/by-slug/${slug}/memories/upload/`,
      { method: "POST", body: fd }
    );
    setUploadingCover(false);
    if (!res.success || !res.data?.url) {
      setErrorMsg(res.error?.message || tr("Failed to upload cover image."));
      return;
    }
    if (coverAssetId) {
      apiRequest(`/api/v1/families/by-slug/${slug}/media/${coverAssetId}/`, { method: "DELETE" });
    }
    setCoverImageUrl(res.data.url);
    setCoverAssetId(res.data.media_asset_id);
  };

  const handleAttachmentSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingDoc(true);
    setErrorMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await apiRequest<{
      media_asset_id: string;
      original_name?: string;
      url: string;
      media_type: string;
    }>(`/api/v1/families/by-slug/${slug}/memories/upload/`, { method: "POST", body: fd });
    setUploadingDoc(false);
    if (!res.success || !res.data?.media_asset_id) {
      setErrorMsg(res.error?.message || tr("Failed to upload supporting attachment."));
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        assetId: res.data!.media_asset_id,
        fileName: res.data!.original_name || file.name,
        fileUrl: res.data!.url,
        mediaType: res.data!.media_type || "DOCUMENT",
      },
    ]);
  };

  const handleRemoveAttachment = async (assetId: string) => {
    setAttachments((prev) => prev.filter((a) => a.assetId !== assetId));
    if (mode === "create") {
      await apiRequest(`/api/v1/families/by-slug/${slug}/media/${assetId}/`, { method: "DELETE" });
    }
  };

  const togglePerson = (pid: string) => {
    setSelectedPersonIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const submitStory = async (targetStatus: "DRAFT" | "PUBLISHED") => {
    if (!title.trim()) {
      setErrorMsg(tr("Please enter a story title."));
      return;
    }
    setLoadingStatus(targetStatus);
    setErrorMsg(null);

    const parsedYear = eventYear.trim() ? parseInt(eventYear.trim(), 10) : null;
    const payload: Record<string, any> = {
      title: title.trim(),
      title_amharic: amharicTitle.trim(),
      narrator_name: storyteller.trim(),
      summary: summary.trim(),
      content: content.trim() || title.trim(),
      content_amharic: contentAmharic.trim(),
      category,
      status: targetStatus,
      era: era.trim(),
      event_year: Number.isFinite(parsedYear as number) ? parsedYear : null,
      location_name: locationName.trim(),
      event_id: eventId || null,
      audio_url: audioUrl,
      audio_duration_seconds: recordSeconds > 0 ? recordSeconds : null,
      cover_image_url: coverImageUrl,
      linked_person_ids: selectedPersonIds,
      attachment_asset_ids: attachments.map((a) => a.assetId),
    };

    const endpoint =
      mode === "edit" && initialStory
        ? `/api/v1/families/by-slug/${slug}/stories/${initialStory.id}/`
        : `/api/v1/families/by-slug/${slug}/stories/`;

    const res = await apiRequest(endpoint, {
      method: mode === "edit" ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    });

    setLoadingStatus(null);
    if (res.success && res.data?.id) {
      router.push(`/${slug}/stories/${res.data.slug || res.data.id}`);
    } else {
      const details = res.error?.details;
      const firstDetail =
        details && typeof details === "object"
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v[0] : v}`)
              .find(Boolean)
          : null;
      setErrorMsg(firstDetail || res.error?.message || tr("Failed to save story."));
    }
  };

  if (!access.loading && !canCreateOrEdit) {
    return (
      <div className="max-w-2xl mx-auto py-12 space-y-4">
        <Link href={`/${slug}/stories`} className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] inline-flex items-center">
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Stories Directory")}
        </Link>
        <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#2A2622] bg-white dark:bg-[#1D1814] p-8 text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-brand-ink mx-auto" />
          <p className="text-sm font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
            {tr("Your current role does not have permission to write or edit stories.")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="flex items-center justify-between pb-4 border-b border-[#EAE3D6] dark:border-[#342B22]">
        <Link
          href={mode === "edit" && initialStory ? `/${slug}/stories/${initialStory.slug || initialStory.id}` : `/${slug}/stories`}
          className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] hover:text-[#2B2B2B] dark:hover:text-[#F4EDE2] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {mode === "edit" ? tr("Back to Story") : tr("Back to Stories Directory")}
        </Link>
      </div>

      <StorageQuotaBanner slug={slug} />

      <div className="space-y-1">
        <span className="text-[11px] uppercase font-bold tracking-[0.2em] text-brand-ink">
          {tr("PRESERVE LIVING MEMORY")}
        </span>
        <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
          {mode === "edit" ? tr("Edit Family Story") : tr("Record or Write a Family Story")}
        </h1>
        <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] font-light">
          {tr("Capture the voices, recipes, and traditions that make your family unmistakably yours.")}
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitStory("PUBLISHED");
        }}
        className="space-y-6 text-xs"
      >
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm space-y-4">
          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Story Title (English)")} *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr("e.g. Childhood stories from our family homestead")}
              className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-sm text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            />
          </div>

          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Amharic Title (Optional)")}
            </label>
            <input
              type="text"
              data-keyboard-mode="amharic"
              value={amharicTitle}
              onChange={(e) => setAmharicTitle(e.target.value)}
              placeholder="የቤተሰብ ታሪክ ርዕስ (በአማርኛ)"
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                {tr("Storyteller / Narrator")}
              </label>
              <input
                type="text"
                list="family-narrators"
                value={storyteller}
                onChange={(e) => setStoryteller(e.target.value)}
                placeholder={tr("Enter storyteller's full name")}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
              <datalist id="family-narrators">
                {familyPersons.map((p) => (
                  <option key={p.id} value={p.full_name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                {tr("Category")}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              >
                <option value="ORAL_HISTORY">{tr("Elder Voice Recording / Oral History")}</option>
                <option value="RECIPE">{tr("Traditional Recipe")}</option>
                <option value="MIGRATION">{tr("Historical Migration")}</option>
                <option value="BIOGRAPHY">{tr("Biography & Memoir")}</option>
                <option value="TRADITION">{tr("Family Tradition & Folktale")}</option>
                <option value="CELEBRATION">{tr("Wedding & Celebration")}</option>
                <option value="MEMOIR">{tr("Personal Memoir")}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                {tr("Historical Era")}
              </label>
              <input
                type="text"
                value={era}
                onChange={(e) => setEra(e.target.value)}
                placeholder={tr("e.g. 1970s Addis Ababa")}
                className="w-full px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                {tr("Year (Optional)")}
              </label>
              <input
                type="number"
                value={eventYear}
                onChange={(e) => setEventYear(e.target.value)}
                placeholder="1985"
                className="w-full px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                <MapPin className="w-3 h-3 inline mr-1 text-brand-ink" />
                {tr("Location")}
              </label>
              <input
                type="text"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder={tr("e.g. Gondar, Ethiopia")}
                className="w-full px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2]"
              />
            </div>
          </div>

          {familyEvents.length > 0 && (
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                <Calendar className="w-3.5 h-3.5 inline mr-1 text-brand-ink" />
                {tr("Associated Family Event (Optional)")}
              </label>
              <select
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2]"
              >
                <option value="">{tr("None")}</option>
                {familyEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {familyPersons.length > 0 && (
            <div>
              <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1.5">
                <Users className="w-3.5 h-3.5 inline mr-1 text-brand-ink" />
                {tr("Tag Relatives in This Story")}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {familyPersons.map((p) => {
                  const selected = selectedPersonIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePerson(p.id)}
                      className={`px-2.5 py-1 rounded-full text-[12px] font-medium border transition-colors ${
                        selected
                          ? "bg-brand text-white border-[#C18B58]"
                          : "bg-[#FAF8F5] dark:bg-[#14110E] text-[#5A5A5A] dark:text-[#B9AA95] border-[#D5C9B8] dark:border-[#3D3328]"
                      }`}
                    >
                      {p.full_name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* REAL VOICE RECORDER & AUDIO UPLOAD WIDGET */}
        <div className="bg-[#2B2B2B] text-white rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase font-bold tracking-widest text-brand-ink">
              {tr("ELDER VOICE RECORDER & AUDIO")}
            </span>
            <span className="text-[12px] font-mono text-[#EAE3D6]">
              {uploadingAudio
                ? tr("Uploading audio...")
                : isRecording
                ? `${isPaused ? tr("Paused") : tr("Recording")}: ${String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:${String(recordSeconds % 60).padStart(2, "0")}`
                : audioUrl
                ? tr("Audio attached")
                : tr("Optional Audio")}
            </span>
          </div>

          <p className="text-xs text-[#EAE3D6] font-light leading-relaxed">
            {tr("Record directly from your microphone or upload an MP3, WAV, M4A, AAC, or OGG recording.")}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={uploadingAudio}
              onClick={toggleRecording}
              className={`px-4 py-2.5 rounded-md font-semibold text-xs flex items-center space-x-2 transition-all disabled:opacity-60 ${
                isRecording
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-brand hover:bg-brand-dark text-white shadow-sm"
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isRecording ? tr("Stop & Save Recording") : tr("Record Microphone")}</span>
            </button>

            {isRecording && (
              <button
                type="button"
                onClick={togglePauseRecording}
                className="px-3.5 py-2.5 rounded-md border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? tr("Resume") : tr("Pause")}</span>
              </button>
            )}

            <label className="px-3.5 py-2.5 rounded-md border border-white/20 hover:bg-white/10 text-white text-xs font-medium cursor-pointer flex items-center space-x-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{tr("Upload Audio File")}</span>
              <input
                type="file"
                accept="audio/*"
                disabled={uploadingAudio || isRecording}
                onChange={handleAudioFileSelected}
                className="hidden"
              />
            </label>
          </div>

          {audioUrl && (
            <div className="p-3 bg-white/10 rounded-lg space-y-2 text-xs">
              <div className="flex items-center justify-between text-emerald-400">
                <span className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{audioFileName || tr("Audio recording uploaded")}</span>
                </span>
                <button
                  type="button"
                  onClick={handleRemoveAudio}
                  className="text-white/70 hover:text-red-300 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr("Remove")}</span>
                </button>
              </div>
              <audio controls preload="metadata" src={resolveMediaUrl(audioUrl)} className="w-full h-9" />
            </div>
          )}
        </div>

        {/* COVER IMAGE & SUPPORTING DOCUMENTS */}
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm space-y-4">
          <h2 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
            {tr("Cover Image & Supporting Attachments (Optional)")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] px-3.5 py-2 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-[#14110E] font-medium">
                {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-ink" /> : <ImageIcon className="w-3.5 h-3.5 text-brand-ink" />}
                <span>{coverImageUrl ? tr("Change Cover Photo") : tr("Upload Cover Photo")}</span>
                <input type="file" accept="image/*" disabled={uploadingCover} onChange={handleCoverSelected} className="hidden" />
              </label>
              {coverImageUrl && (
                <div className="relative h-28 rounded-xl overflow-hidden border border-[#EAE3D6] dark:border-[#342B22]">
                  <img src={resolveMediaUrl(coverImageUrl)} alt={title || "Cover"} className="w-full h-full object-cover" />
                  <button aria-label={tr("Remove")}
                    type="button"
                    onClick={() => setCoverImageUrl("")}
                    className="absolute top-2 right-2 rounded-full bg-black/65 text-white p-1 hover:bg-black"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D5C9B8] dark:border-[#3D3328] px-3.5 py-2 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-[#14110E] font-medium">
                {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-ink" /> : <FileText className="w-3.5 h-3.5 text-brand-ink" />}
                <span>{tr("Attach Image or Document (PDF)")}</span>
                <input type="file" accept="image/*,application/pdf" disabled={uploadingDoc} onChange={handleAttachmentSelected} className="hidden" />
              </label>
              {attachments.length > 0 && (
                <div className="space-y-1.5">
                  {attachments.map((att) => (
                    <div key={att.assetId} className="flex items-center justify-between gap-2 rounded-lg border border-[#EAE3D6] dark:border-[#342B22] px-3 py-1.5">
                      <span className="truncate text-[12px]">{att.fileName}</span>
                      <button aria-label={tr("Remove")}
                        type="button"
                        onClick={() => handleRemoveAttachment(att.assetId)}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Written Story Text */}
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#342B22] shadow-sm space-y-4">
          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Short Summary (Optional)")}
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={tr("One-sentence teaser shown in the stories archive...")}
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2]"
            />
          </div>

          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Story Narrative & Transcribed Notes")} *
            </label>
            <textarea
              rows={8}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={tr("Write the story as told by your elders, preserving key details, dates, and locations...")}
              className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58] leading-relaxed"
            />
          </div>

          <div>
            <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
              {tr("Amharic Narrative (Optional)")}
            </label>
            <textarea
              rows={4}
              data-keyboard-mode="amharic"
              value={contentAmharic}
              onChange={(e) => setContentAmharic(e.target.value)}
              placeholder="ታሪኩን በአማርኛ ይጻፉ..."
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] leading-relaxed"
            />
          </div>

          <div className="flex items-center space-x-2 text-[12px] text-[#6B6B6B] dark:text-[#B9AA95] pt-1">
            <Sparkles className="w-3.5 h-3.5 text-brand-ink" />
            <span>{tr("Stories are private and visible only to members of this Family Space.")}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link
            href={mode === "edit" && initialStory ? `/${slug}/stories/${initialStory.slug || initialStory.id}` : `/${slug}/stories`}
            className="px-4 py-2.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-xs font-medium text-[#5A5A5A] dark:text-[#B9AA95] hover:bg-[#F6F1E9] dark:hover:bg-[#1D1814] transition-colors"
          >
            {tr("Cancel")}
          </Link>
          <button
            type="button"
            disabled={loadingStatus !== null || uploadingAudio || uploadingCover || uploadingDoc}
            onClick={() => submitStory("DRAFT")}
            className="px-5 py-2.5 rounded-md border border-[#C18B58] text-[#9C6635] dark:text-[#E4BD88] hover:bg-[#FAF5EE] dark:hover:bg-[#231D17] text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-70"
          >
            {loadingStatus === "DRAFT" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{tr("Save as Draft")}</span>
          </button>
          <button
            type="submit"
            disabled={loadingStatus !== null || uploadingAudio || uploadingCover || uploadingDoc}
            className="px-6 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5 disabled:opacity-70"
          >
            {loadingStatus === "PUBLISHED" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{mode === "edit" ? tr("Save & Publish Story") : tr("Publish Story to Archive")}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
