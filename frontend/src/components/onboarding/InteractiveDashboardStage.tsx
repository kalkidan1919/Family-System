"use client";

import { useRef } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";

export function InteractiveDashboardStage() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const stageRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start end", "end start"],
  });

  // Scroll-driven Framer 3D tilt-to-flat transition
  const rotateX = useTransform(scrollYProgress, [0, 0.45, 0.9], [10, 0, -4]);
  const scale = useTransform(scrollYProgress, [0, 0.45, 1], [0.93, 1.01, 0.97]);
  const frameY = useTransform(scrollYProgress, [0, 1], [32, -24]);

  return (
    <section
      id="studio-canvas"
      ref={stageRef}
      className="md:snap-start bg-[#F6F1E9] dark:bg-[#0B0B0D] py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center scroll-mt-16 overflow-hidden"
    >
      <div className="max-w-5xl w-full mx-auto px-6 sm:px-8 lg:px-12">
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 24, scale: 0.96 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: false, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="text-center max-w-2xl mx-auto mb-6"
        >
          <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-[#181716] dark:text-[#FAFAFA] text-balance">
            {tr("One serene home for every generation.")}
          </h2>
        </motion.div>

        {/* Scroll-Reactive Real Dashboard Screenshot Frame (Dashboard ONLY — fits in 1 screen) */}
        <div style={{ perspective: 1400 }}>
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 34, scale: 0.94 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: false, amount: 0.16 }}
            style={
              shouldReduceMotion
                ? undefined
                : { rotateX, scale, y: frameY }
            }
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-3xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] overflow-hidden shadow-[0_28px_72px_rgba(24,23,22,0.12)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)] will-change-transform"
          >
            <div className="flex items-center justify-between px-5 py-2.5 border-b border-[#EFEAE0] dark:border-[#242429]">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E4DDD0] dark:bg-[#34343C]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#E4DDD0] dark:bg-[#34343C]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#C18B58]" />
              </div>
              <span className="text-[11px] font-medium text-[#736B5E] dark:text-[#9898A4]">
                {tr("KinKeep · Workspace Dashboard")}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C18B58]">
                {tr("Live Preview")}
              </span>
            </div>

            <div className="relative aspect-[16/9] max-h-[430px] w-full bg-[#FAF7F2]">
              <Image
                src="/assets/onboarding/real-dashboard-screen.png"
                alt="Actual screenshot of the KinKeep Family Workspace Dashboard showing generational counts, stories, and celebrations"
                fill
                sizes="(max-width: 1280px) 100vw, 1200px"
                className="object-cover object-top"
              />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
