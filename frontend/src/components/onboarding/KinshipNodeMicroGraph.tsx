"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { GitFork } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface KinshipNode {
  id: "father" | "mother" | "uncle" | "aunt" | "child";
  amharic: string;
  english: string;
  tag: string;
  x: number;
  y: number;
  connectedTo: Array<"father" | "mother" | "uncle" | "aunt" | "child">;
}

const KINSHIP_NODES: KinshipNode[] = [
  {
    id: "uncle",
    amharic: "አጎት",
    english: "Uncle",
    tag: "Paternal brother · 2nd Gen branch",
    x: 14,
    y: 26,
    connectedTo: ["father", "child"],
  },
  {
    id: "father",
    amharic: "አባት",
    english: "Father",
    tag: "Parent root · Spouse of Mother",
    x: 38,
    y: 24,
    connectedTo: ["uncle", "mother", "child"],
  },
  {
    id: "mother",
    amharic: "እናት",
    english: "Mother",
    tag: "Parent root · Spouse of Father",
    x: 62,
    y: 24,
    connectedTo: ["father", "aunt", "child"],
  },
  {
    id: "aunt",
    amharic: "አክስት",
    english: "Aunt",
    tag: "Maternal sister · 2nd Gen branch",
    x: 86,
    y: 26,
    connectedTo: ["mother", "child"],
  },
  {
    id: "child",
    amharic: "ልጅ",
    english: "Child",
    tag: "Centered lineage · Bidirectional links",
    x: 50,
    y: 77,
    connectedTo: ["father", "mother", "uncle", "aunt"],
  },
];

const KINSHIP_EDGES: Array<{
  from: KinshipNode["id"];
  to: KinshipNode["id"];
  dashed?: boolean;
}> = [
  { from: "uncle", to: "father" },
  { from: "father", to: "mother", dashed: true },
  { from: "mother", to: "aunt" },
  { from: "father", to: "child" },
  { from: "mother", to: "child" },
  { from: "uncle", to: "child", dashed: true },
  { from: "aunt", to: "child", dashed: true },
];

interface KinshipNodeMicroGraphProps {
  compact?: boolean;
  darkSurface?: boolean;
}

export function KinshipNodeMicroGraph({
  compact = false,
  darkSurface = false,
}: KinshipNodeMicroGraphProps) {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<KinshipNode["id"]>("child");

  const activeNode =
    KINSHIP_NODES.find((node) => node.id === selectedId) || KINSHIP_NODES[4];

  const getNodeCoords = (id: KinshipNode["id"]) => {
    const found = KINSHIP_NODES.find((n) => n.id === id);
    return found ? { x: found.x, y: found.y } : { x: 50, y: 50 };
  };

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        darkSurface
          ? "bg-black/75 backdrop-blur-md border-white/15 text-white"
          : "bg-[#FAF7F2] dark:bg-[#16161B] border-[#E4DDD0] dark:border-[#242429] text-[#181716] dark:text-[#FAFAFA]"
      } ${compact ? "p-3" : "p-4 sm:p-5"}`}
    >
      {/* Compact Header Pill */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C18B58]">
          <GitFork className="w-3.5 h-3.5" />
          <span>{tr("Tap Any Kinship Node")}</span>
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
            darkSurface
              ? "bg-[#C18B58]/25 text-[#E4BD88]"
              : "bg-[#F3E7D7] dark:bg-[#2A2218] text-[#9A6838] dark:text-[#E4BD88]"
          }`}
        >
          {tr("5-Node Constellation")}
        </span>
      </div>

      {/* 5-Node Interactive Constellation Canvas */}
      <div
        className={`relative w-full ${
          compact ? "h-[126px]" : "h-[158px]"
        } select-none`}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {KINSHIP_EDGES.map((edge) => {
            const p1 = getNodeCoords(edge.from);
            const p2 = getNodeCoords(edge.to);
            const isHighlighted =
              edge.from === selectedId || edge.to === selectedId;

            return (
              <line
                key={`${edge.from}-${edge.to}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={
                  isHighlighted
                    ? "#C18B58"
                    : darkSurface
                    ? "rgba(255,255,255,0.22)"
                    : "rgba(193,139,88,0.3)"
                }
                strokeWidth={isHighlighted ? 1.8 : 0.9}
                strokeDasharray={edge.dashed ? "2.4 2.2" : undefined}
                className="transition-all duration-300"
              />
            );
          })}
        </svg>

        {KINSHIP_NODES.map((node) => {
          const isSelected = node.id === selectedId;
          const isLinked = activeNode.connectedTo.includes(node.id);

          return (
            <motion.button
              key={node.id}
              type="button"
              onClick={() => setSelectedId(node.id)}
              aria-pressed={isSelected}
              aria-label={`${node.amharic} · ${node.english}`}
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              animate={
                shouldReduceMotion
                  ? undefined
                  : {
                      scale: isSelected ? 1.1 : isLinked ? 1.02 : 0.94,
                    }
              }
              transition={{ type: "spring", stiffness: 360, damping: 24 }}
              className="-translate-x-1/2 -translate-y-1/2 absolute cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] rounded-full group"
            >
              <div
                className={`rounded-full px-2.5 py-1.5 sm:px-3 border text-center transition-all duration-300 shadow-sm ${
                  isSelected
                    ? "bg-gradient-to-br from-[#D49E6A] to-[#A66E3E] text-white border-[#F6E4CC] shadow-[0_0_20px_rgba(193,139,88,0.55)]"
                    : isLinked
                    ? darkSurface
                      ? "bg-[#241C14] text-[#F6E4CC] border-[#C18B58]/80"
                      : "bg-[#FAF2E6] dark:bg-[#231D16] text-[#8E5B2D] dark:text-[#E4BD88] border-[#C18B58]"
                    : darkSurface
                    ? "bg-white/10 text-white/75 border-white/20 hover:border-white/45"
                    : "bg-white dark:bg-[#1E1E24] text-[#6B6357] dark:text-[#A1A1AA] border-[#E4DDD0] dark:border-[#2D2D34]"
                }`}
              >
                <span className="block text-[10px] sm:text-[11px] font-semibold leading-tight whitespace-nowrap">
                  {node.amharic} · {node.english}
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Bilingual Relationship Output Pill */}
      <div
        className={`mt-2 rounded-xl px-3 py-2 border flex items-center justify-between gap-2 ${
          darkSurface
            ? "bg-white/5 border-white/10"
            : "bg-white dark:bg-[#111115] border-[#EAE3D6] dark:border-[#242429]"
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeNode.id}
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="flex items-center justify-between gap-2 w-full"
          >
            <span className="text-xs font-semibold text-[#C18B58] shrink-0">
              {activeNode.amharic} · {activeNode.english}
            </span>
            <span
              className={`text-[11px] truncate ${
                darkSurface
                  ? "text-[#EADBC8]"
                  : "text-[#5F574D] dark:text-[#A4A4B0]"
              }`}
            >
              {tr(activeNode.tag)}
            </span>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
