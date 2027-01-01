"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Globe2, MousePointerClick } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { LivingTree, type LivingPerson } from "@/components/genealogy/LivingTree";
import { MagneticButton } from "./MagneticButton";

const PHOTOS = ["hero-gallery-wall", "celebration-dinner-qr", "heritage-flatlay"];

const FLIPS = [
  { script: "EN", sample: "Tadesse Family · Meskerem 17" },
  { script: "አማ", sample: "የታደሰ ቤተሰብ · መስከረም 17" },
];

/** A sample family for visitors to explore: [id, name, Amharic name, gender, born, parents, partners]. */
const SAMPLE: [string, string, string, "MALE" | "FEMALE", number, string[], string[]][] = [
  ["abebe", "Abebe", "አበበ", "MALE", 1931, [], ["tsehay"]],
  ["tsehay", "Tsehay", "ፀሐይ", "FEMALE", 1936, [], ["abebe"]],
  ["girma", "Girma", "ግርማ", "MALE", 1934, [], ["almaz"]],
  ["almaz", "Almaz", "አልማዝ", "FEMALE", 1940, [], ["girma"]],
  ["tadesse", "Tadesse", "ታደሰ", "MALE", 1958, ["abebe", "tsehay"], ["hirut"]],
  ["marta", "Marta", "ማርታ", "FEMALE", 1963, ["abebe", "tsehay"], []],
  ["hirut", "Hirut", "ሂሩት", "FEMALE", 1964, ["girma", "almaz"], ["tadesse"]],
  ["selam", "Selam", "ሰላም", "FEMALE", 1990, ["tadesse", "hirut"], ["dawit"]],
  ["yonas", "Yonas", "ዮናስ", "MALE", 1994, ["tadesse", "hirut"], []],
  ["dawit", "Dawit", "ዳዊት", "MALE", 1988, [], ["selam"]],
  ["liya", "Liya", "ሊያ", "FEMALE", 2017, ["selam", "dawit"], []],
  ["noah", "Noah", "ኖህ", "MALE", 2020, ["selam", "dawit"], []],
];
const FAMILY: LivingPerson[] = SAMPLE.map(([id, fullName, amharicName, gender, year, parentIds, partnerIds]) => ({
  id,
  fullName,
  amharicName,
  gender,
  birthYear: String(year),
  isLiving: true,
  generation: 1,
  parentIds,
  partnerIds,
  childIds: SAMPLE.filter((p) => p[5].includes(id)).map((p) => p[0]),
  siblingClaimIds: [],
}));
const TOUR = ["selam", "tadesse", "almaz", "liya"];

function ScriptFlipBadge() {
  const [flip, setFlip] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;
    const timer = window.setInterval(() => setFlip((i) => (i + 1) % FLIPS.length), 6500);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <button
      type="button"
      onClick={() => setFlip((i) => (i + 1) % FLIPS.length)}
      className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/35 px-3.5 py-1.5 text-[13px] backdrop-blur-md transition-colors hover:border-[#F3C98B]/70"
    >
      <Globe2 className="h-3.5 w-3.5 text-[#F3C98B]" />
      <span className="font-semibold text-[#F3C98B]">EN ⇄ አማ</span>
      <span className="border-l border-white/20 pl-2 transition-opacity duration-300">
        {FLIPS[flip].sample}
      </span>
    </button>
  );
}

export function FramerHeroCanvas() {
  const { tr } = useLanguage();
  const [photo, setPhoto] = useState(0);
  const [person, setPerson] = useState("selam");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;
    const photos = window.setInterval(() => setPhoto((i) => (i + 1) % PHOTOS.length), 8500);
    return () => window.clearInterval(photos);
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || touched) return;
    const timer = window.setInterval(() => setPerson((id) => TOUR[(TOUR.indexOf(id) + 1) % TOUR.length]), 7500);
    return () => window.clearInterval(timer);
  }, [touched]);

  const renderWords = (text: string, className = "") =>
    text.split(" ").map((word, i) => (
      <span key={`${text}-${i}`} className={`inline-block pb-[0.12em] align-bottom ${className}`}>
        {word}&nbsp;
      </span>
    ));

  return (
    <section
      id="hero"
      className="relative flex min-h-[calc(100dvh-4rem)] items-center overflow-hidden bg-[#120D0A] text-white"
    >
      <div className="absolute -inset-6" aria-hidden="true">
        <Image
          src={`/assets/onboarding/${PHOTOS[0]}.jpg`}
          alt=""
          fill
          priority
          fetchPriority="high"
          quality={65}
          sizes="100vw"
          className="animate-kk-kenburns object-cover"
        />
        {photo !== 0 && (
          <Image
            key={photo}
            src={`/assets/onboarding/${PHOTOS[photo]}.jpg`}
            alt=""
            fill
            quality={65}
            sizes="100vw"
            className="animate-kk-fade-up object-cover"
          />
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-[#120D0A]/85 via-[#120D0A]/75 to-[#120D0A] lg:bg-gradient-to-r lg:from-[#120D0A]/90 lg:via-[#120D0A]/75 lg:to-[#120D0A]/80" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-10 sm:px-8 lg:px-10 lg:py-8">
        <div className="grid items-center gap-4 lg:grid-cols-[1fr_1.12fr] lg:gap-6">
        <div>
          <ScriptFlipBadge />

          {/* Always two lines: each phrase stays whole */}
          <h1 className="mb-4 whitespace-nowrap font-serif text-[min(9.2vw,2.6rem)] font-semibold leading-[1.1] tracking-tight sm:text-6xl lg:text-[min(4.7vw,4rem)]">
            <span className="block">{renderWords(tr("Every Generation,"))}</span>
            <span className="block">{renderWords(tr("In One Sanctuary."), "italic text-[#F3C98B]")}</span>
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-[#E9DDCD]">
            {tr("Trees, elder voices, celebrations, and family photographs preserved together.")}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-5">
            <MagneticButton>
              <Link
                href="/register"
                className="group inline-flex items-center gap-2 rounded-full bg-[#F3C98B] px-6 py-3 text-sm font-semibold text-[#22160D] transition-colors hover:bg-[#FFDDA8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3C98B]"
              >
                {tr("Start Your Family Story")}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </MagneticButton>
            <a href="#features" className="text-sm font-medium text-[#EBDFD0] underline-offset-4 hover:text-white hover:underline">
              {tr("See what is inside")}
            </a>
          </div>
        </div>

        <div className="dark relative h-[430px] sm:h-[520px] lg:h-[min(660px,78vh)]">
          <LivingTree
            showcase
            persons={FAMILY}
            focusId={person}
            onFocus={(id) => {
              setTouched(true);
              setPerson(id);
            }}
          />
          {!touched && (
            <p className="pointer-events-none absolute inset-x-0 -bottom-1 flex items-center justify-center gap-1.5 text-[13px] text-[#E9DDCD]">
              <MousePointerClick className="h-3.5 w-3.5 text-[#F3C98B]" />
              {tr("Choose anyone to see the family through their eyes")}
            </p>
          )}
        </div>
        </div>
      </div>
    </section>
  );
}
