"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, QrCode, RotateCcw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, LEAD, Reveal, SECTION } from "./Reveal";

const SHOTS = [
  { photo: "qr-vault-wedding-dance", by: "Yonas", spot: "left-[2%] top-[4%] w-[33%]", turn: -7 },
  { photo: "qr-vault-elders-toast", by: "Marta", spot: "right-[3%] top-[2%] w-[31%]", turn: 6 },
  { photo: "qr-vault-cousins-candid", by: "Liya", spot: "left-[5%] bottom-[2%] w-[31%]", turn: 5 },
  { photo: "qr-vault-banquet-table", by: "Dawit", spot: "right-[4%] bottom-[3%] w-[32%]", turn: -5 },
];

/** Visitors play a wedding guest: every press drops another photo into the family album. */
export function GuestAlbum() {
  const { tr } = useLanguage();
  const [count, setCount] = useState(3);
  const full = count === SHOTS.length;
  return (
    <section id="qr-vault" className="scroll-mt-16 overflow-hidden bg-[#F6F1E9] py-20 dark:bg-[#0B0B0D] sm:py-28">
      <div className={`${SECTION} grid items-center gap-12 lg:grid-cols-2`}>
        <Reveal>
          <h2 className={HEADING}>{tr("Every guest becomes your photographer")}</h2>
          <p className={LEAD}>
            {tr("Put one code on the table. Guests scan it and share their photos from their own phones, with no app and no account. You choose which ones join the family album.")}
          </p>
          <button
            type="button"
            onClick={() => setCount(full ? 0 : count + 1)}
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            {full ? <RotateCcw className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            {full ? tr("Start again") : tr("Share a photo as a guest")}
          </button>
          <p className="mt-3 text-[14px] tabular-nums text-[#6B6357] dark:text-[#B9AA95]" aria-live="polite">
            {count} / {SHOTS.length} {tr("photos in the album")}
          </p>
        </Reveal>
        <div className="relative mx-auto aspect-square w-full max-w-[580px]">
          <motion.div
            key={count}
            initial={{ scale: 1.07 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 14 }}
            className="absolute left-1/2 top-1/2 z-10 -ml-[19%] -mt-[22%] w-[38%] rounded-2xl bg-[#1D140D] p-4 text-center text-white shadow-2xl"
          >
            <span className="block rounded-xl bg-[#FFFEFC] p-2.5 text-[#1D140D]"><QrCode className="h-auto w-full" strokeWidth={1.4} /></span>
            <span className="mt-2.5 block font-serif text-[17px] font-semibold leading-tight">{tr("Selam & Dawit")}</span>
            <span className="text-[12.5px] text-[#F3C98B]">{tr("Scan to share")}</span>
          </motion.div>
          <AnimatePresence>
            {SHOTS.slice(0, count).map((s) => (
              <motion.figure
                key={s.photo}
                initial={{ opacity: 0, scale: 0.3, x: "0%", y: 120, rotate: 0 }}
                animate={{ opacity: 1, scale: 1, y: 0, rotate: s.turn }}
                exit={{ opacity: 0, scale: 0.6 }}
                whileHover={{ scale: 1.08, rotate: 0, zIndex: 20 }}
                transition={{ type: "spring", stiffness: 130, damping: 15 }}
                className={`absolute rounded-lg bg-[#FFFEFC] p-2 shadow-xl ${s.spot}`}
              >
                <span className="relative block aspect-[4/5] overflow-hidden rounded">
                  <Image src={`/assets/onboarding/${s.photo}.jpg`} alt="" fill sizes="200px" className="object-cover" />
                </span>
                <figcaption className="pt-1.5 text-center text-[13px] font-medium text-[#3B2A1C]">{tr(s.by)}</figcaption>
              </motion.figure>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
