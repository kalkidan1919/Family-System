"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Mic,
  Square,
  Upload,
  Check,
  Sparkles,
  Save,
  Loader2,
  AlertCircle,
  Trash2,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function CreateStoryPage() {
  const params = useParams();
  const router = useRouter();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";

  const [title, setTitle] = useState("");
  const [amharicTitle, setAmharicTitle] = useState("");
  const [storyteller, setStoryteller] = useState("");
  const [familyNames, setFamilyNames] = useState<string[]>([]);
  const [category, setCategory] = useState("ORAL_HISTORY");
  const [content, setContent] = useState("");

  // Real audio recording & upload state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioFileName, setAudioFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = JSON.parse(localStorage.getItem("kinkeep_user") || "{}");
        if (stored?.full_name) setStoryteller(stored.full_name);
      } catch {
        // ignore storage parse failure
      }
    }
    if (!slug) return;
    apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/persons/`).then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setFamilyNames(res.data.map((p) => p.full_name).filter(Boolean));
      }
    });
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [slug]);

  const uploadAudioBlobOrFile = async (file: File | Blob, displayName: string, durationSec?: number) => {
    setUploadingAudio(true);
    setErrorMsg(null);
    const formData = new FormData();
    formData.append("file", file, displayName);
    formData.append("media_type", "AUDIO");

    const res = await apiRequest<{ url: string }>(`/api/v1/families/by-slug/${slug}/memories/upload/`, {
      method: "POST",
      body: formData,
    });
    setUploadingAudio(false);
    if (!res.success || !res.data?.url) {
      setErrorMsg(res.error?.message || tr("Failed to upload audio recording."));
      return;
    }
    setAudioUrl(res.data.url);
    setAudioFileName(displayName);
    if (durationSec && durationSec > 0) setRecordSeconds(durationSec);
  };

  const toggleRecording = async () => {
    setErrorMsg(null);
    if (isRecording) {
      if (timerRef.current) clearInterval(timerRef.current);
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg(tr("Microphone recording is not supported in this browser. Please upload an audio file instead."));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      let elapsed = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 0) {
          uploadAudioBlobOrFile(blob, `voice-memo-${Date.now()}.webm`, elapsed);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
        if (elapsed >= 300) {
          if (timerRef.current) clearInterval(timerRef.current);
          recorder.stop();
          setIsRecording(false);
        }
      }, 1000);
    } catch {
      setErrorMsg(tr("Microphone permission denied or unavailable. You can upload an audio file instead."));
    }
  };

  const handleAudioFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadAudioBlobOrFile(file, file.name);
    e.target.value = "";
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    setErrorMsg(null);

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/stories/`, {
      method: "POST",
      body: JSON.stringify({
        title: title.trim(),
        title_amharic: amharicTitle.trim(),
        narrator_name: storyteller.trim(),
        content: content.trim() || title.trim(),
        category,
        status: "PUBLISHED",
        audio_url: audioUrl,
        audio_duration_seconds: recordSeconds > 0 ? recordSeconds : undefined,
      }),
    });

    setLoading(false);
    if (res.success) {
      router.push(`/${slug}/stories`);
    } else {
      const details = res.error?.details;
      const firstDetail =
        details && typeof details === "object"
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v[0] : v}`)
              .find(Boolean)
          : null;
      setErrorMsg(firstDetail || res.error?.message || tr("Failed to publish story."));
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-16">
      <div className="flex items-center justify-between pb-4 border-b border-[#EAE3D6]">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Stories Directory")}
        </Link>
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#C18B58]">
          {tr("PRESERVE LIVING MEMORY")}
        </span>
        <h1 className="font-serif text-3xl font-bold text-[#2B2B2B]">
          {tr("Record or Write a Family Story")}
        </h1>
        <p className="text-xs text-[#5A5A5A] font-light">
          {tr("Capture the voices, recipes, and traditions that make your family unmistakably yours.")}
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handlePublish} className="space-y-6 text-xs">
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4">
          <div>
            <label className="block font-medium text-[#2B2B2B] mb-1">
              {tr("Story Title (English)")} *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr("e.g. Childhood stories from our family homestead")}
              className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] text-sm text-[#2B2B2B] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            />
          </div>

          <div>
            <label className="block font-medium text-[#2B2B2B] mb-1">
              {tr("Amharic Title (Optional)")}
            </label>
            <input
              type="text"
              data-keyboard-mode="amharic"
              value={amharicTitle}
              onChange={(e) => setAmharicTitle(e.target.value)}
              placeholder="የቤተሰብ ታሪክ ርዕስ (በአማርኛ)"
              className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-[#2B2B2B] mb-1">
                {tr("Storyteller / Narrator")}
              </label>
              <input
                type="text"
                list="family-narrators"
                value={storyteller}
                onChange={(e) => setStoryteller(e.target.value)}
                placeholder={tr("Enter storyteller's full name")}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
              <datalist id="family-narrators">
                {familyNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-medium text-[#2B2B2B] mb-1">
                {tr("Category")}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              >
                <option value="ORAL_HISTORY">{tr("Elder Voice Recording / Oral History")}</option>
                <option value="RECIPE">{tr("Traditional Recipe")}</option>
                <option value="MIGRATION">{tr("Historical Migration")}</option>
                <option value="BIOGRAPHY">{tr("Biography & Memoir")}</option>
                <option value="TRADITION">{tr("Family Tradition & Folktale")}</option>
              </select>
            </div>
          </div>
        </div>

        {/* REAL VOICE RECORDER & AUDIO UPLOAD WIDGET */}
        <div className="bg-[#2B2B2B] text-white rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold tracking-widest text-[#C18B58]">
              {tr("ELDER VOICE RECORDER & AUDIO")}
            </span>
            <span className="text-[11px] font-mono text-[#EAE3D6]">
              {uploadingAudio
                ? tr("Uploading audio...")
                : isRecording
                ? `${tr("Recording")}: ${String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:${String(recordSeconds % 60).padStart(2, "0")}`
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
                  ? "bg-red-600 hover:bg-red-700 text-white animate-pulse"
                  : "bg-[#C18B58] hover:bg-[#b07d4b] text-white shadow-sm"
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isRecording ? tr("Stop & Save Recording") : tr("Record Microphone")}</span>
            </button>

            <label className="px-3.5 py-2.5 rounded-md border border-white/20 hover:bg-white/10 text-white text-xs font-medium cursor-pointer flex items-center space-x-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{tr("Upload Audio File")}</span>
              <input
                type="file"
                accept="audio/*"
                disabled={uploadingAudio}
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
                  onClick={() => {
                    setAudioUrl("");
                    setAudioFileName("");
                    setRecordSeconds(0);
                  }}
                  className="text-white/70 hover:text-red-300 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr("Remove")}</span>
                </button>
              </div>
              <audio controls src={resolveMediaUrl(audioUrl)} className="w-full h-9" />
            </div>
          )}
        </div>

        {/* Written Story Text */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-4">
          <label className="block font-medium text-[#2B2B2B]">
            {tr("Story Narrative & Transcribed Notes")} *
          </label>
          <textarea
            rows={8}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={tr("Write the story as told by your elders, preserving key details, dates, and locations...")}
            className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58] leading-relaxed"
          />

          <div className="flex items-center space-x-2 text-[11px] text-[#7A7A7A] pt-2">
            <Sparkles className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{tr("Stories are private and visible only to members of this Family Space.")}</span>
          </div>
        </div>

        <div className="flex items-center justify-end space-x-3 pt-2">
          <Link
            href={`/${slug}/stories`}
            className="px-4 py-2.5 rounded-md border border-[#D5C9B8] text-xs font-medium text-[#5A5A5A] hover:bg-[#F6F1E9] transition-colors"
          >
            {tr("Cancel")}
          </Link>
          <button
            type="submit"
            disabled={loading || uploadingAudio}
            className="px-6 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5 disabled:opacity-70"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{tr("Publish Story to Archive")}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
