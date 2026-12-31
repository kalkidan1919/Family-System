"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Upload,
  CheckCircle2,
  Sparkles,
  Image as ImageIcon,
  X,
  Send,
  Loader2,
  MessageSquare,
  AlertTriangle,
  Calendar,
  MapPin,
  FileText,
  Film,
  Volume2,
  RefreshCw,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { HeritageBackdrop } from "@/components/common/HeritageBackdrop";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

interface StagedGuestFile {
  id: string;
  file: File;
  name: string;
  sizeLabel: string;
  previewUrl: string;
  kind: "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT";
}

interface InspectedEventInfo {
  valid: boolean;
  event_id: string;
  event_slug: string;
  event_title: string;
  title_amharic?: string;
  event_type: string;
  description?: string;
  family_name: string;
  family_slug: string;
  location: string;
  location_city?: string;
  location_country?: string;
  start_datetime: string;
  ethiopian_date?: string;
  ethiopian_date_english?: string;
  cover_image_url?: string;
  host_name?: string;
  require_moderation: boolean;
  token_label?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferKind(file: File): StagedGuestFile["kind"] {
  const t = (file.type || "").toLowerCase();
  const n = file.name.toLowerCase();
  if (t.startsWith("video/") || /\.(mp4|mov|webm)$/.test(n)) return "VIDEO";
  if (t.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac)$/.test(n)) return "AUDIO";
  if (t === "application/pdf" || /\.pdf$/.test(n)) return "DOCUMENT";
  return "IMAGE";
}

export default function PublicGuestUploadPage() {
  const params = useParams();
  const router = useRouter();
  const guestToken = decodeURIComponent((params?.guestToken as string) || "");
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const { t, tr } = useLanguage();

  const [inspectLoading, setInspectLoading] = useState(true);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [eventInfo, setEventInfo] = useState<InspectedEventInfo | null>(null);

  // Guest Form State (zero hardcoded demo entries)
  const [uploaderName, setUploaderName] = useState("");
  const [kinshipRelation, setKinshipRelation] = useState("Relative");
  const [blessingMessage, setBlessingMessage] = useState("");
  const [files, setFiles] = useState<StagedGuestFile[]>([]);

  // Direct Camera Modal State
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const [isUploading, setIsUploading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [uploadedCount, setUploadedCount] = useState(0);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!guestToken) {
      setInspectError(t("qr.invalidToken", "Missing QR event token."));
      setInspectLoading(false);
      return;
    }

    let active = true;
    async function inspectToken() {
      setInspectLoading(true);
      setInspectError(null);
      const res = await apiRequest<InspectedEventInfo>(
        `/api/v1/guest-uploads/public/qr/inspect/${encodeURIComponent(guestToken)}/`
      );
      if (!active) return;
      if (res.success && res.data) {
        setEventInfo(res.data);
      } else {
        setEventInfo(null);
        setInspectError(
          res.error?.message ||
            t("qr.invalidToken", "This QR code is invalid, expired, or has reached its upload limit.")
        );
      }
      setInspectLoading(false);
    }

    inspectToken();
    return () => {
      active = false;
    };
  }, [guestToken, t]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      files.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilesSelected = (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setSubmitError(null);
    const added: StagedGuestFile[] = Array.from(fileList).map((file, idx) => ({
      id: `f-${Date.now()}-${idx}`,
      file,
      name: file.name,
      sizeLabel: formatBytes(file.size),
      previewUrl: URL.createObjectURL(file),
      kind: inferKind(file),
    }));
    setFiles((prev) => [...prev, ...added]);
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const startLiveCamera = async (mode: "environment" | "user") => {
    stopCameraStream();
    setCameraError(null);
    setCameraStarting(true);

    if (typeof navigator === "undefined" || typeof navigator.mediaDevices?.getUserMedia !== "function") {
      setCameraStarting(false);
      setCameraModalOpen(false);
      // Plain HTTP LAN mobile contexts block getUserMedia; open native phone camera input directly
      cameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(
        "Live camera permission unavailable in this browser context. Tap 'Use Phone Camera App' below to open your device camera directly."
      );
    } finally {
      setCameraStarting(false);
    }
  };

  const handleOpenCameraOption = () => {
    setSubmitError(null);
    if (typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function") {
      setCameraModalOpen(true);
      void startLiveCamera(facingMode);
    } else {
      cameraInputRef.current?.click();
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    void startLiveCamera(next);
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `camera_${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        handleFilesSelected([captured]);
        stopCameraStream();
        setCameraModalOpen(false);
      },
      "image/jpeg",
      0.92
    );
  };

  const handleCloseCameraModal = () => {
    stopCameraStream();
    setCameraModalOpen(false);
    setCameraError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventInfo) return;
    if (!uploaderName.trim()) {
      setSubmitError(t("qr.nameRequired", "Please enter your name before uploading."));
      return;
    }
    if (files.length === 0) {
      setSubmitError(t("qr.fileRequired", "Please take a photo or choose a file from your gallery."));
      return;
    }

    setIsUploading(true);
    setSubmitError(null);

    try {
      const nickname = kinshipRelation
        ? `${uploaderName.trim()} (${kinshipRelation})`
        : uploaderName.trim();

      const sessionRes = await apiRequest(`/api/v1/guest-uploads/public/sessions/start/`, {
        method: "POST",
        body: JSON.stringify({
          qr_token: guestToken,
          guest_nickname: nickname,
        }),
      });

      const sessionToken = sessionRes.data?.session_token;
      if (!sessionRes.success || !sessionToken) {
        setSubmitError(
          sessionRes.error?.message ||
            "Could not start a guest upload session for this QR code."
        );
        setIsUploading(false);
        return;
      }

      let successUploads = 0;
      for (const item of files) {
        const fd = new FormData();
        fd.append("file", item.file);
        fd.append("media_type", item.kind);
        if (blessingMessage.trim()) {
          fd.append("caption", blessingMessage.trim());
        }

        const upJson = await apiRequest(`/api/v1/guest-uploads/public/upload/`, {
          method: "POST",
          headers: {
            "X-Guest-Session": sessionToken,
          },
          body: fd,
        });

        if (!upJson.success) {
          setSubmitError(
            upJson?.error?.message || `Failed to upload ${item.name}. Please try again.`
          );
          setIsUploading(false);
          return;
        }
        successUploads += 1;
      }

      setUploadedCount(successUploads);
      setIsSubmitted(true);
    } catch {
      setSubmitError("Network error while uploading your event photos. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const formattedGregDate = eventInfo?.start_datetime
    ? new Date(eventInfo.start_datetime).toLocaleDateString("en-US", {
        weekday: "short",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
  const localEth = eventInfo?.start_datetime ? gregorianToEthiopian(eventInfo.start_datetime) : null;
  const ethLabel = eventInfo?.ethiopian_date || localEth?.formattedAmharic || "";

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] text-[#2B2B2B] dark:bg-[#0B0B0D] dark:text-[#FAFAFA]">
      <HeritageBackdrop />
      {/* Mobile-First Header (Fixed) */}
      <header className="relative z-20 shrink-0 border-b border-[#EAE3D6]/90 dark:border-[#242429] bg-white/90 dark:bg-[#141417]/90 backdrop-blur-md px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleBack}
              aria-label={tr("Go back")}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#5A5A5A] transition-colors hover:border-[#C18B58] hover:text-[#2B2B2B] dark:border-[#2D2D34] dark:bg-[#1A1A1F] dark:text-[#D4D4DC] dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-brand-ink" />
              <span>{tr("Back")}</span>
            </button>

            <Link href="/" className="flex items-center gap-2">
              <KinKeepLogoMark className="h-7 w-7" />
              <span className="font-serif text-base font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Adera")}
              </span>
            </Link>
            <span className="hidden sm:inline-flex rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink">
              {t("qr.guestPortal", "Guest Portal")}
            </span>
          </div>
          <PreferenceControls compact />
        </div>
      </header>

      <div className="relative z-10 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-lg px-5 py-6">
        {inspectLoading ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-12 text-center shadow-lg">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {t("qr.loadingEvent", "Loading event details from Adera...")}
            </p>
          </div>
        ) : inspectError || !eventInfo ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 text-center shadow-lg">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#FDF2F2] text-[#9A3B3B]">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h1 className="mt-4 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {t("qr.unavailableTitle", "Event QR Link Unavailable")}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
              {inspectError || "This QR code could not be verified."}
            </p>
          </div>
        ) : isSubmitted ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 text-center shadow-xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <p className="mt-4 font-serif text-xs font-semibold text-brand-ink uppercase tracking-wider">
              እንኳን አደረሳችሁ!
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {t("qr.thankYou", "Thank You")}, {uploaderName}!
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
              Your {uploadedCount} upload{uploadedCount === 1 ? "" : "s"} for{" "}
              <strong>{eventInfo.event_title}</strong> ({eventInfo.family_name}) have been received.
            </p>

            <div className="mt-6 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <div className="flex items-center justify-center gap-1.5 font-semibold text-[#3F6B4C] dark:text-[#7BC894]">
                <Sparkles className="h-4 w-4" />
                <span>
                  {eventInfo.require_moderation
                    ? "Queued for Family Host Approval"
                    : "Added Directly to Event Stream & Memory Vault"}
                </span>
              </div>
              <p className="mt-1 text-[12px]">
                {eventInfo.require_moderation
                  ? `The host can view and approve your upload right inside the ${eventInfo.event_title} Event page.`
                  : `Your photos are now visible in the ${eventInfo.event_title} memory stream.`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
                setFiles([]);
                setBlessingMessage("");
                setIsSubmitted(false);
              }}
              className="mt-6 w-full rounded-xl bg-brand py-3 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark"
            >
              {t("qr.uploadMore", "Upload More Moments")}
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Real Event Hero Header Card */}
            <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md overflow-hidden shadow-lg">
              {eventInfo.cover_image_url && (
                <div className="h-44 w-full bg-[#EAE3D6]">
                  <img
                    src={resolveMediaUrl(eventInfo.cover_image_url)}
                    alt={eventInfo.event_title}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="p-6 text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-3 py-1 text-[12px] font-semibold uppercase tracking-wider text-brand-ink">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{eventInfo.family_name}</span>
                </span>
                <h1 className="mt-3 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {eventInfo.event_title}
                </h1>
                {eventInfo.title_amharic && (
                  <p className="mt-1 text-xs font-medium text-brand-ink">
                    {eventInfo.title_amharic}
                  </p>
                )}

                <div className="mt-3 flex flex-col items-center gap-1.5 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                  {formattedGregDate && (
                    <div className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-brand-ink" />
                      <span>
                        {formattedGregDate}
                        {ethLabel ? ` · ${ethLabel}` : ""}
                      </span>
                    </div>
                  )}
                  {(eventInfo.location || eventInfo.location_city) && (
                    <div className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-brand-ink" />
                      <span>
                        {[eventInfo.location, eventInfo.location_city].filter(Boolean).join(", ")}
                      </span>
                    </div>
                  )}
                </div>

                {eventInfo.description && (
                  <p className="mt-3 text-xs leading-relaxed text-[#736B5E] dark:text-[#A1A1AA]">
                    {eventInfo.description}
                  </p>
                )}
              </div>
            </div>

            {submitError && (
              <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Main Upload Form */}
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: Two Clear Options — Camera Directly OR Upload from Gallery */}
              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 shadow-lg">
                <h2 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("1. Capture or Choose Photos")} ({files.length})
                </h2>
                <p className="mt-1 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  Take a live photo with your camera or choose existing photos &amp; videos from your gallery.
                </p>

                {/* Native camera input (mobile fallback) & Gallery multi-select input */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*,application/pdf"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files);
                  }}
                  className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
                >
                  {/* Option 1: Take Photo Directly with Camera */}
                  <button
                    type="button"
                    onClick={handleOpenCameraOption}
                    className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] p-5 text-center transition hover:bg-[#F3EAD9]"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-sm">
                      <Camera className="h-5 w-5" />
                    </div>
                    <p className="mt-2.5 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {t("qr.takeCamera", "Take Photo with Camera")}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {t("qr.takeCameraHint", "Open camera to snap & upload now")}
                    </p>
                  </button>

                  {/* Option 2: Upload from Gallery / Device Files */}
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-5 text-center transition hover:border-[#C18B58] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17]"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white dark:bg-[#141417] text-brand-ink border border-[#EAE3D6] dark:border-[#242429] shadow-sm">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="mt-2.5 text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {t("qr.uploadGallery", "Upload from Gallery")}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {t("qr.uploadGalleryHint", "Pick existing photos, videos, or audio")}
                    </p>
                  </button>
                </div>

                {files.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        className="relative overflow-hidden rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] group"
                      >
                        <div className="relative h-24 w-full flex items-center justify-center bg-[#EAE3D6]">
                          {file.kind === "IMAGE" ? (
                            <img
                              src={file.previewUrl}
                              alt={file.name}
                              className="h-full w-full object-cover"
                            />
                          ) : file.kind === "VIDEO" ? (
                            <Film className="h-7 w-7 text-brand-ink" />
                          ) : file.kind === "AUDIO" ? (
                            <Volume2 className="h-7 w-7 text-brand-ink" />
                          ) : (
                            <FileText className="h-7 w-7 text-brand-ink" />
                          )}
                          <button aria-label={tr("Remove")}
                            type="button"
                            onClick={() => handleRemoveFile(file.id)}
                            className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white hover:bg-black"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="p-2">
                          <p className="truncate text-[11px] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                            {file.name}
                          </p>
                          <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">{file.sizeLabel}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 2: Guest Identity & Blessing */}
              <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 shadow-lg space-y-4">
                <h2 className="font-serif text-base font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  2. {tr("Sign Your Contribution")}
                </h2>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Your Name")} *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={tr("e.g. Selamawit Tadesse")}
                    value={uploaderName}
                    onChange={(e) => setUploaderName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Relation to")} {eventInfo.family_name}
                  </label>
                  <select
                    value={kinshipRelation}
                    onChange={(e) => setKinshipRelation(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  >
                    <option value="Relative">{tr("Family Member / Relative")}</option>
                    <option value="Friend">{tr("Close Family Friend")}</option>
                    <option value="In-Law">{tr("In-Law (አማች)")}</option>
                    <option value="Elder">{tr("Family Elder (ሽማግሌ)")}</option>
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <MessageSquare className="h-3.5 w-3.5 text-brand-ink" />
                    <span>{tr("Blessing or Memory Caption (Optional)")}</span>
                  </label>
                  <textarea
                    rows={3}
                    placeholder={tr("Share a note about these photos or a blessing for the event...")}
                    value={blessingMessage}
                    onChange={(e) => setBlessingMessage(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isUploading || !uploaderName.trim() || files.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-4 text-sm font-semibold text-white shadow-md hover:bg-brand-dark disabled:opacity-50 transition"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{tr("Uploading to")} {eventInfo.event_title}...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>
                      Share {files.length} Photo{files.length === 1 ? "" : "s"} &amp; Blessing
                    </span>
                  </>
                )}
              </button>

              {eventInfo.require_moderation && (
                <p className="flex items-center justify-center gap-1.5 text-center text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  <ImageIcon className="h-3.5 w-3.5 text-brand-ink" />
                  <span>
                    Submissions appear in the host&apos;s Event review section before public display.
                  </span>
                </p>
              )}
            </form>
          </div>
        )}
        </div>
      </div>

      {/* Live Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EAE3D6] dark:border-[#242429] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-brand-ink" />
                <span className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {t("qr.takeCamera", "Take Photo with Camera")}
                </span>
              </div>
              <button aria-label={tr("Close")}
                type="button"
                onClick={handleCloseCameraModal}
                className="rounded-lg p-1 text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative bg-black aspect-[4/3] flex items-center justify-center">
              {cameraStarting && (
                <div className="text-center text-white text-xs space-y-2">
                  <Loader2 className="h-7 w-7 animate-spin mx-auto text-brand-ink" />
                  <p>{tr("Starting camera...")}</p>
                </div>
              )}
              {cameraError ? (
                <div className="p-6 text-center text-xs text-white space-y-3">
                  <AlertTriangle className="h-7 w-7 mx-auto text-amber-400" />
                  <p className="leading-relaxed">{cameraError}</p>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-4 bg-[#FAF8F5] dark:bg-[#1A1A1F]">
              <button
                type="button"
                onClick={handleFlipCamera}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-brand-ink" />
                <span>{t("qr.switchCamera", "Flip Camera")}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleCloseCameraModal();
                  cameraInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:border-[#C18B58]"
              >
                <span>{t("qr.useDeviceCamera", "Use Phone Camera App")}</span>
              </button>

              {!cameraError && (
                <button
                  type="button"
                  onClick={handleCaptureSnapshot}
                  disabled={cameraStarting}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  <span>{t("qr.capturePhoto", "Capture Photo")}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
