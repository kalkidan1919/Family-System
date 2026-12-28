"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";

const CELEBRATION_MOMENTS = [
  {
    src: "/assets/onboarding/moment-wedding-blessing.jpg",
    alt: "Ethiopian elders offering forehead blessings to bride and groom in traditional white and gold tilf robes",
    tag: "Wedding Blessings",
    objectPos: "object-[center_18%]",
  },
  {
    src: "/assets/onboarding/moment-enkutatash-children.jpg",
    alt: "Smiling Ethiopian cousins in white embroidered kemis carrying Adey Abeba flowers across sunset hills",
    tag: "Enkutatash Holiday",
    objectPos: "object-[center_18%]",
  },
  {
    src: "/assets/onboarding/moment-baptism-courtyard.jpg",
    alt: "Ethiopian grandmother cradling smiling baby surrounded by relatives and roses on naming and baptism day",
    tag: "Baptism & Naming",
    objectPos: "object-[center_20%]",
  },
  {
    src: "/assets/onboarding/moment-sunday-buna.jpg",
    alt: "Traditional clay jebena pouring Ethiopian coffee over green ketema beside framed elder portraits",
    tag: "Sunday Buna Ceremony",
    objectPos: "object-center",
  },
  {
    src: "/assets/images/feature-events-qr.jpeg",
    alt: "Bride and groom cheering amidst laughing Ethiopian wedding guests in gold embroidered garments",
    tag: "Wedding Celebrations",
    objectPos: "object-[center_18%]",
  },
  {
    src: "/assets/images/feature-memory-archive.jpeg",
    alt: "Hands holding vintage Amharic family letters and framed studio photographs",
    tag: "Heirloom Letters",
    objectPos: "object-center",
  },
];

export function BubblyMomentsSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  const rowParallax = useTransform(scrollYProgress, [0, 1], [14, -14]);

  return (
    <section
      id="heritage"
      ref={sectionRef}
      className="md:snap-start bg-[#FAF7F2] dark:bg-[#0D0D11] py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center border-t border-[#EAE3D6] dark:border-[#242429] scroll-mt-16 overflow-hidden"
    >
      <motion.div
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 34, scale: 0.96 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.14 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
      >
        <div className="mb-6 text-center max-w-2xl mx-auto">
          <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-[#181716] dark:text-[#FAFAFA] text-balance">
            {tr("Moments framed for generations.")}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#6B6357] dark:text-[#9898A4] font-light">
            {tr("Weddings, Enkutatash, baptisms, coffee ceremonies, and family milestones saved together.")}
          </p>
        </div>

        {/* 6 Recorded Holiday, Event & Celebration Frames — Compact 3x2 Viewport-Fit Grid */}
        <motion.div
          style={shouldReduceMotion ? undefined : { y: rowParallax }}
          className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5 will-change-transform"
        >
          {CELEBRATION_MOMENTS.map((item, idx) => (
            <motion.figure
              key={item.tag}
              initial={
                shouldReduceMotion
                  ? { opacity: 1 }
                  : {
                      opacity: 0,
                      y: idx % 2 === 0 ? 28 : 16,
                      scale: 0.92,
                    }
              }
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: false, amount: 0.15 }}
              transition={{
                duration: 0.45,
                delay: idx * 0.045,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="group relative aspect-[16/10] max-h-[215px] w-full rounded-2xl overflow-hidden border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-[0_14px_38px_rgba(24,23,22,0.08)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.45)]"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="(max-width: 768px) 50vw, 380px"
                className={`object-cover ${item.objectPos} transition-transform duration-500 ease-out group-hover:scale-105`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <figcaption className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3 py-1 text-[11px] font-semibold text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E4BD88]" />
                <span>{tr(item.tag)}</span>
              </figcaption>
            </motion.figure>
          ))}
        </motion.div>
      </motion.div>
    </section>
  );
}
