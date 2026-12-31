"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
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

export function FramerHeroCanvas() {
  const { tr } = useLanguage();
  const calm = useReducedMotion();
  const heroRef = useRef<HTMLElement | null>(null);
  const [photo, setPhoto] = useState(0);
  const [flip, setFlip] = useState(0);
  const [person, setPerson] = useState("selam");
  const [touched, setTouched] = useState(false);

  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const copyY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const fade = useTransform(scrollYProgress, [0, 0.85], [1, 0.1]);

  // The photograph and the tree drift gently against each other as the pointer moves
  const pointerX = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 });
  const pointerY = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 });
  const photoX = useTransform(pointerX, (v) => v * -18);
  const photoY = useTransform(pointerY, (v) => v * -12);
  const treeX = useTransform(pointerX, (v) => v * 14);
  const treeY = useTransform(pointerY, (v) => v * 10);

  useEffect(() => {
    if (calm) return;
    const photos = window.setInterval(() => setPhoto((i) => (i + 1) % PHOTOS.length), 5200);
    const flips = window.setInterval(() => setFlip((i) => (i + 1) % FLIPS.length), 2800);
    return () => {
      window.clearInterval(photos);
      window.clearInterval(flips);
    };
  }, [calm]);

  // Until a visitor takes over, the tree shows itself from different relatives' points of view
  useEffect(() => {
    if (calm || touched) return;
    const timer = window.setInterval(() => setPerson((id) => TOUR[(TOUR.indexOf(id) + 1) % TOUR.length]), 4600);
    return () => window.clearInterval(timer);
  }, [calm, touched]);

  const words = (text: string, from: number, className = "") =>
    text.split(" ").map((word, i) => (
      <span key={`${text}-${i}`} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
        <motion.span
          className={`inline-block ${className}`}
          initial={{ y: "110%", rotate: 5 }}
          animate={{ y: "0%", rotate: 0 }}
          transition={{ duration: 0.8, delay: from + i * 0.09, ease: [0.16, 1, 0.3, 1] }}
        >
          {word}&nbsp;
        </motion.span>
      </span>
    ));
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
  });

  return (
    <section
      id="hero"
      ref={heroRef}
      onPointerMove={(e) => {
        if (calm || e.pointerType !== "mouse") return;
        const area = e.currentTarget.getBoundingClientRect();
        pointerX.set(((e.clientX - area.left) / area.width) * 2 - 1);
        pointerY.set(((e.clientY - area.top) / area.height) * 2 - 1);
      }}
      className="relative flex min-h-[calc(100dvh-4rem)] items-center overflow-hidden bg-[#120D0A] text-white"
    >
      <motion.div className="absolute -inset-6" style={{ x: photoX, y: photoY }} aria-hidden="true">
        <AnimatePresence>
          <motion.div
            key={photo}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.8 }}
            className="absolute inset-0"
          >
            <Image src={`/assets/onboarding/${PHOTOS[photo]}.jpg`} alt="" fill priority={photo === 0} sizes="100vw" className="animate-kk-kenburns object-cover" />
          </motion.div>
        </AnimatePresence>
      </motion.div>
      <div className="absolute inset-0 bg-gradient-to-b from-[#120D0A]/85 via-[#120D0A]/75 to-[#120D0A] lg:bg-gradient-to-r lg:from-[#120D0A]/90 lg:via-[#120D0A]/75 lg:to-[#120D0A]/80" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-10 sm:px-8 lg:px-10 lg:py-8">
        {/* One wide line on larger screens, two on a phone */}
        <motion.h1
          style={calm ? undefined : { opacity: fade }}
          className="font-serif text-[min(9.2vw,2.6rem)] font-semibold leading-[1.1] tracking-tight sm:text-5xl md:text-[min(4.9vw,4.25rem)]"
        >
          <span className="block md:inline">{words(tr("Every Generation,"), 0.1)}</span>
          <span className="block md:inline">{words(tr("In One Sanctuary."), 0.35, "italic text-[#F3C98B]")}</span>
        </motion.h1>
        <div className="mt-5 grid items-center gap-4 lg:mt-2 lg:grid-cols-[0.8fr_1.35fr] lg:gap-6">
        <motion.div style={calm ? undefined : { y: copyY, opacity: fade }}>
          <motion.button
            type="button"
            {...rise(0)}
            onClick={() => setFlip((i) => (i + 1) % FLIPS.length)}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/35 px-3.5 py-1.5 text-[13px] backdrop-blur-md transition-colors hover:border-[#F3C98B]/70"
          >
            <Globe2 className="h-3.5 w-3.5 text-[#F3C98B]" />
            <span className="font-semibold text-[#F3C98B]">EN ⇄ አማ</span>
            <AnimatePresence mode="wait">
              <motion.span
                key={flip}
                initial={{ opacity: 0, rotateX: -80 }}
                animate={{ opacity: 1, rotateX: 0 }}
                exit={{ opacity: 0, rotateX: 80 }}
                transition={{ duration: 0.28 }}
                className="border-l border-white/20 pl-2"
              >
                {FLIPS[flip].sample}
              </motion.span>
            </AnimatePresence>
          </motion.button>

          <motion.p {...rise(0.7)} className="max-w-md text-lg leading-relaxed text-[#E9DDCD]">
            {tr("Trees, elder voices, celebrations, and family photographs preserved together.")}
          </motion.p>
          <motion.div {...rise(0.85)} className="mt-7 flex flex-wrap items-center gap-5">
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
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.1, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          style={calm ? undefined : { x: treeX, y: treeY }}
          className="dark relative h-[430px] sm:h-[520px] lg:h-[min(640px,68vh)]"
        >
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
        </motion.div>
        </div>
      </div>
    </section>
  );
}
