"use client";

import { motion, useScroll, useSpring } from "framer-motion";

/** Top cosmic scroll progress hairline (no floating side rail over page content). */
export function ScrollHairline() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 190,
    damping: 28,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-[#C18B58] via-[#E4BD88] to-[#8C4A32] pointer-events-none"
    />
  );
}
