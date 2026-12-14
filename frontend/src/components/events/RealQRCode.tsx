"use client";

import React, { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface RealQRCodeProps {
  value: string;
  size?: number;
  className?: string;
  onDataUrlReady?: (dataUrl: string) => void;
}

export default function RealQRCode({
  value,
  size = 240,
  className = "",
  onDataUrlReady,
}: RealQRCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!value || !canvasRef.current) return;
    let active = true;
    QRCode.toCanvas(
      canvasRef.current,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#2B2B2B",
          light: "#FFFFFF",
        },
      },
      (err) => {
        if (!err && active && canvasRef.current && onDataUrlReady) {
          onDataUrlReady(canvasRef.current.toDataURL("image/png"));
        }
      }
    );
    return () => {
      active = false;
    };
  }, [value, size, onDataUrlReady]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={className}
      aria-label="Event QR code"
    />
  );
}
