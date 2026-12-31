"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTodayLocalIso, gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { HEADING, Reveal, SECTION } from "./Reveal";

/** Any date a visitor picks, shown the way both sides of the family would say it. */
export function TwoCalendars() {
  const { tr } = useLanguage();
  const [date, setDate] = useState("");
  useEffect(() => setDate(getTodayLocalIso()), []);
  const ethiopian = date ? gregorianToEthiopian(date) : null;
  const western = date ? new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <section id="calendars" className="scroll-mt-16 bg-[#F6F1E9] pb-20 dark:bg-[#0B0B0D] sm:pb-28">
      <div className={SECTION}>
        <Reveal className="rounded-3xl bg-[#1D140D] px-6 py-12 text-white sm:px-12 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className={`${HEADING} max-w-3xl`}>{tr("Your language. Your calendar.")}</h2>
            <label className="text-[14px] text-[#DCCFBE]">
              {tr("Try a birthday")}
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="kk-date mt-1.5 block rounded-lg border border-white/25 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div className="mt-10 grid gap-8 border-t border-white/15 pt-8 sm:grid-cols-2">
            {[
              { key: "am", name: tr("Ethiopian calendar"), value: ethiopian?.formattedAmharic, gold: true },
              { key: "en", name: tr("Gregorian calendar"), value: western, gold: false },
            ].map((c) => (
              <div key={c.key} className="min-h-[5.5rem]">
                <p className="text-[14px] text-[#DCCFBE]">{c.name}</p>
                <AnimatePresence mode="wait">
                  <motion.p
                    key={c.value || "-"}
                    initial={{ opacity: 0, rotateX: -70, y: 10 }}
                    animate={{ opacity: 1, rotateX: 0, y: 0 }}
                    exit={{ opacity: 0, rotateX: 70, y: -10 }}
                    transition={{ duration: 0.3 }}
                    className={`mt-1 font-serif text-3xl font-semibold leading-tight sm:text-[2.6rem] ${c.gold ? "text-[#F3C98B]" : ""}`}
                  >
                    {c.value || "\u00a0"}
                  </motion.p>
                </AnimatePresence>
              </div>
            ))}
          </div>
          <p className="mt-6 max-w-3xl [text-wrap:pretty] text-[17px] leading-relaxed text-[#E3D6C5]">
            {tr("Birthdays, holidays and gatherings carry both dates. The whole of Adera works in Amharic and English, so grandparents and grandchildren can both feel at home.")}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
