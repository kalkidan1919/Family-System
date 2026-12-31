"use client";

import { useState } from "react";
import Image from "next/image";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, LEAD, Reveal, SECTION } from "./Reveal";

const PHOTOS = [
  { photo: "era-1950s-sepia", name: "Studio portrait", place: "Addis Ababa", year: 1954, in: ["elders", "old"] },
  { photo: "moment-wedding-blessing", name: "The blessing", place: "Gondar", year: 2024, in: ["weddings", "elders"] },
  { photo: "era-1970s-film", name: "Coffee in the courtyard", place: "Gondar", year: 1974, in: ["elders", "old"] },
  { photo: "qr-vault-wedding-dance", name: "First dance", place: "Addis Ababa", year: 2024, in: ["weddings"] },
  { photo: "moment-baptism-courtyard", name: "Baptism morning", place: "Bahir Dar", year: 2019, in: ["children"] },
  { photo: "era-1990s-diaspora", name: "Graduation dinner", place: "Addis Ababa", year: 1997, in: ["children"] },
  { photo: "qr-vault-elders-toast", name: "A toast", place: "Addis Ababa", year: 2024, in: ["weddings", "elders"] },
  { photo: "story-grandfather-album", name: "Grandfather's album", place: "Gondar", year: 2023, in: ["elders", "children"] },
];
const ALBUMS = [
  { id: "all", name: "Every photo" },
  { id: "weddings", name: "Weddings" },
  { id: "elders", name: "Our elders" },
  { id: "children", name: "Children" },
  { id: "old", name: "Before 1980" },
];

/** A wall of family photographs; choosing an album lights up the ones that belong to it. */
export function AlbumWall() {
  const { tr } = useLanguage();
  const [album, setAlbum] = useState("all");
  return (
    <section id="albums" className="scroll-mt-16 bg-[#F6F1E9] py-20 dark:bg-[#0B0B0D] sm:py-28">
      <div className={SECTION}>
        <Reveal>
          <h2 className={`${HEADING} max-w-5xl`}>{tr("Albums that remember who, where and when")}</h2>
          <p className={LEAD}>
            {tr("Gather photos, videos, recordings and old documents into albums. Tag the people in them, then find any moment by person, place or era.")}
          </p>
        </Reveal>
        <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label={tr("Choose an album")}>
          {ALBUMS.map((a) => {
            const on = a.id === album;
            const count = a.id === "all" ? PHOTOS.length : PHOTOS.filter((p) => p.in.includes(a.id)).length;
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={on}
                onClick={() => setAlbum(a.id)}
                className={`rounded-full px-4 py-2 text-[14px] font-semibold transition-colors ${
                  on
                    ? "bg-[#1D140D] text-[#F3C98B] dark:bg-[#F3C98B] dark:text-[#22160D]"
                    : "border border-[#DDD3C2] hover:border-brand hover:text-brand-ink dark:border-[#2D2D34]"
                }`}
              >
                {tr(a.name)} <span className="tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
          {PHOTOS.map((p) => {
            const lit = album === "all" || p.in.includes(album);
            return (
              <li key={p.photo} className={`group transition-all duration-700 ${lit ? "" : "scale-[0.94] opacity-20 grayscale"}`}>
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#1A120C]">
                  <Image
                    src={`/assets/onboarding/${p.photo}.jpg`}
                    alt={tr(p.name)}
                    fill
                    sizes="(min-width: 768px) 280px, 50vw"
                    className="object-cover transition-transform duration-700 group-hover:scale-[1.06]"
                  />
                </div>
                <p className="mt-2.5 font-serif text-[16px] font-semibold leading-tight">{tr(p.name)}</p>
                <p className="mt-0.5 text-[13.5px] text-[#6B6357] dark:text-[#B9AA95]">{tr(p.place)}, {p.year}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
