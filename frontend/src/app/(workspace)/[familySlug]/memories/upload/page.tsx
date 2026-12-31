"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Upload,
  CheckCircle2,
  X,
  FileText,
  Volume2,
  Film,
  AlertCircle,
  Loader2,
  Calendar,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";
import { StorageQuotaBanner } from "@/components/billing/StorageQuotaBanner";

interface TreePersonOption {
  id: string;
  label: string;
}

interface AlbumOption {
  id: string;
  title: string;
}

interface EventOption {
  id: string;
  title: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferMediaTypeFromFile(file: File): "IMAGE" | "DOCUMENT" | "AUDIO" | "VIDEO" {
  const mime = (file.type || "").toLowerCase();
  const name = file.name.toLowerCase();
  if (mime.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac)$/.test(name)) return "AUDIO";
  if (mime.startsWith("video/") || /\.(mp4|mov|webm)$/.test(name)) return "VIDEO";
  if (mime === "application/pdf" || /\.pdf$/.test(name)) return "DOCUMENT";
  return "IMAGE";
}

function UploadMemoryContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = (params?.familySlug as string) || "";
  const preselectedEventId = searchParams.get("event") || "";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { t, tr } = useLanguage();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");

  // Dynamic family options loaded from backend
  const [peopleOptions, setPeopleOptions] = useState<TreePersonOption[]>([]);
  const [albumOptions, setAlbumOptions] = useState<AlbumOption[]>([]);
  const [eventOptions, setEventOptions] = useState<EventOption[]>([]);

  // Form Metadata (clean defaults — no demo text)
  const [title, setTitle] = useState("");
  const [mediaType, setMediaType] = useState<"IMAGE" | "DOCUMENT" | "AUDIO" | "VIDEO">("IMAGE");
  const [dateGregorian, setDateGregorian] = useState("");
  const [location, setLocation] = useState("");
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState("");
  const [selectedEventId, setSelectedEventId] = useState(preselectedEventId);
  const [description, setDescription] = useState("");
  const [isApproximateDate, setIsApproximateDate] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdMemoryId, setCreatedMemoryId] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    async function loadOptions() {
      const [personsRes, albumsRes, eventsRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/persons/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/albums/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/`),
      ]);

      if (personsRes.success && Array.isArray(personsRes.data)) {
        setPeopleOptions(
          personsRes.data.map((p: any) => ({
            id: p.id,
            label: `${p.first_name || ""} ${p.father_name || ""}`.trim() || "Relative",
          }))
        );
      }
      if (albumsRes.success && Array.isArray(albumsRes.data)) {
        setAlbumOptions(albumsRes.data.map((a: any) => ({ id: a.id, title: a.title })));
      }
      if (eventsRes.success && Array.isArray(eventsRes.data)) {
        setEventOptions(eventsRes.data.map((ev: any) => ({ id: ev.id, title: ev.title })));
        if (preselectedEventId) {
          setSelectedEventId((prev) => prev || preselectedEventId);
        }
      }
    }
    loadOptions();
  }, [slug]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const ethiopianDate = dateGregorian ? gregorianToEthiopian(dateGregorian) : null;

  const handleFileChosen = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    const detected = inferMediaTypeFromFile(file);
    setMediaType(detected);
    setPreviewUrl(URL.createObjectURL(file));
    if (!title.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
      setTitle(cleanName);
    }
  };

  const handleRemoveFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const togglePerson = (personId: string) => {
    setSelectedPersonIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError(tr("Please select a file from your computer to upload."));
      return;
    }
    if (!title.trim()) {
      setError(tr("Please enter a title for this memory."));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // 1. Upload real binary file via multipart FormData (with auto token refresh)
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("media_type", mediaType);

      const uploadJson = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/upload/`, {
        method: "POST",
        body: formData,
      });

      if (!uploadJson.success || !uploadJson.data?.url) {
        setError(
          uploadJson?.error?.message || "Failed to upload media file. Please check file type and size."
        );
        setIsSubmitting(false);
        return;
      }

      const uploadedUrl: string = uploadJson.data.url;
      const thumbnailUrl: string = uploadJson.data.thumbnail_url || "";

      // 2. Create Memory record in PostgreSQL
      const payload: Record<string, any> = {
        title: title.trim(),
        description: description.trim(),
        media_type: mediaType,
        media_url: uploadedUrl,
        thumbnail_url: thumbnailUrl,
        location_name: location.trim(),
        taken_at_is_approximate: isApproximateDate,
      };
      if (uploadJson.data.media_asset_id) payload.media_asset = uploadJson.data.media_asset_id;
      if (dateGregorian) payload.taken_at = dateGregorian;
      if (selectedPersonIds.length > 0) payload.linked_person_ids = selectedPersonIds;
      if (selectedAlbumId) payload.album_id = selectedAlbumId;
      if (selectedEventId) payload.event = selectedEventId;

      const createRes = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!createRes.success || !createRes.data?.id) {
        setError(tr(createRes.error?.message || "File uploaded, but failed to save memory details."));
        setIsSubmitting(false);
        return;
      }

      setCreatedMemoryId(createRes.data.id);
    } catch {
      setError(tr("Network error while saving memory to your family vault."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("memories.uploadTitle", "Upload Family Memory")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#B9AA95]">
                {t("memories.subtitle", "Preserve cherished photos, videos, and audio recordings across generations.")}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl py-8">
        {createdMemoryId ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-10 text-center shadow-lg">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Memory Preserved in Vault!")}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              &ldquo;{title}&rdquo; has been saved to your family archive.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={`/${slug}/memories/${createdMemoryId}`}
                className="rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
              >
                {tr("View Memory Details")}
              </Link>
              <Link
                href={`/${slug}/memories`}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#EAE3D6]"
              >
                {tr("Return to Vault")}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-8">
            <StorageQuotaBanner slug={slug} alwaysShowSummary />
            {error && (
              <div className="rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] dark:bg-red-950/35 px-4 py-3 text-xs text-[#9A3B3B] dark:text-red-200 space-y-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                {error.toLowerCase().includes("quota") && (
                  <div className="flex flex-wrap gap-3 pl-6 pt-1">
                    <Link href={`/${slug}/billing/plans`} className="font-semibold underline hover:text-brand-ink">
                      {tr("Upgrade Plan")}
                    </Link>
                    <Link href={`/${slug}/memories/trash`} className="font-semibold underline hover:text-brand-ink">
                      {tr("Manage Trash")}
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* 1. Real File Picker */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("1. Select File to Preserve *")}
              </h2>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Supports PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, MOV, and WebM up to 50 MB")}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,audio/*,video/*"
                onChange={(e) => handleFileChosen(e.target.files?.[0])}
                className="hidden"
              />

              {!selectedFile ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFileChosen(e.dataTransfer.files?.[0]);
                  }}
                  className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#C18B58]/50 bg-[#FAF5EE] dark:bg-[#241E17] p-8 text-center transition hover:border-[#C18B58] hover:bg-[#F3EAD9]"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white dark:bg-[#141417] text-brand-ink shadow-sm">
                    <Upload className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Drag and drop a file here, or click to choose from your computer")}
                  </p>
                  <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                    {tr("Real photos, documents, audio memos, or family videos")}
                  </p>
                </div>
              ) : (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-[#EAE3D6]">
                      {mediaType === "IMAGE" && previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={selectedFile.name}
                          className="h-full w-full object-cover"
                        />
                      ) : mediaType === "DOCUMENT" ? (
                        <FileText className="h-6 w-6 text-brand-ink" />
                      ) : mediaType === "AUDIO" ? (
                        <Volume2 className="h-6 w-6 text-brand-ink" />
                      ) : (
                        <Film className="h-6 w-6 text-brand-ink" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                        {selectedFile.name}
                      </p>
                      <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                        {formatFileSize(selectedFile.size)} &bull; {mediaType} &bull; Ready to upload
                      </p>
                    </div>
                  </div>

                  <button aria-label={tr("Remove")}
                    type="button"
                    onClick={handleRemoveFile}
                    className="rounded-full p-1 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-white dark:hover:bg-[#1C1C22] hover:text-[#9A3B3B]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 2. Metadata & Calendar */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("2. Memory Details & Timeline Context")}
              </h2>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Anchor this moment in your family history with real dates, locations, and notes")}
              </p>

              <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Memory Title *")}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={tr("Enter a descriptive title for this memory...")}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Memory Type")}
                  </label>
                  <select
                    value={mediaType}
                    onChange={(e) =>
                      setMediaType(e.target.value as "IMAGE" | "DOCUMENT" | "AUDIO" | "VIDEO")
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  >
                    <option value="IMAGE">{tr("Photograph (ፎቶ)")}</option>
                    <option value="DOCUMENT">{tr("Historical Document / Certificate (ሰነድ)")}</option>
                    <option value="AUDIO">{tr("Voice Recording / Audio Memo (ድምፅ)")}</option>
                    <option value="VIDEO">{tr("Video Clip (ቪዲዮ)")}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Location / Place Taken")}
                  </label>
                  <input
                    type="text"
                    placeholder={tr("Addis Ababa, Gondar...")}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Date Taken (Gregorian)")}
                  </label>
                  <input
                    type="date"
                    value={dateGregorian}
                    onChange={(e) => setDateGregorian(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                  <label className="mt-2 inline-flex items-center gap-2 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                    <input
                      type="checkbox"
                      checked={isApproximateDate}
                      onChange={(e) => setIsApproximateDate(e.target.checked)}
                      className="rounded border-[#EAE3D6] dark:border-[#242429] text-brand-ink"
                    />
                    <span>{tr("Approximate historical date")}</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Ethiopian Calendar Equivalent (Auto-Calculated)")}
                  </label>
                  <div className="mt-1.5 flex min-h-[40px] items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF5EE] dark:bg-[#241E17] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <Calendar className="h-4 w-4 text-brand-ink shrink-0" />
                    {ethiopianDate ? (
                      <span>
                        <strong>{ethiopianDate.formattedAmharic}</strong>{" "}
                        <span className="text-[#736B5E] dark:text-[#A1A1AA]">({ethiopianDate.formattedEnglish})</span>
                      </span>
                    ) : (
                      <span className="text-faint">
                        {tr("Select a Gregorian date to calculate automatically")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Story Behind This Memory")}
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 3. Tag Relatives, Album, and Event */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("3. Tag Relatives, Album & Event")}
              </h2>

              <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[#EAE3D6] dark:border-[#242429] pt-5 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Assign to Album (Optional)")}
                  </label>
                  <select
                    value={selectedAlbumId}
                    onChange={(e) => setSelectedAlbumId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  >
                    <option value="">{tr("No Album (Vault Only)")}</option>
                    {albumOptions.map((alb) => (
                      <option key={alb.id} value={alb.id}>
                        {alb.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Link to Family Event (Optional)")}
                  </label>
                  <select
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  >
                    <option value="">{tr("No Event Linked")}</option>
                    {eventOptions.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Submit Action */}
            <div className="flex items-center justify-between">
              <Link
                href={`/${slug}/memories`}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                {tr("Cancel")}
              </Link>

              <button
                type="submit"
                disabled={isSubmitting || !selectedFile}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{tr("Uploading & Saving...")}</span>
                  </>
                ) : (
                  <span>{tr("Preserve in Memory Vault")}</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function UploadMemoryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[360px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-brand-ink" />
        </div>
      }
    >
      <UploadMemoryContent />
    </Suspense>
  );
}
