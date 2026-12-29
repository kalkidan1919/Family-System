"use client";

import { useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { GitFork, Heart, MapPin, Sparkles, Users } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

type NodeId =
  | "gfather1"
  | "gmother1"
  | "gtuncle"
  | "grandpa"
  | "grandma"
  | "gtaunt"
  | "uncle"
  | "father"
  | "mother"
  | "aunt"
  | "brother"
  | "self"
  | "spouse"
  | "child";

type ViewFilter = "all" | "ancestors" | "extended" | "descendants";

interface FamilyGraphNode {
  id: NodeId;
  name: string;
  roleAm: string;
  roleEn: string;
  gen: 1 | 2 | 3 | 4;
  era: string;
  city: string;
  x: number;
  y: number;
  group: Array<ViewFilter>;
  connections: NodeId[];
}

interface GraphEdge {
  from: NodeId;
  to: NodeId;
  kind: "lineage" | "spouse" | "extended";
}

const FAMILY_NODES: FamilyGraphNode[] = [
  // Gen I — Great-Grandparents
  {
    id: "gfather1",
    name: "Tadesse",
    roleAm: "ቅድመ አያት",
    roleEn: "Great-Grandfather",
    gen: 1,
    era: "1924 E.C.",
    city: "Gondar",
    x: 37,
    y: 11,
    group: ["all", "ancestors"],
    connections: ["gmother1", "grandpa", "gtuncle"],
  },
  {
    id: "gmother1",
    name: "Emebet",
    roleAm: "ቅድመ አያት",
    roleEn: "Great-Grandmother",
    gen: 1,
    era: "1929 E.C.",
    city: "Gondar",
    x: 63,
    y: 11,
    group: ["all", "ancestors"],
    connections: ["gfather1", "grandpa", "gtaunt"],
  },
  // Gen II — Grandparents & Great-Uncles/Aunts
  {
    id: "gtuncle",
    name: "Tesfaye",
    roleAm: "ታላቅ አጎት",
    roleEn: "Great-Uncle",
    gen: 2,
    era: "1948 E.C.",
    city: "Bahir Dar",
    x: 14,
    y: 34,
    group: ["all", "extended"],
    connections: ["gfather1", "grandpa"],
  },
  {
    id: "grandpa",
    name: "Bekele",
    roleAm: "አያት",
    roleEn: "Grandfather",
    gen: 2,
    era: "1951 E.C.",
    city: "Addis Ababa",
    x: 38,
    y: 34,
    group: ["all", "ancestors"],
    connections: ["gfather1", "gmother1", "gtuncle", "grandma", "father", "uncle"],
  },
  {
    id: "grandma",
    name: "Aster",
    roleAm: "አያት",
    roleEn: "Grandmother",
    gen: 2,
    era: "1956 E.C.",
    city: "Addis Ababa",
    x: 62,
    y: 34,
    group: ["all", "ancestors"],
    connections: ["gmother1", "grandpa", "gtaunt", "mother", "aunt"],
  },
  {
    id: "gtaunt",
    name: "Alem",
    roleAm: "ታላቅ አክስት",
    roleEn: "Great-Aunt",
    gen: 2,
    era: "1959 E.C.",
    city: "Dire Dawa",
    x: 86,
    y: 34,
    group: ["all", "extended"],
    connections: ["gmother1", "grandma"],
  },
  // Gen III — Parents, Uncles & Aunts
  {
    id: "uncle",
    name: "Solomon",
    roleAm: "አጎት",
    roleEn: "Uncle",
    gen: 3,
    era: "1978 E.C.",
    city: "Washington D.C.",
    x: 13,
    y: 60,
    group: ["all", "extended"],
    connections: ["grandpa", "father", "self", "brother"],
  },
  {
    id: "father",
    name: "Yonas",
    roleAm: "አባት",
    roleEn: "Father",
    gen: 3,
    era: "1981 E.C.",
    city: "Addis Ababa",
    x: 37,
    y: 60,
    group: ["all", "ancestors", "descendants"],
    connections: ["grandpa", "uncle", "mother", "self", "brother"],
  },
  {
    id: "mother",
    name: "Selam",
    roleAm: "እናት",
    roleEn: "Mother",
    gen: 3,
    era: "1984 E.C.",
    city: "Addis Ababa",
    x: 63,
    y: 60,
    group: ["all", "ancestors", "descendants"],
    connections: ["grandma", "father", "aunt", "self", "brother"],
  },
  {
    id: "aunt",
    name: "Tigist",
    roleAm: "አክስት",
    roleEn: "Aunt",
    gen: 3,
    era: "1987 E.C.",
    city: "Toronto",
    x: 87,
    y: 60,
    group: ["all", "extended"],
    connections: ["grandma", "mother", "self", "spouse"],
  },
  // Gen IV — Focal Couple, Siblings & Next Generation
  {
    id: "brother",
    name: "Bereket",
    roleAm: "ወንድም",
    roleEn: "Brother",
    gen: 4,
    era: "2004 E.C.",
    city: "Addis Ababa",
    x: 20,
    y: 86,
    group: ["all", "extended", "descendants"],
    connections: ["father", "mother", "uncle", "self"],
  },
  {
    id: "self",
    name: "Hanna",
    roleAm: "እኔ",
    roleEn: "Self",
    gen: 4,
    era: "2006 E.C.",
    city: "Addis Ababa",
    x: 44,
    y: 86,
    group: ["all", "ancestors", "extended", "descendants"],
    connections: ["father", "mother", "uncle", "aunt", "brother", "spouse", "child"],
  },
  {
    id: "spouse",
    name: "Abebe",
    roleAm: "ባለቤት",
    roleEn: "Spouse",
    gen: 4,
    era: "2005 E.C.",
    city: "Nairobi",
    x: 66,
    y: 86,
    group: ["all", "descendants"],
    connections: ["self", "aunt", "child"],
  },
  {
    id: "child",
    name: "Kidus",
    roleAm: "ልጅ",
    roleEn: "Child",
    gen: 4,
    era: "2016 E.C.",
    city: "Addis Ababa",
    x: 86,
    y: 86,
    group: ["all", "descendants"],
    connections: ["self", "spouse"],
  },
];

const GRAPH_EDGES: GraphEdge[] = [
  { from: "gfather1", to: "gmother1", kind: "spouse" },
  { from: "gfather1", to: "gtuncle", kind: "extended" },
  { from: "gfather1", to: "grandpa", kind: "lineage" },
  { from: "gmother1", to: "grandma", kind: "lineage" },
  { from: "gmother1", to: "gtaunt", kind: "extended" },
  { from: "gtuncle", to: "grandpa", kind: "extended" },
  { from: "grandpa", to: "grandma", kind: "spouse" },
  { from: "grandma", to: "gtaunt", kind: "extended" },
  { from: "grandpa", to: "uncle", kind: "extended" },
  { from: "grandpa", to: "father", kind: "lineage" },
  { from: "grandma", to: "mother", kind: "lineage" },
  { from: "grandma", to: "aunt", kind: "extended" },
  { from: "uncle", to: "father", kind: "extended" },
  { from: "father", to: "mother", kind: "spouse" },
  { from: "mother", to: "aunt", kind: "extended" },
  { from: "father", to: "brother", kind: "lineage" },
  { from: "father", to: "self", kind: "lineage" },
  { from: "mother", to: "self", kind: "lineage" },
  { from: "mother", to: "brother", kind: "extended" },
  { from: "uncle", to: "self", kind: "extended" },
  { from: "aunt", to: "self", kind: "extended" },
  { from: "brother", to: "self", kind: "extended" },
  { from: "self", to: "spouse", kind: "spouse" },
  { from: "self", to: "child", kind: "lineage" },
  { from: "spouse", to: "child", kind: "lineage" },
];

const GENERATION_STAGES = [
  { gen: 1 as const, label: "Gen I · 1920s E.C.", title: "Ancestral Roots" },
  { gen: 2 as const, label: "Gen II · 1950s E.C.", title: "Grandparents & Elders" },
  { gen: 3 as const, label: "Gen III · 1980s E.C.", title: "Parents, Uncles & Aunts" },
  { gen: 4 as const, label: "Gen IV · Today", title: "Couple & Next Generation" },
];

const VIEW_MODES: Array<{ id: ViewFilter; label: string }> = [
  { id: "all", label: "Full Constellation" },
  { id: "ancestors", label: "Ancestors Only" },
  { id: "extended", label: "Uncles & Aunts" },
  { id: "descendants", label: "Next Generation" },
];

// Relationship descriptions relative to the clicked focus person
const RELATION_FROM_FOCUS: Partial<Record<NodeId, Partial<Record<NodeId, string>>>> = {
  uncle: {
    father: "ወንድም · Brother",
    grandpa: "አባት · Father",
    self: "የወንድም ልጅ · Niece",
    brother: "የወንድም ልጅ · Nephew",
  },
  aunt: {
    mother: "እህት · Sister",
    grandma: "እናት · Mother",
    self: "የእህት ልጅ · Niece",
    spouse: "ዘመድ · Relative",
  },
  father: {
    mother: "ባለቤት · Spouse",
    uncle: "ወንድም · Brother",
    grandpa: "አባት · Father",
    self: "ልጅ · Daughter",
    brother: "ልጅ · Son",
  },
  mother: {
    father: "ባለቤት · Spouse",
    aunt: "እህት · Sister",
    grandma: "እናት · Mother",
    self: "ልጅ · Daughter",
    brother: "ልጅ · Son",
  },
  child: {
    self: "እናት · Mother",
    spouse: "አባት · Father",
  },
};

export function KinshipShowcaseSection() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [selectedId, setSelectedId] = useState<NodeId>("self");
  const [viewMode, setViewMode] = useState<ViewFilter>("all");
  const [scrollGen, setScrollGen] = useState<number>(4);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start center", "end end"],
  });

  const stageScale = useTransform(scrollYProgress, [0, 0.25, 0.85, 1], [0.96, 1, 1.01, 0.99]);
  const glowOpacity = useTransform(scrollYProgress, [0, 0.5, 1], [0.25, 0.65, 0.45]);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    if (latest < 0.22) setScrollGen(1);
    else if (latest < 0.48) setScrollGen(2);
    else if (latest < 0.74) setScrollGen(3);
    else setScrollGen(4);
  });

  const selectedNode = useMemo(
    () => FAMILY_NODES.find((n) => n.id === selectedId) || FAMILY_NODES[11],
    [selectedId]
  );

  const getCoords = (id: NodeId) => {
    const found = FAMILY_NODES.find((n) => n.id === id);
    return found ? { x: found.x, y: found.y } : { x: 50, y: 50 };
  };

  // Bezier spline curve between any two nodes
  const buildCurvePath = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
    const midY = (p1.y + p2.y) / 2;
    if (Math.abs(p1.y - p2.y) < 3) {
      return `M ${p1.x} ${p1.y} Q ${(p1.x + p2.x) / 2} ${p1.y - 4.5} ${p2.x} ${p2.y}`;
    }
    return `M ${p1.x} ${p1.y} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${p2.y}`;
  };

  return (
    <section
      id="kinship-graph"
      ref={sectionRef}
      className="relative min-h-[168vh] bg-[#FAF6EE] dark:bg-[#0D0B0F] text-[#181716] dark:text-[#FAFAFA] py-12 sm:py-16 border-t border-[#EAE3D6] dark:border-[#242429] scroll-mt-16"
    >
      {/* Subtle Ambient Concentric Depth Glow */}
      <motion.div
        aria-hidden="true"
        style={shouldReduceMotion ? undefined : { opacity: glowOpacity }}
        className="pointer-events-none absolute top-40 left-1/2 -translate-x-1/2 h-[34rem] w-[54rem] rounded-full bg-[#C18B58]/15 dark:bg-[#C18B58]/10 blur-[120px]"
      />

      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
        {/* Sticky 2-Scroll Interactive Stage */}
        <motion.div
          style={shouldReduceMotion ? undefined : { scale: stageScale }}
          className="lg:sticky lg:top-20 will-change-transform space-y-4 sm:space-y-5"
        >
          {/* Header Row + View Mode Switcher */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <motion.div
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 0.2 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-2xl"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C18B58]/15 border border-[#C18B58]/35 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#9A6838] dark:text-[#E4BD88] mb-2.5">
                <GitFork className="w-3.5 h-3.5" />
                <span>{tr("Interactive 4-Generation Kinship Constellation")}</span>
              </span>
              <h2 className="font-serif text-2xl sm:text-[2rem] lg:text-[2.35rem] font-normal leading-tight text-balance">
                {tr("Every parent, uncle, aunt, and child woven together.")}
              </h2>
            </motion.div>

            {/* Perspective / Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {VIEW_MODES.map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium border transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                      active
                        ? "bg-[#C18B58] text-white border-[#C18B58] shadow-sm"
                        : "bg-white dark:bg-[#16141A] text-[#5F574D] dark:text-[#A4A4B0] border-[#E4DDD0] dark:border-[#282430] hover:border-[#C18B58]/60"
                    }`}
                  >
                    {tr(mode.label)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Generation Depth Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {GENERATION_STAGES.map((stage) => {
              const lit = scrollGen >= stage.gen;
              const isCurrentGen = selectedNode.gen === stage.gen;
              return (
                <button
                  key={stage.gen}
                  type="button"
                  onClick={() => {
                    const match = FAMILY_NODES.find((n) => n.gen === stage.gen);
                    if (match) setSelectedId(match.id);
                    setViewMode("all");
                  }}
                  className={`cursor-pointer rounded-xl px-3 py-2 text-left border transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                    isCurrentGen
                      ? "bg-[#181716] dark:bg-[#C18B58] text-white border-[#C18B58] shadow-sm"
                      : lit
                      ? "bg-white/90 dark:bg-[#17141C] border-[#C18B58]/40 text-[#181716] dark:text-[#FAFAFA]"
                      : "bg-white/45 dark:bg-[#121016]/60 border-[#E4DDD0] dark:border-[#24202B] text-[#7A7165] dark:text-[#787482]"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#C18B58] dark:text-[#E4BD88]">
                    {tr(stage.label)}
                  </p>
                  <p className="text-xs font-medium truncate mt-0.5">
                    {tr(stage.title)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* BIG Deep Multi-Generation Graph Canvas */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 28, scale: 0.97 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: false, amount: 0.12 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="relative rounded-3xl border border-[#DFD5C5] dark:border-[#2C2734] bg-white/90 dark:bg-[#141118]/95 shadow-[0_28px_80px_rgba(24,23,22,0.09)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.55)] overflow-hidden p-3 sm:p-5"
          >
            {/* Subtle Concentric Constellation Watermark */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-25 bg-[radial-gradient(circle_at_center,rgba(193,139,88,0.14)_0%,transparent_65%)]"
            />

            {/* Interactive SVG Curved Splines + 14 Clickable Relative Nodes */}
            <div className="relative w-full h-[430px] sm:h-[490px] lg:h-[520px] select-none">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <linearGradient id="kk-gold-edge" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#E4BD88" />
                    <stop offset="100%" stopColor="#C18B58" />
                  </linearGradient>
                </defs>

                {GRAPH_EDGES.map((edge) => {
                  const p1 = getCoords(edge.from);
                  const p2 = getCoords(edge.to);
                  const n1 = FAMILY_NODES.find((n) => n.id === edge.from)!;
                  const n2 = FAMILY_NODES.find((n) => n.id === edge.to)!;

                  const edgeInView =
                    viewMode === "all" ||
                    (n1.group.includes(viewMode) && n2.group.includes(viewMode));
                  const connectedToSelected =
                    edge.from === selectedId || edge.to === selectedId;
                  const revealedByScroll =
                    scrollGen >= Math.max(n1.gen, n2.gen) || connectedToSelected;

                  return (
                    <motion.path
                      key={`${edge.from}-${edge.to}`}
                      d={buildCurvePath(p1, p2)}
                      fill="none"
                      stroke={
                        connectedToSelected
                          ? "url(#kk-gold-edge)"
                          : edgeInView && revealedByScroll
                          ? "rgba(193,139,88,0.42)"
                          : "rgba(193,139,88,0.12)"
                      }
                      strokeWidth={connectedToSelected ? 0.62 : 0.28}
                      strokeDasharray={
                        edge.kind === "spouse"
                          ? "1.4 1.1"
                          : edge.kind === "extended"
                          ? "2.1 1.6"
                          : undefined
                      }
                      initial={false}
                      animate={{
                        opacity: edgeInView ? (connectedToSelected ? 1 : revealedByScroll ? 0.72 : 0.28) : 0.12,
                      }}
                      transition={{ duration: 0.35 }}
                    />
                  );
                })}
              </svg>

              {/* Clickable Multi-Gen Relative Circles */}
              {FAMILY_NODES.map((node) => {
                const isSelected = node.id === selectedId;
                const isDirectlyLinked = selectedNode.connections.includes(node.id);
                const matchesView = node.group.includes(viewMode);
                const revealedByScroll = scrollGen >= node.gen || isSelected || isDirectlyLinked;
                const dynamicLabel = RELATION_FROM_FOCUS[selectedId]?.[node.id];

                return (
                  <motion.button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    aria-pressed={isSelected}
                    aria-label={`${node.name} — ${node.roleAm} ${node.roleEn}`}
                    style={{ left: `${node.x}%`, top: `${node.y}%` }}
                    animate={
                      shouldReduceMotion
                        ? { opacity: matchesView ? 1 : 0.25 }
                        : {
                            scale: isSelected
                              ? 1.12
                              : isDirectlyLinked
                              ? 1.03
                              : matchesView && revealedByScroll
                              ? 0.98
                              : 0.86,
                            opacity: matchesView ? (revealedByScroll ? 1 : 0.5) : 0.2,
                          }
                    }
                    transition={{ type: "spring", stiffness: 320, damping: 24 }}
                    className="-translate-x-1/2 -translate-y-1/2 absolute z-10 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] rounded-2xl group"
                  >
                    <div
                      className={`relative rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 border transition-all duration-300 shadow-sm min-w-[78px] sm:min-w-[106px] text-center ${
                        isSelected
                          ? "bg-gradient-to-br from-[#D49E6A] to-[#9F6A3A] text-white border-[#F6E4CC] shadow-[0_0_28px_rgba(193,139,88,0.6)]"
                          : isDirectlyLinked
                          ? "bg-[#FAF2E6] dark:bg-[#272018] text-[#181716] dark:text-[#FAFAFA] border-[#C18B58] shadow-md"
                          : "bg-white/95 dark:bg-[#1B1822] text-[#3B3630] dark:text-[#D4D0DC] border-[#E4DDD0] dark:border-[#2F2A38] hover:border-[#C18B58]/70"
                      }`}
                    >
                      {isSelected && !shouldReduceMotion && (
                        <span className="pointer-events-none absolute -inset-1 rounded-2xl border border-[#E4BD88]/70 animate-pulse" />
                      )}
                      <span
                        className={`block text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide leading-tight ${
                          isSelected
                            ? "text-[#FFF6E8]"
                            : isDirectlyLinked
                            ? "text-[#C18B58] dark:text-[#E4BD88]"
                            : "text-[#9A6838] dark:text-[#C18B58]"
                        }`}
                      >
                        {dynamicLabel ? dynamicLabel : `${node.roleAm} · ${node.roleEn}`}
                      </span>
                      <span className="block font-serif text-xs sm:text-sm font-bold leading-tight mt-0.5">
                        {node.name}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Bottom Interactive Focus Relationship Card */}
            <div className="mt-3 rounded-2xl border border-[#EAE3D6] dark:border-[#292432] bg-[#FAF7F2] dark:bg-[#191620] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedNode.id}
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#C18B58] text-white flex items-center justify-center font-serif font-bold text-sm shrink-0">
                    {selectedNode.name.slice(0, 1)}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-sm sm:text-base font-bold text-[#181716] dark:text-white">
                        {selectedNode.name}
                      </span>
                      <span className="rounded-full bg-[#C18B58]/15 border border-[#C18B58]/35 px-2.5 py-0.5 text-[11px] font-semibold text-[#9A6838] dark:text-[#E4BD88]">
                        {selectedNode.roleAm} · {selectedNode.roleEn}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B6357] dark:text-[#A4A4B0] mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-[#C18B58]" />
                        <span>{selectedNode.era}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#C18B58]" />
                        <span>{selectedNode.city}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-[#C18B58]" />
                        <span>
                          {selectedNode.connections.length} {tr("direct links illuminated")}
                        </span>
                      </span>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="flex items-center gap-2 text-[11px] text-[#6B6357] dark:text-[#A4A4B0] shrink-0">
                <Heart className="w-3.5 h-3.5 text-[#C18B58]" />
                <span>{tr("Click any relative to shift focus")}</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
