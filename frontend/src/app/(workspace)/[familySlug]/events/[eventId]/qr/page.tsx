"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import {
  ArrowLeft,
  QrCode,
  Download,
  Copy,
  Check,
  Printer,
  Tv,
  RefreshCw,
  Sparkles,
  ExternalLink,
  Loader2,
  MapPin,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import RealQRCode from "@/components/events/RealQRCode";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

export default function EventQrManagementPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  const eventId = (params?.eventId as string) || "";
  const { t, tr } = useLanguage();

  const [eventData, setEventData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [cardMode, setCardMode] = useState<"tent" | "slideshow">("tent");
  const [qrTarget, setQrTarget] = useState<"upload" | "event">("upload");
  const [copiedLink, setCopiedLink] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenerateSuccess, setRegenerateSuccess] = useState(false);
  const [guestToken, setGuestToken] = useState<string>("");

  useEffect(() => {
    if (!slug || !eventId) return;
    let mounted = true;
    async function init() {
      setLoading(true);
      const evRes = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventId}/`);
      if (!mounted) return;
      if (evRes.success && evRes.data) {
        setEventData(evRes.data);
        const evUuid = evRes.data.id;
        const cached = typeof window !== "undefined" ? localStorage.getItem(`kinkeep_event_qr_${evUuid}`) : null;
        if (cached) {
          // Verify the cached token is still active (not revoked, expired, or maxed out)
          const inspectRes = await apiRequest(
            `/api/v1/guest-uploads/public/qr/${encodeURIComponent(cached)}/`
          );
          if (!mounted) return;
          if (inspectRes.success && inspectRes.data?.valid) {
            setGuestToken(cached);
            setLoading(false);
            return;
          }
          if (typeof window !== "undefined") {
            localStorage.removeItem(`kinkeep_event_qr_${evUuid}`);
          }
        }
        // Generate a fresh scannable QR token for this event if none cached yet
        const qrRes = await apiRequest(
          `/api/v1/families/by-slug/${slug}/events/${evUuid}/qr-tokens/`,
          {
            method: "POST",
            body: JSON.stringify({
              label: `${evRes.data.title} QR`,
              expires_in_days: 30,
              max_uploads: 300,
            }),
          }
        );
        if (!mounted) return;
        if (qrRes.success && qrRes.data?.qr_token) {
          setGuestToken(qrRes.data.qr_token);
          if (typeof window !== "undefined") {
            localStorage.setItem(`kinkeep_event_qr_${evUuid}`, qrRes.data.qr_token);
          }
        }
      }
      setLoading(false);
    }
    init();
    return () => {
      mounted = false;
    };
  }, [slug, eventId]);

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const eventLink = `${origin}/${slug}/events/${eventData?.slug || eventId}`;
  const publicUploadUrl = guestToken ? `${origin}/events/upload/${guestToken}` : eventLink;
  const activeQrUrl = qrTarget === "upload" && guestToken ? publicUploadUrl : eventLink;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(activeQrUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleRegenerate = async () => {
    if (!eventData?.id) return;
    if (!confirm(tr("Generate a new QR upload token? Previously printed upload QR cards will stop working."))) {
      return;
    }
    setIsRegenerating(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/events/${eventData.id}/qr-tokens/`, {
      method: "POST",
      body: JSON.stringify({
        label: `${eventData.title} QR`,
        expires_in_days: 30,
        max_uploads: 300,
      }),
    });
    setIsRegenerating(false);
    if (res.success && res.data?.qr_token) {
      setGuestToken(res.data.qr_token);
      if (typeof window !== "undefined") {
        localStorage.setItem(`kinkeep_event_qr_${eventData.id}`, res.data.qr_token);
      }
      setRegenerateSuccess(true);
      setTimeout(() => setRegenerateSuccess(false), 3000);
    }
  };

  const handleDownloadPng = async () => {
    if (!activeQrUrl) return;
    const qrCanvas = await QRCode.toCanvas(activeQrUrl, {
      width: 600,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#2B2B2B", light: "#FFFFFF" },
    });

    // Render printable high-res PNG card with title, dates, venue & QR
    const card = document.createElement("canvas");
    card.width = 900;
    card.height = 1120;
    const ctx = card.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#F6F1E9";
    ctx.fillRect(0, 0, card.width, card.height);

    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#C18B58";
    ctx.lineWidth = 6;
    ctx.fillRect(40, 40, 820, 1040);
    ctx.strokeRect(40, 40, 820, 1040);

    ctx.fillStyle = "#C18B58";
    ctx.font = "bold 24px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("KINKEEP FAMILY ARCHIVE", 450, 115);

    ctx.fillStyle = "#2B2B2B";
    ctx.font = "bold 36px Georgia, serif";
    ctx.fillText((eventData?.title || "Family Event").slice(0, 40), 450, 175);

    ctx.fillStyle = "#736B5E";
    ctx.font = "22px sans-serif";
    const start = eventData?.start_datetime ? new Date(eventData.start_datetime) : new Date();
    const eth = gregorianToEthiopian(start);
    const ethLabel = eventData?.ethiopian_date || eth?.formattedAmharic || "";
    const gregLabel = start.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    ctx.fillText(`${gregLabel} · ${ethLabel}`.slice(0, 60), 450, 220);

    if (eventData?.location_name) {
      ctx.fillText(eventData.location_name.slice(0, 55), 450, 258);
    }

    ctx.drawImage(qrCanvas, 150, 300, 600, 600);

    ctx.fillStyle = "#2B2B2B";
    ctx.font = "bold 24px Georgia, serif";
    ctx.fillText(
      qrTarget === "upload" ? "Scan to Upload Event Photos" : "Scan for Event Details & Directions",
      450,
      965
    );

    ctx.fillStyle = "#736B5E";
    ctx.font = "16px monospace";
    ctx.fillText(activeQrUrl.slice(0, 72), 450, 1015);

    const link = document.createElement("a");
    link.download = `${(eventData?.slug || "kinkeep-event").slice(0, 40)}-qr.png`;
    link.href = card.toDataURL("image/png");
    link.click();
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F1E9] dark:bg-[#0B0B0D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#C18B58]" />
      </div>
    );
  }

  const start = eventData?.start_datetime ? new Date(eventData.start_datetime) : new Date();
  const eth = gregorianToEthiopian(start);
  const ethLabel = eventData?.ethiopian_date || eth?.formattedAmharic || "";
  const gregLabel = start.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
      {/* Top Header */}
      <div className="border-b border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-6 py-4 md:px-10 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={`/${slug}/events/${eventData?.slug || eventId}`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                {t("events.qrPortalTitle", "Event QR Code & Printable Card")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#B9AA95]">
                {eventData?.title || ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#2B2118] px-3.5 py-1.5 text-xs font-semibold text-[#C18B58] hover:bg-[#F3EAD9] dark:hover:bg-[#3A2C20]"
            >
              <Download className="h-4 w-4" />
              <span>{t("events.qrDownload", "Download QR PNG")}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] px-3.5 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#EAE3D6] dark:hover:bg-[#2D241C]"
            >
              <Printer className="h-4 w-4 text-[#C18B58]" />
              <span>{t("events.qrPrint", "Print QR Flyer")}</span>
            </button>
            {guestToken && (
              <Link
                href={`/events/upload/${guestToken}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                <ExternalLink className="h-4 w-4" />
                <span>{tr("Open Portal")}</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-6 py-8 md:px-10">
        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE3D6] dark:border-[#242429] pb-6 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-[#EFE9DF] p-1">
              <button
                type="button"
                onClick={() => setCardMode("tent")}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  cardMode === "tent"
                    ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                    : "text-[#736B5E] hover:text-[#2B2B2B]"
                }`}
              >
                <QrCode className="h-3.5 w-3.5 text-[#C18B58]" />
                <span>{tr("Printable Card")}</span>
              </button>
              <button
                type="button"
                onClick={() => setCardMode("slideshow")}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  cardMode === "slideshow"
                    ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                    : "text-[#736B5E] hover:text-[#2B2B2B]"
                }`}
              >
                <Tv className="h-3.5 w-3.5 text-[#C18B58]" />
                <span>{tr("Projector Display")}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[#EFE9DF] p-1">
              <button
                type="button"
                onClick={() => setQrTarget("upload")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  qrTarget === "upload"
                    ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                    : "text-[#736B5E] hover:text-[#2B2B2B]"
                }`}
              >
                {tr("Guest Upload QR")}
              </button>
              <button
                type="button"
                onClick={() => setQrTarget("event")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  qrTarget === "event"
                    ? "bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA] shadow-sm"
                    : "text-[#736B5E] hover:text-[#2B2B2B]"
                }`}
              >
                {tr("Event Details Link QR")}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#4A7C59]" /> : <Copy className="h-3.5 w-3.5 text-[#C18B58]" />}
              <span>{copiedLink ? tr("Link Copied") : tr("Copy Link")}</span>
            </button>

            <button
              type="button"
              onClick={handleRegenerate}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#9A3B3B] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRegenerating ? "animate-spin" : ""}`} />
              <span>{tr("Reset Token")}</span>
            </button>
          </div>
        </div>

        {regenerateSuccess && (
          <div className="mt-4 rounded-xl bg-[#EAF3EC] p-3 text-center text-xs font-semibold text-[#4A7C59] print:hidden">
            ✓ {tr("New scannable QR token generated!")}
          </div>
        )}

        {/* Printable Card Area */}
        <div className="mt-8 flex justify-center">
          {cardMode === "tent" ? (
            <div className="relative w-full max-w-md overflow-hidden rounded-3xl border-2 border-[#C18B58]/40 bg-white dark:bg-[#141417] p-8 text-center shadow-xl print:border print:shadow-none">
              <div className="mx-auto flex w-fit items-center gap-2 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] px-4 py-1 text-xs font-semibold text-[#C18B58]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tr("KinKeep Family Archive")}</span>
              </div>

              <h2 className="mt-4 font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA]">
                {eventData?.title}
              </h2>
              {eventData?.title_amharic && (
                <p className="mt-0.5 text-xs font-medium text-[#C18B58]">
                  {eventData.title_amharic}
                </p>
              )}
              <p className="mt-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                {gregLabel} · {ethLabel}
              </p>
              {eventData?.location_name && (
                <p className="mt-1 inline-flex items-center justify-center gap-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  <MapPin className="h-3 w-3 text-[#C18B58]" />
                  <span>{eventData.location_name}</span>
                </p>
              )}

              <div className="mx-auto my-5 h-px w-24 bg-[#EAE3D6]" />

              <div className="mx-auto flex w-fit items-center justify-center rounded-2xl border-2 border-dashed border-[#C18B58]/50 bg-white dark:bg-[#141417] p-4 shadow-inner">
                <RealQRCode value={activeQrUrl} size={220} />
              </div>

              <div className="mt-5 space-y-1">
                <p className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {qrTarget === "upload"
                    ? "Point Your Phone Camera to Upload Photos"
                    : "Scan to Open Event Details & Directions"}
                </p>
                <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                  Hosted by {eventData?.host?.full_name || eventData?.host_name || "Family Host"}
                </p>
              </div>

              <div className="mt-5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-2.5 text-[10px] text-[#736B5E] dark:text-[#A1A1AA] break-all">
                <span className="font-mono font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{activeQrUrl}</span>
              </div>
            </div>
          ) : (
            <div className="flex w-full flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] bg-[#2B2B2B] p-12 text-center text-white shadow-2xl">
              <span className="rounded-full bg-[#C18B58] px-4 py-1 text-xs font-semibold text-white">
                Live Event QR Display
              </span>
              <h2 className="mt-4 font-serif text-3xl font-bold md:text-4xl">
                {eventData?.title}
              </h2>
              <p className="mt-1 text-sm text-[#F6F1E9]/80">
                {gregLabel} · {ethLabel}
              </p>

              <div className="mt-8 flex items-center justify-center rounded-2xl bg-white dark:bg-[#141417] p-6 shadow-2xl">
                <RealQRCode value={activeQrUrl} size={260} />
              </div>

              <div className="mt-8 flex items-center gap-4 print:hidden">
                <Link
                  href={`/${slug}/events/${eventData?.slug || eventId}/stream`}
                  className="rounded-xl bg-[#C18B58] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
                >
                  Open Event Memory Stream
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
