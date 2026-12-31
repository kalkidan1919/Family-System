"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Move, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

interface PhotoCropAdjusterModalProps {
  file: File | null;
  title: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void | Promise<void>;
  tr: (s: string) => string;
}

const FRAME_SIZE = 260;
const OUTPUT_SIZE = 512;

export function PhotoCropAdjusterModal({
  file,
  title,
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
  tr,
}: PhotoCropAdjusterModalProps) {
  const [imageUrl, setImageUrl] = useState<string>("");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!file) {
      setImageUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!file || !imageUrl) return null;

  const baseScale =
    naturalSize.w > 0 && naturalSize.h > 0
      ? Math.max(FRAME_SIZE / naturalSize.w, FRAME_SIZE / naturalSize.h)
      : 1;
  const effectiveScale = baseScale * zoom;
  const renderedW = naturalSize.w * effectiveScale;
  const renderedH = naturalSize.h * effectiveScale;
  const maxOffsetX = Math.max(0, (renderedW - FRAME_SIZE) / 2);
  const maxOffsetY = Math.max(0, (renderedH - FRAME_SIZE) / 2);

  const clampOffset = (x: number, y: number, mX = maxOffsetX, mY = maxOffsetY) => ({
    x: Math.max(-mX, Math.min(mX, x)),
    y: Math.max(-mY, Math.min(mY, y)),
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    const nextScale = baseScale * nextZoom;
    const nextMaxX = Math.max(0, (naturalSize.w * nextScale - FRAME_SIZE) / 2);
    const nextMaxY = Math.max(0, (naturalSize.h * nextScale - FRAME_SIZE) / 2);
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextMaxX, nextMaxY));
  };

  const handleApplyCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !naturalSize.w || !naturalSize.h) {
      await onConfirm(file);
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      await onConfirm(file);
      return;
    }

    const ratio = OUTPUT_SIZE / FRAME_SIZE;
    const drawW = renderedW * ratio;
    const drawH = renderedH * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.fillStyle = "#FAF7F2";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    if (!blob) {
      await onConfirm(file);
      return;
    }
    const baseName = (file.name || "group-photo").replace(/\.[^.]+$/, "");
    const cropped = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    await onConfirm(cropped);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E5DDD0] dark:border-[#2C2823] bg-[#FAF7F2] dark:bg-[#141417] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D] flex items-center justify-between">
          <div>
            <h3 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA]">{title}</h3>
            <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4]">
              {tr("Drag image to reposition and adjust zoom before saving.")}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={tr("Close")}
            className="p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2D2D34] text-[#736B5E] dark:text-[#A1A1AA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center space-y-5">
          {/* Interactive Crop Viewport */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative overflow-hidden rounded-2xl border-2 border-[#C18B58] bg-[#EFE9DF] dark:bg-[#1D1B18] shadow-inner cursor-grab active:cursor-grabbing select-none touch-none"
            style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt={tr("Adjust photo")}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNaturalSize({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
              }}
              className="pointer-events-none max-w-none absolute left-1/2 top-1/2"
              style={{
                width: renderedW || FRAME_SIZE,
                height: renderedH || FRAME_SIZE,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
            />
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 text-white text-[10px] font-semibold">
              <Move className="w-3 h-3" />
              <span>{tr("Drag to adjust")}</span>
            </div>
          </div>

          {/* Zoom Slider */}
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between text-xs text-[#4D4740] dark:text-[#D4D4DC] font-semibold">
              <span className="inline-flex items-center gap-1">
                <ZoomOut className="w-3.5 h-3.5 text-[#736B5E]" />
                {tr("Zoom")}
              </span>
              <span className="tabular-nums text-[#9C6635] dark:text-[#E5B88B]">
                {zoom.toFixed(1)}x
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={1}
                max={2.6}
                step={0.05}
                value={zoom}
                onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                className="flex-1 accent-[#C18B58]"
              />
              <ZoomIn className="w-4 h-4 text-[#736B5E] shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                title={tr("Reset position")}
                className="p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2E2E36] text-[#736B5E] hover:text-[#181716] dark:hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#DED4C5] dark:border-[#34343C] text-xs font-semibold text-[#34343C] dark:text-[#D4D4DC]"
          >
            {tr("Cancel")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleApplyCrop}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] disabled:opacity-50 text-white text-xs font-semibold"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
