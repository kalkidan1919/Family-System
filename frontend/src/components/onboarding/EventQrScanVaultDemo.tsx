"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Camera, CheckCircle2, QrCode, Smartphone, Sparkles } from "lucide-react";
import RealQRCode from "@/components/events/RealQRCode";
import { useLanguage } from "@/contexts/LanguageContext";

const VAULT_TILES = [
  { id: "v1", label: "ሰርግ", sub: "01", accent: "from-[#D49E6A] to-[#8F5B2D]" },
  { id: "v2", label: "በዓል", sub: "02", accent: "from-[#B5653B] to-[#7A3B22]" },
  { id: "v3", label: "ቡና", sub: "03", accent: "from-[#7E8D68] to-[#4A5D3B]" },
  { id: "v4", label: "ቤተሰብ", sub: "04", accent: "from-[#C18B58] to-[#6B4220]" },
];

interface EventQrScanVaultDemoProps {
  compact?: boolean;
  darkSurface?: boolean;
}

export function EventQrScanVaultDemo({
  compact = false,
  darkSurface = false,
}: EventQrScanVaultDemoProps) {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [pulsePhase, setPulsePhase] = useState(0);

  // Subtle stepped phase indicator synced with floating photo upload animation
  useEffect(() => {
    if (shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      setPulsePhase((prev) => (prev + 1) % 4);
    }, 1150);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        darkSurface
          ? "bg-black/75 backdrop-blur-md border-white/15 text-white"
          : "bg-[#FAF7F2] dark:bg-[#16161B] border-[#E4DDD0] dark:border-[#242429] text-[#181716] dark:text-[#FAFAFA]"
      } ${compact ? "p-3" : "p-4 sm:p-5"}`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C18B58]">
          <QrCode className="w-3.5 h-3.5" />
          <span>{tr("Scan-to-Vault Flow")}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
            darkSurface
              ? "bg-emerald-500/20 text-emerald-300"
              : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <Sparkles className="w-2.5 h-2.5" />
          <span>{tr("Live Loop")}</span>
        </span>
      </div>

      {/* Micro-Frame Stage: Phone Sweeping QR -> Wedding Tiles Floating Into Shared Family Grid */}
      <div
        className={`relative grid grid-cols-12 gap-2.5 items-center ${
          compact ? "min-h-[118px]" : "min-h-[146px]"
        }`}
      >
        {/* Left: KinKeep Table QR Card + Animated Sweeping Phone Camera Silhouette */}
        <div className="col-span-5 relative flex items-center justify-center py-2">
          <div className="relative rounded-xl bg-white p-1.5 shadow-md border border-[#E4DDD0]">
            <RealQRCode
              value="https://kinkeep.app/events/rsvp/demo"
              size={compact ? 52 : 64}
            />

            {/* Animated Sweeping Phone Silhouette + Gold Scan Laser */}
            <motion.div
              aria-hidden="true"
              animate={
                shouldReduceMotion
                  ? undefined
                  : {
                      x: [-6, 8, -4, -6],
                      y: [-6, 10, -2, -6],
                      rotate: [-3, 3, -1, -3],
                    }
              }
              transition={{
                duration: 4.2,
                repeat: Infinity,
                ease: "easeInOut",
              }}
              className="pointer-events-none absolute -right-4 -bottom-3 w-11 h-16 rounded-xl border-2 border-[#E4BD88] bg-[#18120D]/80 backdrop-blur-sm shadow-lg flex flex-col items-center justify-between p-1"
            >
              <span className="w-4 h-0.5 rounded-full bg-white/40" />
              <div className="relative w-full flex-1 flex items-center justify-center overflow-hidden rounded-md bg-white/5 my-0.5">
                <Camera className="w-3.5 h-3.5 text-[#E4BD88]" />
                <motion.span
                  animate={
                    shouldReduceMotion
                      ? undefined
                      : { y: [-12, 12, -12] }
                  }
                  transition={{
                    duration: 1.8,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                  className="absolute inset-x-0.5 h-0.5 bg-[#E4BD88] shadow-[0_0_6px_#E4BD88]"
                />
              </div>
              <Smartphone className="w-2.5 h-2.5 text-white/60" />
            </motion.div>
          </div>
        </div>

        {/* Center Floating Photo Stream Arrow Track */}
        <div className="col-span-2 relative h-24 flex items-center justify-center overflow-visible">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              aria-hidden="true"
              initial={false}
              animate={
                shouldReduceMotion
                  ? { opacity: 0.9, y: 0, x: 0 }
                  : {
                      opacity: [0, 1, 1, 0],
                      x: [-16, 0, 16],
                      y: [22, -4, -18],
                      scale: [0.65, 1, 0.78],
                      rotate: [i % 2 === 0 ? -8 : 8, 0, i % 2 === 0 ? 5 : -5],
                    }
              }
              transition={{
                duration: 2.8,
                delay: i * 0.9,
                repeat: Infinity,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute w-7 h-7 rounded-lg bg-gradient-to-br from-[#F6E4CC] to-[#C18B58] border border-white/80 shadow-md flex items-center justify-center"
            >
              <Camera className="w-3.5 h-3.5 text-[#18120D]" />
            </motion.div>
          ))}
        </div>

        {/* Right: Shared 2x2 Family Vault Photo Grid */}
        <div className="col-span-5">
          <div
            className={`rounded-xl border p-2 grid grid-cols-2 gap-1.5 ${
              darkSurface
                ? "bg-white/5 border-white/15"
                : "bg-white dark:bg-[#111115] border-[#EAE3D6] dark:border-[#242429]"
            }`}
          >
            {VAULT_TILES.map((tile, idx) => {
              const lit = pulsePhase >= idx || Boolean(shouldReduceMotion);
              return (
                <motion.div
                  key={tile.id}
                  animate={
                    shouldReduceMotion
                      ? undefined
                      : {
                          scale: lit && pulsePhase === idx ? 1.06 : 1,
                          opacity: lit ? 1 : 0.48,
                        }
                  }
                  transition={{ duration: 0.3 }}
                  className={`rounded-lg bg-gradient-to-br ${tile.accent} p-2 flex flex-col justify-between min-h-[38px] text-white shadow-sm`}
                >
                  <span className="text-[9px] font-mono opacity-80">{tile.sub}</span>
                  <span className="text-[10px] font-semibold leading-none">{tile.label}</span>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Concise Status Footer */}
      <div
        className={`mt-2 rounded-xl px-3 py-1.5 border flex items-center justify-between gap-2 text-[11px] ${
          darkSurface
            ? "bg-white/5 border-white/10 text-[#EADBC8]"
            : "bg-white dark:bg-[#111115] border-[#EAE3D6] dark:border-[#242429] text-[#5F574D] dark:text-[#A4A4B0]"
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>{tr("Guests scan · Wedding photos join the vault")}</span>
        </span>
        <span className="font-mono text-[10px] text-[#C18B58] font-semibold shrink-0">
          QR → 4x
        </span>
      </div>
    </div>
  );
}
