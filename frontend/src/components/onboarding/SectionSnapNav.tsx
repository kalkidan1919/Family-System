"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

const SNAP_SECTIONS = [
  { id: "hero", label: "Home" },
  { id: "features", label: "Galaxy" },
  { id: "era-timeline", label: "Eras" },
  { id: "how-it-works", label: "Steps" },
  { id: "heritage", label: "Moments" },
  { id: "studio-canvas", label: "Preview" },
  { id: "pricing", label: "Plans" },
];

export function SectionSnapNav() {
  const { tr } = useLanguage();
  const [activeId, setActiveId] = useState("hero");

  // Apply soft CSS scroll-snap-type: y proximity on desktop only while / is mounted
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("md:snap-y", "md:snap-proximity");
    return () => {
      root.classList.remove("md:snap-y", "md:snap-proximity");
    };
  }, []);

  // Track currently centered section via IntersectionObserver
  useEffect(() => {
    const elements = SNAP_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      Boolean
    ) as HTMLElement[];
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { threshold: [0.25, 0.55], rootMargin: "-10% 0px -15% 0px" }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const jumpTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveId(id);
    }
  };

  // Keyboard ArrowUp / ArrowDown / PageUp / PageDown section navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }

      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "PageDown" && e.key !== "PageUp") {
        return;
      }

      const idx = SNAP_SECTIONS.findIndex((s) => s.id === activeId);
      if (idx === -1) return;

      if ((e.key === "ArrowDown" || e.key === "PageDown") && idx < SNAP_SECTIONS.length - 1) {
        e.preventDefault();
        jumpTo(SNAP_SECTIONS[idx + 1].id);
      } else if ((e.key === "ArrowUp" || e.key === "PageUp") && idx > 0) {
        e.preventDefault();
        jumpTo(SNAP_SECTIONS[idx - 1].id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId]);

  const activeIdx = Math.max(
    0,
    SNAP_SECTIONS.findIndex((s) => s.id === activeId)
  );

  return (
    <nav
      aria-label={tr("Section navigation")}
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 hidden md:flex items-center gap-1 rounded-full border border-[#E4DDD0] dark:border-[#2D2D34] bg-white/85 dark:bg-[#141417]/85 backdrop-blur-md px-2 py-1 shadow-[0_10px_30px_rgba(24,23,22,0.12)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
    >
      <button
        type="button"
        onClick={() => activeIdx > 0 && jumpTo(SNAP_SECTIONS[activeIdx - 1].id)}
        disabled={activeIdx === 0}
        aria-label={tr("Previous section")}
        className="cursor-pointer p-1.5 rounded-full text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#C18B58] disabled:opacity-30 transition-colors"
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>

      {SNAP_SECTIONS.map((s) => {
        const active = s.id === activeId;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => jumpTo(s.id)}
            aria-current={active ? "true" : undefined}
            className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
              active
                ? "bg-[#C18B58] text-white font-semibold shadow-xs"
                : "text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white"
            }`}
          >
            {tr(s.label)}
          </button>
        );
      })}

      <button
        type="button"
        onClick={() =>
          activeIdx < SNAP_SECTIONS.length - 1 && jumpTo(SNAP_SECTIONS[activeIdx + 1].id)
        }
        disabled={activeIdx === SNAP_SECTIONS.length - 1}
        aria-label={tr("Next section")}
        className="cursor-pointer p-1.5 rounded-full text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#C18B58] disabled:opacity-30 transition-colors"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
    </nav>
  );
}
