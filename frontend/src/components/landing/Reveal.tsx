"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";

/** Brings a block in once as it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export const SECTION = "mx-auto w-full max-w-7xl px-6 sm:px-8 lg:px-10";
export const HEADING = "text-balance font-serif text-[2.1rem] font-semibold leading-[1.12] tracking-tight sm:text-5xl";
export const LEAD = "mt-4 max-w-2xl [text-wrap:pretty] text-[17px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95]";
