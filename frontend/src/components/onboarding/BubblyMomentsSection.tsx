"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";

export function BubblyMomentsSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  // Clean opposite horizontal glide driven by scroll progress
  const topTrackX = useTransform(scrollYProgress, [0, 1], ["6%", "-8%"]);
  const bottomTrackX = useTransform(scrollYProgress, [0, 1], ["-6%", "8%"]);
  const headerY = useTransform(scrollYProgress, [0, 0.5], [20, 0]);

  return (
    <section
      id="heritage"
      ref={sectionRef}
      className="bg-[#FAF7F2] dark:bg-[#0D0D11] py-20 sm:py-28 border-t border-[#EAE3D6] dark:border-[#242429] scroll-mt-16 overflow-hidden"
    >
      <motion.div
        style={shouldReduceMotion ? undefined : { y: headerY }}
        className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 mb-14 text-center will-change-transform"
      >
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-normal text-[#181716] dark:text-[#FAFAFA] text-balance">
          {tr("Moments framed for generations.")}
        </h2>
      </motion.div>

      {/* Two Unique Widescreen Editorial Photography Frames in Opposing Scroll Tracks */}
      <div className="max-w-6xl mx-auto px-6 sm:px-8 space-y-6 sm:space-y-8">
        <motion.div
          style={shouldReduceMotion ? undefined : { x: topTrackX }}
          className="flex justify-start will-change-transform"
        >
          <motion.figure
            initial={{ opacity: 0, x: -36, scale: 0.96 }}
            whileInView={{ opacity: 1, x: 0, scale: 1 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="group relative w-full sm:w-[78%] aspect-[16/9] rounded-3xl overflow-hidden border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-[0_20px_54px_rgba(24,23,22,0.08)] dark:shadow-[0_20px_54px_rgba(0,0,0,0.45)]"
          >
            <Image
              src="/assets/onboarding/moment-wedding-blessing.jpg"
              alt="Ethiopian elders offering gentle forehead blessings to bride and groom in traditional white and gold tilf robes"
              fill
              sizes="(max-width: 768px) 100vw, 880px"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <figcaption className="absolute bottom-5 left-5 inline-flex items-center gap-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-4 py-1.5 text-xs font-semibold text-white">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E4BD88]" />
              <span>{tr("Wedding Blessings")}</span>
            </figcaption>
          </motion.figure>
        </motion.div>

        <motion.div
          style={shouldReduceMotion ? undefined : { x: bottomTrackX }}
          className="flex justify-end will-change-transform"
        >
          <motion.figure
            initial={{ opacity: 0, x: 36, scale: 0.96 }}
            whileInView={{ opacity: 1, x: 0, scale: 1 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}
            className="group relative w-full sm:w-[78%] aspect-[16/9] rounded-3xl overflow-hidden border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-[0_20px_54px_rgba(24,23,22,0.08)] dark:shadow-[0_20px_54px_rgba(0,0,0,0.45)]"
          >
            <Image
              src="/assets/onboarding/moment-enkutatash-children.jpg"
              alt="Smiling Ethiopian cousins in white embroidered kemis carrying Adey Abeba flowers across sunset hills"
              fill
              sizes="(max-width: 768px) 100vw, 880px"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <figcaption className="absolute bottom-5 left-5 inline-flex items-center gap-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-4 py-1.5 text-xs font-semibold text-white">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E4BD88]" />
              <span>{tr("Enkutatash Dawn")}</span>
            </figcaption>
          </motion.figure>
        </motion.div>
      </div>
    </section>
  );
}
