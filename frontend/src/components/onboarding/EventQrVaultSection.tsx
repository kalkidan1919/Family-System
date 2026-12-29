"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Camera,
  CheckCircle2,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import RealQRCode from "@/components/events/RealQRCode";
import { useLanguage } from "@/contexts/LanguageContext";

const QR_EVENTS = [
  {
    id: "wedding",
    tab: "Wedding · ሰርግ",
    title: "Abebe & Hanna Wedding",
    ethiopianDate: "Meskerem 17, 2018 E.C.",
    table: "Table 04 · Grand Hall",
    qrUrl: "https://kinkeep.app/events/upload/wedding-demo",
  },
  {
    id: "enkutatash",
    tab: "Enkutatash · እንቁጣጣሽ",
    title: "Tadesse New Year Gathering",
    ethiopianDate: "Meskerem 1, 2018 E.C.",
    table: "Garden Terrace · Table 01",
    qrUrl: "https://kinkeep.app/events/upload/enkutatash-demo",
  },
  {
    id: "feast",
    tab: "Buna & Feast · ድግስ",
    title: "Sunday Family Reunion",
    ethiopianDate: "Tikimt 12, 2018 E.C.",
    table: "Courtyard · Welcome Stand",
    qrUrl: "https://kinkeep.app/events/upload/reunion-demo",
  },
];

const VAULT_PHOTOS = [
  {
    id: "dance",
    src: "/assets/onboarding/qr-vault-wedding-dance.jpg",
    alt: "Ethiopian bride and groom dancing under warm courtyard lights surrounded by clapping wedding guests",
    guest: "Dawit · Table 04",
    caption: "Courtyard Dance",
    objectPos: "object-[center_18%]",
  },
  {
    id: "cousins",
    src: "/assets/onboarding/qr-vault-cousins-candid.jpg",
    alt: "Smiling Ethiopian cousins in white tibeb attire laughing together in golden garden light",
    guest: "Selam · Garden",
    caption: "Cousins Portrait",
    objectPos: "object-[center_18%]",
  },
  {
    id: "elders",
    src: "/assets/onboarding/qr-vault-elders-toast.jpg",
    alt: "Smiling Ethiopian grandparents seated beside a silver coffee tray and celebration flowers",
    guest: "Aster · Honor Table",
    caption: "Elders Blessing",
    objectPos: "object-[center_18%]",
  },
  {
    id: "banquet",
    src: "/assets/onboarding/qr-vault-banquet-table.jpg",
    alt: "Ethiopian wedding table decorated with woven mesob, Adey Abeba daisies, and warm candles",
    guest: "Hanna · Main Hall",
    caption: "Banquet Decor",
    objectPos: "object-center",
  },
];

export function EventQrVaultSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [selectedEventIdx, setSelectedEventIdx] = useState(0);
  const [syncedCount, setSyncedCount] = useState(1);

  const activeEvent = QR_EVENTS[selectedEventIdx];

  // Continuous loop advancing synced vault photo highlights cleanly
  useEffect(() => {
    if (shouldReduceMotion) {
      setSyncedCount(4);
      return;
    }
    const timer = window.setInterval(() => {
      setSyncedCount((prev) => (prev >= 4 ? 1 : prev + 1));
    }, 1700);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion, selectedEventIdx]);

  const handleReplay = () => {
    setSyncedCount(1);
  };

  return (
    <section
      id="qr-vault"
      className="relative min-h-[calc(100vh-4rem)] flex items-center bg-[#16110C] text-white py-12 sm:py-16 border-t border-[#C18B58]/25 overflow-hidden scroll-mt-16"
    >
      {/* Warm Ambient Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/3 -translate-y-1/2 h-[30rem] w-[36rem] rounded-full bg-[#C18B58]/15 blur-[130px]"
      />

      <motion.div
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 36, scale: 0.96 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.14 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 will-change-transform"
      >
        {/* Top Row: Spacious Heading + Interactive Event Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C18B58]/20 border border-[#C18B58]/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#E4BD88] mb-2.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>{tr("Event QR Scan-to-Vault")}</span>
            </span>
            <h2 className="font-serif text-2xl sm:text-[2rem] lg:text-[2.35rem] font-normal leading-tight text-balance">
              {tr("Scan at the table. Watch memories land live.")}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {QR_EVENTS.map((ev, idx) => {
              const active = idx === selectedEventIdx;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setSelectedEventIdx(idx);
                    setSyncedCount(1);
                  }}
                  aria-pressed={active}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] ${
                    active
                      ? "bg-[#C18B58] text-white border-[#E4BD88]"
                      : "bg-white/5 text-white/80 border-white/15 hover:border-white/35"
                  }`}
                >
                  {tr(ev.tab)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleReplay}
              aria-label={tr("Replay scan cycle")}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 px-3 py-1.5 text-xs text-[#E4BD88] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr("Replay")}</span>
            </button>
          </div>
        </div>

        {/* Dedicated 2-Column Stage: Left = Oversized QR Stand + Phone Scanner | Right = Shared Family Photo Vault */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-center">
          {/* LEFT: Brass Table Stand + Sweeping Phone Camera Silhouette */}
          <div className="lg:col-span-5 relative flex flex-col items-center">
            <div className="relative w-full max-w-md rounded-3xl border border-[#C18B58]/40 bg-gradient-to-b from-[#231B14] to-[#17120D] p-6 sm:p-7 shadow-[0_28px_72px_rgba(0,0,0,0.5)]">
              <div className="flex items-center justify-between text-[11px] text-[#EADBC8] mb-4">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#E4BD88]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{tr(activeEvent.table)}</span>
                </span>
                <span className="font-mono text-[10px] text-white/75">
                  {activeEvent.ethiopianDate}
                </span>
              </div>

              {/* Central Ivory Table Card Holding Real Scannable QR Code */}
              <div className="relative mx-auto w-fit rounded-2xl bg-[#FAF6EE] text-[#181716] p-5 shadow-2xl border-2 border-[#E4BD88]">
                <p className="text-center font-serif text-sm font-bold text-[#181716] mb-3">
                  {tr(activeEvent.title)}
                </p>

                <div className="relative rounded-xl bg-white p-2.5 border border-[#E4DDD0] mx-auto w-fit">
                  <RealQRCode value={activeEvent.qrUrl} size={142} />

                  {/* Animated Sweeping Phone Camera Silhouette + Laser Reticle */}
                  <motion.div
                    aria-hidden="true"
                    animate={
                      shouldReduceMotion
                        ? undefined
                        : {
                            x: [-16, 14, -8, -16],
                            y: [-10, 14, -4, -10],
                            rotate: [-4, 4, -2, -4],
                          }
                    }
                    transition={{
                      duration: 4.8,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                    className="pointer-events-none absolute -right-10 -bottom-6 w-24 h-36 rounded-2xl border-2 border-[#E4BD88] bg-[#14100C]/85 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.65)] p-2 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="w-5 h-1 rounded-full bg-white/30" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    </div>

                    <div className="relative flex-1 my-1.5 rounded-lg border border-dashed border-[#E4BD88]/70 bg-white/5 flex items-center justify-center overflow-hidden">
                      <Camera className="w-6 h-6 text-[#E4BD88]" />
                      <motion.span
                        animate={
                          shouldReduceMotion ? undefined : { y: [-24, 24, -24] }
                        }
                        transition={{
                          duration: 1.9,
                          repeat: Infinity,
                          ease: "linear",
                        }}
                        className="absolute inset-x-1 h-0.5 bg-[#E4BD88] shadow-[0_0_10px_#E4BD88]"
                      />
                    </div>

                    <div className="flex items-center justify-center gap-1 text-[9px] text-emerald-300 font-semibold">
                      <Smartphone className="w-3 h-3" />
                      <span>{tr("Scanning")}</span>
                    </div>
                  </motion.div>
                </div>

                <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-[#9A6838] font-semibold">
                  {tr("KinKeep Guest QR")}
                </p>
              </div>

              {/* Floating Mini Photo Cards Rising Toward the Shared Family Vault */}
              <div
                aria-hidden="true"
                className="hidden lg:block pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 w-24 h-44 z-20"
              >
                {[0, 1, 2].map((i) => (
                  <motion.div
                    key={i}
                    animate={
                      shouldReduceMotion
                        ? { opacity: 0.9, x: 0, y: 0 }
                        : {
                            opacity: [0, 1, 1, 0],
                            x: [-14, 18, 52],
                            y: [28, -8, -42],
                            scale: [0.7, 1, 0.8],
                            rotate: [i % 2 === 0 ? -10 : 10, 0, i % 2 === 0 ? 6 : -6],
                          }
                    }
                    transition={{
                      duration: 3.1,
                      delay: i * 1.02,
                      repeat: Infinity,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="absolute left-2 top-1/2 w-10 h-12 rounded-lg bg-[#FAF6EE] border border-[#E4BD88] p-1 shadow-xl flex flex-col justify-between"
                  >
                    <div className="flex-1 rounded bg-gradient-to-br from-[#D49E6A] to-[#8F5B2D] flex items-center justify-center">
                      <Camera className="w-3.5 h-3.5 text-white" />
                    </div>
                    <span className="h-1 w-6 rounded-full bg-[#C18B58]/50 mx-auto mt-0.5" />
                  </motion.div>
                ))}
              </div>

              {/* Rising Floating Mini Photo Cards Streaming Outward */}
              <div className="mt-6 flex items-center justify-between gap-2 rounded-2xl bg-black/45 border border-white/10 px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-2 text-emerald-300 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {syncedCount}/4 {tr("Photos synced to Family Vault")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E4BD88]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{tr("No App")}</span>
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT: Shared Illuminated 2x2 Celebration Family Vault Grid */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#C18B58]/30 bg-[#0F0B08]/90 p-4 sm:p-5 shadow-[0_28px_72px_rgba(0,0,0,0.55)]">
              <div className="flex items-center justify-between gap-2 mb-3.5 px-1">
                <div>
                  <p className="font-serif text-base sm:text-lg font-semibold text-white">
                    {tr(activeEvent.title)} · {tr("Family Vault")}
                  </p>
                  <p className="text-[11px] text-[#B8AC9D]">
                    {tr("Every scanned photo streams into your private archive")}
                  </p>
                </div>
                <span className="rounded-full bg-[#C18B58]/20 border border-[#C18B58]/40 px-3 py-1 text-[11px] font-semibold text-[#E4BD88] tabular-nums shrink-0">
                  {syncedCount}/4 {tr("Synced")}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {VAULT_PHOTOS.map((photo, idx) => {
                  const uploaded = idx < syncedCount;
                  const newest = idx === syncedCount - 1;
                  return (
                    <motion.div
                      key={photo.id}
                      animate={
                        shouldReduceMotion
                          ? { opacity: 1, scale: 1 }
                          : {
                              opacity: uploaded ? 1 : 0.4,
                              scale: newest ? 1.02 : uploaded ? 1 : 0.96,
                              y: uploaded ? 0 : 10,
                            }
                      }
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className={`group relative aspect-[4/3] rounded-2xl overflow-hidden border transition-colors ${
                        newest
                          ? "border-[#E4BD88] ring-2 ring-[#C18B58]/40 shadow-[0_12px_36px_rgba(193,139,88,0.28)]"
                          : uploaded
                          ? "border-[#C18B58]/35"
                          : "border-white/10"
                      }`}
                    >
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        sizes="(max-width: 1024px) 50vw, 340px"
                        className={`object-cover ${photo.objectPos} transition-transform duration-500 group-hover:scale-105`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />

                      <AnimatePresence>
                        {uploaded && (
                          <motion.span
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            className={`absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${
                              newest
                                ? "bg-emerald-500 text-white shadow"
                                : "bg-black/60 text-emerald-300 border border-emerald-400/40"
                            }`}
                          >
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>{newest ? tr("Just Uploaded") : tr("Saved")}</span>
                          </motion.span>
                        )}
                      </AnimatePresence>

                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-white">
                        <div>
                          <p className="font-serif text-xs sm:text-sm font-semibold leading-tight">
                            {tr(photo.caption)}
                          </p>
                          <p className="text-[10px] text-[#EADBC8]/90">{tr(photo.guest)}</p>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
