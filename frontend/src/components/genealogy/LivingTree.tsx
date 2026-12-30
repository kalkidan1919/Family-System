"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import { ArrowLeft, Maximize2, Minimize2, Minus, Pause, Play, Plus, Scan, User, UserPlus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { resolveMediaUrl } from "@/services/api";
import type { RelativeOptionKey } from "@/components/genealogy/AddRelativeModal";
import type { TreePerson } from "@/lib/familyTreeLayout";
import { layoutLivingTree, type Branch } from "@/lib/livingTreeLayout";

export interface LivingPerson extends TreePerson {
  fullName: string;
  amharicName: string;
  deathYear?: string;
  isLiving: boolean;
  avatarUrl?: string;
}

interface Props {
  persons: LivingPerson[];
  focusId: string;
  onFocus: (id: string) => void;
  myId?: string | null;
  highlightIds?: Set<string> | null;
  onOpen?: (id: string) => void;
  onAdd?: (id: string, option: RelativeOptionKey) => void;
  /** A borderless version without tools, used on the landing page. */
  showcase?: boolean;
}

const COLOR: Record<Branch, string> = {
  SELF: "#C18B58",
  FATHER: "#C18B58",
  MOTHER: "#2E8B7B",
  PARTNER: "#B8566B",
  CHILD: "#C9683F",
  SIBLING: "#6E7FB0",
};
const GLIDE = { type: "spring", stiffness: 90, damping: 18, mass: 0.9 } as const;
const RANGES = [
  { label: "Close family", depth: 2 },
  { label: "Wider family", depth: 3 },
  { label: "Everyone", depth: 40 },
];
const yearOf = (value?: string) => {
  const year = parseInt(value || "", 10);
  return Number.isFinite(year) ? year : null;
};

export function LivingTree({ persons, focusId, onFocus, myId, highlightIds, onOpen, onAdd, showcase = false }: Props) {
  const { tr, language } = useLanguage();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [range, setRange] = useState(0);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const byId = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);
  const nodes = useMemo(
    () => layoutLivingTree(byId, focusId, showcase ? 2 : RANGES[range].depth),
    [byId, focusId, range, showcase]
  );
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const [firstYear, lastYear] = useMemo(() => {
    const years = nodes.map((n) => yearOf(byId.get(n.id)?.birthYear)).filter((y): y is number => y !== null);
    return years.length > 1 ? [Math.min(...years), Math.max(...years)] : [0, 0];
  }, [nodes, byId]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Fit everyone in view, then add whatever the person dragged or zoomed
  const fit = useMemo(() => {
    const pad = showcase ? 66 : 78;
    const left = Math.min(...nodes.map((n) => n.x)) - pad;
    const right = Math.max(...nodes.map((n) => n.x)) + pad;
    const top = Math.min(...nodes.map((n) => n.y - n.size / 2)) - 24;
    const bottom = Math.max(...nodes.map((n) => n.y + n.size / 2)) + 56;
    const zoom = Math.max(0.22, Math.min(1.15, box.w / (right - left), box.h / (bottom - top)));
    return { zoom, x: box.w / 2 - ((left + right) / 2) * zoom, y: box.h / 2 - ((top + bottom) / 2) * zoom };
  }, [nodes, box, showcase]);
  useEffect(() => setCamera({ x: 0, y: 0, zoom: 1 }), [focusId, range, expanded]);
  const zoom = fit.zoom * camera.zoom;
  const originX = box.w / 2 + (fit.x - box.w / 2) * camera.zoom + camera.x;
  const originY = box.h / 2 + (fit.y - box.h / 2) * camera.zoom + camera.y;
  const zoomBy = (factor: number) =>
    setCamera((c) => {
      const next = Math.max(0.4, Math.min(4, c.zoom * factor));
      return { zoom: next, x: (c.x * next) / c.zoom, y: (c.y * next) / c.zoom };
    });

  // Play the years forward: relatives appear as they were born
  useEffect(() => {
    if (!playing) return;
    const step = Math.max(1, Math.round((lastYear - firstYear) / 90));
    const timer = window.setInterval(() => {
      setYear((y) => {
        const next = (y ?? firstYear) + step;
        if (next >= lastYear) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 70);
    return () => window.clearInterval(timer);
  }, [playing, firstYear, lastYear]);
  useEffect(() => {
    setAdding(false);
    setPlaying(false);
    setYear(null);
  }, [focusId, range]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const thread = useMemo(() => {
    const ids = new Set<string>();
    for (let id: string | null | undefined = hovered; id; id = nodeById.get(id)?.via) ids.add(id);
    return ids;
  }, [hovered, nodeById]);

  const nameOf = (p: LivingPerson) => (language === "am" && p.amharicName ? p.amharicName : p.fullName);
  const born = (id: string) => {
    const y = yearOf(byId.get(id)?.birthYear);
    return year === null || y === null || y <= year;
  };
  const focusOn = (id: string) => {
    if (id === focusId) return;
    setTrail((t) => [...t.slice(-19), focusId]);
    setHovered(null);
    onFocus(id);
  };
  const goBack = () => {
    const previous = trail[trail.length - 1];
    setTrail(trail.slice(0, -1));
    if (previous) onFocus(previous);
  };

  const focus = byId.get(focusId);
  if (!focus) return null;
  const rings = Array.from(new Set(nodes.map((n) => n.depth)))
    .filter(Boolean)
    .map((depth) => {
      const n = nodes.find((node) => node.depth === depth)!;
      return Math.hypot(n.x, n.y);
    });
  const tool =
    "flex h-9 w-9 items-center justify-center text-[#5C5346] transition-colors hover:bg-[#F6F1E9] disabled:opacity-35 dark:text-[#CDBEA6] dark:hover:bg-[#2A221B]";

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={
          showcase
            ? "relative h-full w-full"
            : expanded
            ? "fixed inset-0 z-40 flex flex-col bg-[#FBF8F2] dark:bg-[#14110E]"
            : "flex flex-col overflow-hidden rounded-2xl border border-[#EAE3D6] bg-[#FBF8F2] dark:border-[#342B22] dark:bg-[#14110E]"
        }
      >
        {!showcase && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D6] bg-white px-4 py-2.5 text-xs dark:border-[#342B22] dark:bg-[#1D1814]">
            <div className="flex rounded-lg bg-[#F6F1E9] p-0.5 dark:bg-[#14110E]" role="group" aria-label={tr("People shown")}>
              {RANGES.map((r, i) => (
                <button
                  key={r.label}
                  type="button"
                  aria-pressed={range === i}
                  onClick={() => setRange(i)}
                  className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                    range === i ? "bg-white text-[#2B2B2B] shadow-sm dark:bg-[#342B22] dark:text-[#F4EDE2]" : "text-[#736B5E] dark:text-[#B9AA95]"
                  }`}
                >
                  {tr(r.label)}
                </button>
              ))}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[#5C5346] dark:text-[#CDBEA6]">
              {(
                [
                  ["FATHER", "Father's line"],
                  ["MOTHER", "Mother's line"],
                  ["PARTNER", "Partner"],
                  ["SIBLING", "Siblings"],
                  ["CHILD", "Descendants"],
                ] as [Branch, string][]
              )
                .filter(([branch]) => nodes.some((n) => n.branch === branch))
                .map(([branch, label]) => (
                  <li key={branch} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: COLOR[branch] }} />
                    {tr(label)}
                  </li>
                ))}
            </ul>
          </div>
        )}

        <div
          ref={boxRef}
          role="region"
          aria-label={tr("Family tree")}
          onPointerDown={(e) => {
            if (showcase || (e.pointerType === "mouse" && e.button !== 0)) return;
            drag.current = { x: e.clientX, y: e.clientY, moved: false };
          }}
          onPointerMove={(e) => {
            const from = drag.current;
            if (!from) return;
            const dx = e.clientX - from.x;
            const dy = e.clientY - from.y;
            if (!from.moved && Math.hypot(dx, dy) < 5) return;
            if (!from.moved) {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
            }
            drag.current = { x: e.clientX, y: e.clientY, moved: true };
            setCamera((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
          }}
          onPointerUp={() => {
            setDragging(false);
            setTimeout(() => (drag.current = null), 0);
          }}
          onPointerCancel={() => {
            setDragging(false);
            drag.current = null;
          }}
          className={`relative select-none overflow-hidden ${
            showcase ? "h-full w-full" : `cursor-grab touch-none active:cursor-grabbing ${expanded ? "min-h-0 flex-1" : "h-[70vh] min-h-[440px]"}`
          }`}
        >
          {box.w > 0 && (
            <motion.div
              className="absolute left-0 top-0 h-0 w-0"
              initial={false}
              animate={{ x: originX, y: originY, scale: zoom }}
              transition={dragging ? { duration: 0 } : GLIDE}
              style={{ transformOrigin: "0 0" }}
            >
              <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" fill="none" aria-hidden="true">
                <defs>
                  <radialGradient id="kk-living-glow">
                    <stop offset="0%" stopColor="#E0A868" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="#E0A868" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle r="210" fill="url(#kk-living-glow)" className="kk-breathe" />
                {rings.map((r, i) => (
                  <circle
                    key={i}
                    r={r}
                    stroke="#B99D77"
                    strokeOpacity="0.3"
                    strokeWidth="1.2"
                    strokeDasharray="2 9"
                    strokeLinecap="round"
                    className={i % 2 ? "kk-orbit-back" : "kk-orbit"}
                  />
                ))}
                {nodes.map((n) => {
                  if (!n.via) return null;
                  const from = nodeById.get(n.via)!;
                  // Leave the inner person outward, so branches curve like living wood
                  const reach = from.depth ? 1.32 : 0.5;
                  const bendX = from.depth ? from.x * reach : n.x * reach;
                  const bendY = from.depth ? from.y * reach : n.y * reach;
                  const lit = thread.has(n.id);
                  const faded = (hovered && !lit) || !born(n.id) || !born(n.via) || (highlightIds && !highlightIds.has(n.id));
                  return (
                    <motion.path
                      key={n.id}
                      stroke={COLOR[n.branch]}
                      strokeLinecap="round"
                      initial={{ d: `M 0 0 Q 0 0 0 0`, opacity: 0, strokeWidth: 1 }}
                      animate={{
                        d: `M ${from.x} ${from.y} Q ${bendX} ${bendY} ${n.x} ${n.y}`,
                        opacity: faded ? 0.12 : lit ? 1 : 0.6,
                        strokeWidth: (lit ? 2.5 : 0) + Math.max(2, 7 - n.depth * 2),
                      }}
                      transition={GLIDE}
                    />
                  );
                })}
              </svg>

              {nodes.map((n, i) => {
                const p = byId.get(n.id)!;
                const name = nameOf(p);
                const isFocus = n.id === focusId;
                const visible = born(n.id);
                const quiet = !visible || (hovered !== null && !thread.has(n.id)) || (highlightIds && !highlightIds.has(n.id));
                const from = p.birthYear && p.birthYear !== "Unknown" ? p.birthYear : "";
                const years = p.isLiving ? from : [from || "?", p.deathYear || "?"].join(" – ");
                return (
                  <motion.div
                    key={n.id}
                    className={`absolute left-0 top-0 h-0 w-0 ${isFocus ? "z-10" : ""}`}
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                    animate={{ x: n.x, y: n.y, opacity: visible ? (quiet ? 0.28 : 1) : 0.06, scale: visible ? 1 : 0.6 }}
                    transition={{ ...GLIDE, delay: i < 40 ? n.depth * 0.05 : 0 }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (drag.current?.moved) return;
                        if (isFocus) onOpen?.(n.id);
                        else focusOn(n.id);
                      }}
                      onMouseEnter={() => setHovered(isFocus ? null : n.id)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(isFocus ? null : n.id)}
                      onBlur={() => setHovered(null)}
                      aria-label={[name, tr(n.kinship || (n.id === myId ? "You" : "")), years].filter(Boolean).join(", ")}
                      className="kk-halo group absolute flex -translate-x-1/2 cursor-pointer flex-col items-center outline-none"
                      style={{ top: -n.size / 2, width: Math.max(n.size + 40, 112) }}
                    >
                      <span
                        className="relative flex items-center justify-center overflow-hidden rounded-full border-[3px] bg-[#FFFaf2] font-serif font-bold text-[#6E4220] shadow-[0_6px_18px_rgba(60,38,18,0.18)] transition-transform duration-300 group-hover:scale-110 group-focus-visible:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-[#C18B58]/50 dark:bg-[#2B2118] dark:text-[#F3C98B]"
                        style={{ width: n.size, height: n.size, borderColor: COLOR[n.branch], fontSize: n.size * 0.36 }}
                      >
                        {p.avatarUrl ? (
                          <img src={resolveMediaUrl(p.avatarUrl)} alt="" draggable={false} className={`h-full w-full object-cover ${p.isLiving ? "" : "grayscale-[60%]"}`} />
                        ) : (
                          (name || "?").charAt(0)
                        )}
                      </span>
                      <span
                        className={`mt-1.5 line-clamp-2 text-center font-semibold leading-tight text-[#2B2B2B] dark:text-[#F8F0E4] ${
                          isFocus ? "font-serif text-[16px]" : n.depth === 1 ? "text-[13px]" : "text-[12px]"
                        }`}
                      >
                        {name}
                      </span>
                      <span className="mt-0.5 text-center text-[11px] leading-tight text-[#736B5E] dark:text-[#CDBEA6]">
                        {isFocus ? (n.id === myId ? tr("You") : years) : tr(n.kinship)}
                        {!isFocus && hovered === n.id && years ? ` · ${years}` : ""}
                      </span>
                    </button>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {year !== null && (
            <span className="pointer-events-none absolute right-5 top-3 font-serif text-5xl font-bold tabular-nums text-[#C18B58]/60" aria-hidden="true">
              {year}
            </span>
          )}

          {!showcase && (
            <>
              <div
                className="absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-xl border border-[#E3D9C8] bg-white/95 p-1.5 text-xs shadow-sm dark:border-[#3D3328] dark:bg-[#1D1814]/95"
                onPointerDown={(e) => e.stopPropagation()}
              >
                {trail.length > 0 && (
                  <button type="button" onClick={goBack} aria-label={tr("Back")} title={tr("Back")} className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B]">
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                )}
                <strong className="truncate px-1.5 font-serif">{nameOf(focus)}</strong>
                {onOpen && (
                  <button type="button" onClick={() => onOpen(focusId)} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 font-semibold text-white hover:bg-brand-dark">
                    <User className="h-3.5 w-3.5" /> {tr("Open profile")}
                  </button>
                )}
                {onAdd && (
                  <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} aria-label={tr("Add relative")} title={tr("Add relative")} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E3D9C8] px-2.5 py-1.5 font-semibold hover:border-[#C18B58] dark:border-[#3D3328]">
                    <UserPlus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{tr("Add relative")}</span>
                  </button>
                )}
                {adding && onAdd && (
                  <div className="animate-kk-pop absolute left-0 top-full z-20 mt-1.5 flex w-64 max-w-full flex-wrap gap-1.5 rounded-xl border border-[#E3D9C8] bg-white p-2.5 shadow-lg dark:border-[#3D3328] dark:bg-[#1D1814]">
                    {(
                      [
                        ["FATHER", "Father"],
                        ["MOTHER", "Mother"],
                        focus.gender === "MALE" ? ["WIFE", "Wife"] : focus.gender === "FEMALE" ? ["HUSBAND", "Husband"] : ["PARTNER", "Partner"],
                        ["BROTHER", "Brother"],
                        ["SISTER", "Sister"],
                        ["SON", "Son"],
                        ["DAUGHTER", "Daughter"],
                      ] as [RelativeOptionKey, string][]
                    ).map(([option, label]) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setAdding(false);
                          onAdd(focusId, option);
                        }}
                        className="rounded-full border border-[#E3D9C8] px-3 py-1.5 font-medium hover:border-[#C18B58] hover:bg-[#FAF5EE] dark:border-[#3D3328] dark:hover:bg-[#2A221B]"
                      >
                        {tr(label)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div
                className="absolute bottom-3 left-3 flex overflow-hidden rounded-xl border border-[#E3D9C8] bg-white shadow-sm dark:border-[#3D3328] dark:bg-[#1D1814]"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button type="button" className={tool} title={tr("Zoom out")} aria-label={tr("Zoom out")} onClick={() => zoomBy(0.8)}><Minus className="h-4 w-4" /></button>
                <button type="button" className={tool} title={tr("Zoom in")} aria-label={tr("Zoom in")} onClick={() => zoomBy(1.25)}><Plus className="h-4 w-4" /></button>
                <button type="button" className={tool} title={tr("Show the whole tree")} aria-label={tr("Show the whole tree")} onClick={() => setCamera({ x: 0, y: 0, zoom: 1 })}><Scan className="h-4 w-4" /></button>
                <button type="button" className={tool} title={expanded ? tr("Exit full screen") : tr("Full screen")} aria-label={expanded ? tr("Exit full screen") : tr("Full screen")} onClick={() => setExpanded(!expanded)}>
                  {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              </div>
            </>
          )}
        </div>

        {!showcase && lastYear > firstYear && (
          <div className="flex items-center gap-3 border-t border-[#EAE3D6] bg-white py-2.5 pl-4 pr-24 text-xs dark:border-[#342B22] dark:bg-[#1D1814] sm:pr-32">
            <button
              type="button"
              onClick={() => {
                if (!playing && year === null) setYear(firstYear);
                setPlaying(!playing);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? tr("Pause") : tr("Watch the family grow")}
            </button>
            <span className="tabular-nums text-[#736B5E] dark:text-[#B9AA95]">{firstYear}</span>
            <input
              type="range"
              min={firstYear}
              max={lastYear}
              value={year ?? lastYear}
              onChange={(e) => {
                const next = Number(e.target.value);
                setPlaying(false);
                setYear(next >= lastYear ? null : next);
              }}
              aria-label={tr("Year")}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#9C6635]"
            />
            <span className="tabular-nums text-[#736B5E] dark:text-[#B9AA95]">{lastYear}</span>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
