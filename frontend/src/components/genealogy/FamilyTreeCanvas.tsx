"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Heart, Maximize2, Minimize2, Minus, Plus, Scan, Target, UserPlus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { resolveMediaUrl } from "@/services/api";
import type { RelativeOptionKey } from "@/components/genealogy/AddRelativeModal";
import {
  CARD_H,
  CARD_W,
  closeFamilyIds,
  layoutFamilyTree,
  type TreePerson,
} from "@/lib/familyTreeLayout";

export interface CanvasPerson extends TreePerson {
  firstName: string;
  fullName: string;
  amharicName: string;
  deathYear?: string;
  isLiving: boolean;
  avatarUrl?: string;
  isCurrentUser?: boolean;
  hasDuplicateName?: boolean;
  disambiguationLabel?: string;
}

interface CanvasEdge {
  source: string;
  target: string;
  relationshipType: string;
  isPartner: boolean;
  isClaim?: boolean;
}

interface Props {
  persons: CanvasPerson[];
  edges: CanvasEdge[];
  focusId: string;
  myId: string | null;
  highlightIds: Set<string> | null;
  onOpen: (id: string) => void;
  onFocus: (id: string) => void;
  onAddRelative: (id: string, option: RelativeOptionKey) => void;
}

interface View {
  x: number;
  y: number;
  k: number;
}

type Line = "FATHER" | "MOTHER" | "DESCENDANT";

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 1.8;
const CLOSE_FAMILY_FROM = 30;
const NEUTRAL = "#CDBEA6";
const LINE_COLOR: Record<Line, string> = {
  FATHER: "#C18B58",
  MOTHER: "#2E8B7B",
  DESCENDANT: "#9A5B3C",
};
const NON_BIOLOGICAL = new Set(["ADOPTIVE", "STEP", "FOSTER", "GUARDIAN"]);
const clampZoom = (k: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, k));

/** Which side of the focused person's direct line each ancestor or descendant belongs to. */
function traceLines(byId: Map<string, CanvasPerson>, focusId: string): Map<string, Line> {
  const lines = new Map<string, Line>();
  const walk = (start: string, line: Line, next: (p: CanvasPerson) => string[]) => {
    const queue = [start];
    while (queue.length) {
      const id = queue.shift()!;
      if (!byId.has(id) || lines.has(id) || id === focusId) continue;
      lines.set(id, line);
      queue.push(...next(byId.get(id)!));
    }
  };
  const focus = byId.get(focusId);
  focus?.parentIds.forEach((id, i) => {
    const gender = byId.get(id)?.gender;
    const side = gender === "FEMALE" ? "MOTHER" : gender === "MALE" || i === 0 ? "FATHER" : "MOTHER";
    walk(id, side, (p) => p.parentIds);
  });
  focus?.childIds.forEach((id) => walk(id, "DESCENDANT", (p) => p.childIds));
  return lines;
}

export function FamilyTreeCanvas({
  persons,
  edges,
  focusId,
  myId,
  highlightIds,
  onOpen,
  onFocus,
  onAddRelative,
}: Props) {
  const { tr, language } = useLanguage();
  const [scopeChoice, setScopeChoice] = useState<"CLOSE" | "ALL" | null>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [animate, setAnimate] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [menuFor, setMenuFor] = useState("");
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);

  const byId = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);
  const isLinked = (p: CanvasPerson) =>
    p.parentIds.length + p.childIds.length + p.partnerIds.length + p.siblingClaimIds.length > 0;
  const unlinked = useMemo(() => persons.filter((p) => !isLinked(p) && p.id !== focusId), [persons, focusId]);
  const scope = scopeChoice || (persons.length > CLOSE_FAMILY_FROM ? "CLOSE" : "ALL");

  const layout = useMemo(() => {
    const close = scope === "CLOSE" ? closeFamilyIds(byId, focusId) : null;
    const shown = persons.filter((p) => (close ? close.has(p.id) : isLinked(p) || p.id === focusId));
    return layoutFamilyTree(shown, focusId);
  }, [persons, byId, focusId, scope]);

  const shownIds = useMemo(() => new Set(layout.cards.map((c) => c.id)), [layout]);
  const lines = useMemo(() => traceLines(byId, focusId), [byId, focusId]);
  const edgeTypes = useMemo(
    () => new Map(edges.map((e) => [`${e.source}|${e.target}`, e.relationshipType])),
    [edges]
  );
  const relationType = (a: string, b: string) => edgeTypes.get(`${a}|${b}`) || edgeTypes.get(`${b}|${a}`);

  // --- Camera
  const moveTo = useCallback((next: View, smooth = true) => {
    setAnimate(smooth);
    setView(next);
  }, []);

  const fit = useCallback(
    (smooth = true) => {
      const box = viewportRef.current;
      if (!box || !layout.width) return;
      const k = clampZoom(Math.min(box.clientWidth / layout.width, box.clientHeight / layout.height, 1.1));
      moveTo(
        { k, x: (box.clientWidth - layout.width * k) / 2, y: (box.clientHeight - layout.height * k) / 2 },
        smooth
      );
    },
    [layout, moveTo]
  );

  const centerOn = useCallback(
    (id: string, zoom: number, smooth = true) => {
      const box = viewportRef.current;
      const card = layout.cards.find((c) => c.id === id);
      if (!box || !card) return;
      moveTo(
        {
          k: zoom,
          x: box.clientWidth / 2 - (card.x + CARD_W / 2) * zoom,
          y: box.clientHeight / 2 - (card.y + CARD_H / 2) * zoom,
        },
        smooth
      );
    },
    [layout, moveTo]
  );

  // Show everything when names stay readable, otherwise start at the focused person
  const frame = useCallback(
    (smooth: boolean) => {
      const box = viewportRef.current;
      if (!box || !layout.width) return;
      const k = Math.min(box.clientWidth / layout.width, box.clientHeight / layout.height);
      if (k >= 0.5 || !shownIds.has(focusId)) fit(smooth);
      else centerOn(focusId, 0.8, smooth);
    },
    [layout, shownIds, focusId, fit, centerOn]
  );
  const framed = useRef(false);
  useEffect(() => {
    frame(framed.current);
    framed.current = true;
  }, [frame, expanded]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number, smooth = false) => {
    const box = viewportRef.current;
    if (!box) return;
    const px = cx ?? box.clientWidth / 2;
    const py = cy ?? box.clientHeight / 2;
    setAnimate(smooth);
    setView((v) => {
      const k = clampZoom(v.k * factor);
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  }, []);

  // React attaches wheel listeners as passive, which cannot stop the browser's own page zoom
  useEffect(() => {
    const box = viewportRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = box.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.002), e.clientX - rect.left, e.clientY - rect.top);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  useEffect(() => {
    if (!expanded && !menuFor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuFor) setMenuFor("");
      else setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, menuFor]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (pointers.current.size === 0) dragged.current = false;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!(e.target as HTMLElement).closest("[data-tree-menu]")) setMenuFor("");
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const box = viewportRef.current;
    const last = pointers.current.get(e.pointerId);
    if (!last || !box) return;
    const now = { x: e.clientX, y: e.clientY };
    if (pointers.current.size === 1) {
      if (!dragged.current && Math.hypot(now.x - last.x, now.y - last.y) < 5) return;
      if (!dragged.current) {
        dragged.current = true;
        box.setPointerCapture(e.pointerId);
      }
      setAnimate(false);
      setView((v) => ({ ...v, x: v.x + now.x - last.x, y: v.y + now.y - last.y }));
    } else if (pointers.current.size === 2) {
      dragged.current = true;
      const other = Array.from(pointers.current.entries()).find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      const rect = box.getBoundingClientRect();
      if (before > 0) {
        zoomAt(after / before, (now.x + other.x) / 2 - rect.left, (now.y + other.y) / 2 - rect.top);
      }
    }
    pointers.current.set(e.pointerId, now);
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    // Cleared after the click that follows a drag, so keyboard activation keeps working
    if (pointers.current.size === 0) setTimeout(() => (dragged.current = false), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const step: Record<string, [number, number]> = {
      ArrowLeft: [80, 0],
      ArrowRight: [-80, 0],
      ArrowUp: [0, 80],
      ArrowDown: [0, -80],
    };
    if (step[e.key]) {
      e.preventDefault();
      const [dx, dy] = step[e.key];
      moveTo({ ...viewRef.current, x: viewRef.current.x + dx, y: viewRef.current.y + dy });
    } else if (e.key === "+" || e.key === "=") zoomAt(1.2, undefined, undefined, true);
    else if (e.key === "-") zoomAt(1 / 1.2, undefined, undefined, true);
    else if (e.key === "0") fit();
  };

  // Tabbing to a card off screen brings it into view instead of scrolling the clipped canvas
  const onCardFocus = (e: React.FocusEvent, id: string) => {
    const box = viewportRef.current;
    if (!box) return;
    box.scrollTop = 0;
    box.scrollLeft = 0;
    if (!(e.target as HTMLElement).matches(":focus-visible")) return;
    const card = e.currentTarget.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (card.left < area.left || card.right > area.right || card.top < area.top || card.bottom > area.bottom) {
      centerOn(id, Math.max(viewRef.current.k, 0.6));
    }
  };

  const guard = (action: () => void) => () => {
    if (!dragged.current) action();
  };

  // --- Connectors: quiet lines first, the focused person's direct line on top
  const strands = useMemo(() => {
    const onLine = (id: string) => id === focusId || lines.has(id);
    return layout.families
      .flatMap((f) =>
        f.childIds.map((childId) => {
          const parentId = f.parentIds.find(onLine);
          const line =
            parentId && onLine(childId)
              ? lines.get(childId) === "DESCENDANT"
                ? "DESCENDANT"
                : lines.get(childId) || lines.get(parentId)
              : undefined;
          const mixed = childId === focusId && f.parentIds.length > 1;
          const adoptive = f.parentIds.every((id) => NON_BIOLOGICAL.has(relationType(id, childId) || ""));
          return {
            key: `${f.key}>${childId}`,
            d: f.branches[childId],
            color: line ? (mixed ? LINE_COLOR.FATHER : LINE_COLOR[line]) : NEUTRAL,
            strong: Boolean(line),
            dashed: adoptive,
          };
        })
      )
      .sort((a, b) => Number(a.strong) - Number(b.strong));
  }, [layout, lines, focusId, edgeTypes]);

  const focus = byId.get(focusId);
  const controlClass =
    "flex h-10 w-10 items-center justify-center text-[#5C5346] transition hover:bg-[#F6F1E9] hover:text-[#2B2B2B] dark:text-[#CDBEA6] dark:hover:bg-[#2A221B]";

  return (
    <div
      className={
        expanded
          ? "fixed inset-0 z-40 flex flex-col bg-[#FBF8F2] dark:bg-[#14110E]"
          : "flex flex-col overflow-hidden rounded-2xl border border-[#EAE3D6] bg-[#FBF8F2] dark:border-[#342B22] dark:bg-[#14110E]"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3D6] bg-white px-4 py-3 text-xs dark:border-[#342B22] dark:bg-[#1D1814]">
        <div className="flex items-center gap-3">
          <div className="flex rounded-lg bg-[#F6F1E9] p-0.5 dark:bg-[#14110E]" role="group" aria-label={tr("People shown")}>
            {(["CLOSE", "ALL"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScopeChoice(value)}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  scope === value
                    ? "bg-white text-[#2B2B2B] shadow-sm dark:bg-[#342B22] dark:text-[#F4EDE2]"
                    : "text-[#736B5E] dark:text-[#B9AA95]"
                }`}
              >
                {value === "CLOSE" ? tr("Close family") : tr("Everyone")}
              </button>
            ))}
          </div>
          <span className="text-[#736B5E] dark:text-[#B9AA95]">
            {layout.cards.length} / {persons.length} {tr("people")}
          </span>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#5C5346] dark:text-[#CDBEA6]">
          {(
            [
              ["FATHER", tr("Father's line")],
              ["MOTHER", tr("Mother's line")],
              ["DESCENDANT", tr("Descendants")],
            ] as [Line, string][]
          ).map(([line, label]) => (
            <li key={line} className="flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded-full" style={{ background: LINE_COLOR[line] }} />
              {label}
            </li>
          ))}
        </ul>
      </div>

      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label={tr("Family tree. Use the arrow keys to move and plus or minus to zoom.")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={(e) => !dragged.current && onPointerEnd(e)}
        onLostPointerCapture={onPointerEnd}
        onKeyDown={onKeyDown}
        className={`relative touch-none select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C18B58] cursor-grab active:cursor-grabbing ${
          expanded ? "min-h-0 flex-1" : "h-[68vh] min-h-[460px]"
        }`}
      >
        <div
          className={`absolute left-0 top-0 origin-top-left ${
            animate ? "transition-transform duration-500 ease-out motion-reduce:transition-none" : ""
          }`}
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          }}
        >
          <svg
            width={layout.width}
            height={layout.height}
            className="pointer-events-none absolute inset-0 overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            {layout.claims.map((c) => (
              <path key={c.key} d={c.path} stroke={NEUTRAL} strokeWidth={2} strokeDasharray="2 6" strokeLinecap="round" />
            ))}
            {strands.map((s) => (
              <path
                key={s.key}
                d={s.d}
                stroke={s.color}
                strokeWidth={s.strong ? 3 : 2}
                strokeDasharray={s.dashed ? "7 5" : undefined}
              />
            ))}
            {layout.couples.map((c) => {
              const type = relationType(c.a, c.b);
              return (
                <path
                  key={c.key}
                  d={c.path}
                  stroke="#B9A07C"
                  strokeWidth={2}
                  strokeDasharray={!type || type === "DIVORCED" ? "4 4" : undefined}
                />
              );
            })}
          </svg>

          {layout.couples.map(
            (c) =>
              c.mark &&
              ["MARRIED", "PARTNER", "WIDOWED"].includes(relationType(c.a, c.b) || "") && (
                <span
                  key={c.key}
                  aria-hidden="true"
                  className="absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#D9C4A6] bg-white text-[#9C6635] dark:border-[#4A3D30] dark:bg-[#1D1814]"
                  style={{ left: c.mark.x, top: c.mark.y }}
                >
                  <Heart className="h-2.5 w-2.5 fill-current" />
                </span>
              )
          )}

          {layout.cards.map(({ id, x, y }) => {
            const p = byId.get(id)!;
            const isFocus = id === focusId;
            const line = lines.get(id);
            const accent = isFocus ? LINE_COLOR.FATHER : line ? LINE_COLOR[line] : "transparent";
            const dimmed = highlightIds !== null && !highlightIds.has(id);
            const hidden = [...p.parentIds, ...p.childIds, ...p.partnerIds].filter(
              (other) => byId.has(other) && !shownIds.has(other)
            ).length;
            const name = language === "am" && p.amharicName ? p.amharicName : p.fullName;
            const born = p.birthYear !== "Unknown" ? p.birthYear : "";
            const years = p.isLiving
              ? born && `${tr("b.")} ${born}`
              : [born || "?", p.deathYear || "?"].join(" – ");
            return (
              <div
                key={id}
                onFocus={(e) => onCardFocus(e, id)}
                className={`group absolute transition-opacity duration-300 ${dimmed ? "opacity-25" : ""} ${
                  menuFor === id ? "z-20" : "z-[1] hover:z-10"
                }`}
                style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
              >
                <button
                  type="button"
                  onClick={guard(() => onOpen(id))}
                  title={p.hasDuplicateName && p.disambiguationLabel ? `${p.fullName} (${p.disambiguationLabel})` : p.fullName}
                  className={`relative flex h-full w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border px-3 text-center outline-none transition hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                    isFocus
                      ? "border-[#C18B58] bg-[#FFF9F0] shadow-[0_10px_28px_rgba(142,92,54,0.22)] ring-2 ring-[#C18B58]/40 dark:bg-[#2B2118]"
                      : "border-[#E3D9C8] bg-white shadow-[0_2px_6px_rgba(43,33,26,0.06)] dark:border-[#3D3328] dark:bg-[#1D1814]"
                  }`}
                >
                  <span className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
                  {p.avatarUrl ? (
                    <img
                      src={resolveMediaUrl(p.avatarUrl)}
                      alt=""
                      draggable={false}
                      loading="lazy"
                      className={`h-14 w-14 rounded-full object-cover ${p.isLiving ? "" : "grayscale-[60%]"}`}
                    />
                  ) : (
                    <span
                      className={`flex h-14 w-14 items-center justify-center rounded-full font-serif text-xl font-bold ${
                        p.gender === "FEMALE"
                          ? "bg-[#F3E1DF] text-[#8A4A50] dark:bg-[#3A2629] dark:text-[#E3B4B8]"
                          : p.gender === "MALE"
                          ? "bg-[#EFE4D3] text-[#7A5232] dark:bg-[#33271C] dark:text-[#D9B68C]"
                          : "bg-[#E8E8E2] text-[#5C5C52] dark:bg-[#2C2C28] dark:text-[#C9C9BD]"
                      }`}
                    >
                      {(name || "?").charAt(0)}
                    </span>
                  )}
                  <span className="mt-2 line-clamp-2 font-serif text-[13px] font-bold leading-tight text-[#2B2B2B] dark:text-[#F4EDE2]">
                    {name}
                  </span>
                  {years && <span className="mt-1 text-[12px] text-[#736B5E] dark:text-[#B9AA95]">{years}</span>}
                </button>

                {id === myId && (
                  <span className="pointer-events-none absolute left-2.5 top-3 rounded-full bg-[#4A7C59] px-2 py-0.5 text-[11px] font-bold text-white">
                    {tr("You")}
                  </span>
                )}

                {!isFocus && (
                  <button
                    type="button"
                    onClick={guard(() => onFocus(id))}
                    title={tr("Focus the tree here")}
                    aria-label={`${tr("Focus the tree here")}: ${p.fullName}`}
                    className={`absolute right-2 top-2.5 flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border border-[#E3D9C8] bg-white px-1.5 text-[12px] font-bold text-[#8E5C36] shadow-sm transition hover:border-[#C18B58] focus-visible:opacity-100 group-hover:opacity-100 dark:border-[#4A3D30] dark:bg-[#2A221B] dark:text-[#D9A878] ${
                      hidden > 0 ? "" : "opacity-0"
                    }`}
                  >
                    {hidden > 0 ? `+${hidden}` : <Target className="h-3.5 w-3.5" />}
                  </button>
                )}

                <button
                  type="button"
                  data-tree-menu
                  onClick={guard(() => setMenuFor(menuFor === id ? "" : id))}
                  aria-expanded={menuFor === id}
                  title={tr("Add relative")}
                  aria-label={`${tr("Add relative")}: ${p.fullName}`}
                  className={`absolute -bottom-3.5 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-[#9C6635] text-white shadow-md transition hover:bg-[#8E5C36] focus-visible:opacity-100 group-hover:opacity-100 ${
                    isFocus || menuFor === id ? "" : "opacity-0"
                  }`}
                >
                  <Plus className="h-4 w-4" />
                </button>

                {menuFor === id && (
                  <div
                    data-tree-menu
                    className="absolute left-1/2 top-full mt-5 w-40 -translate-x-1/2 overflow-hidden rounded-xl border border-[#E3D9C8] bg-white py-1 text-xs shadow-xl dark:border-[#3D3328] dark:bg-[#1D1814]"
                  >
                    {(
                      [
                        ["FATHER", tr("Father")],
                        ["MOTHER", tr("Mother")],
                        p.gender === "MALE"
                          ? ["WIFE", tr("Wife")]
                          : p.gender === "FEMALE"
                          ? ["HUSBAND", tr("Husband")]
                          : ["PARTNER", tr("Partner")],
                        ["BROTHER", tr("Brother")],
                        ["SISTER", tr("Sister")],
                        ["SON", tr("Son")],
                        ["DAUGHTER", tr("Daughter")],
                      ] as [RelativeOptionKey, string][]
                    ).map(([option, label]) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setMenuFor("");
                          onAddRelative(id, option);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium hover:bg-[#F6F1E9] dark:hover:bg-[#2A221B]"
                      >
                        <UserPlus className="h-3.5 w-3.5 text-[#9C6635]" />
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div
          className="absolute bottom-4 left-4 flex flex-col overflow-hidden rounded-xl border border-[#E3D9C8] bg-white shadow-md dark:border-[#3D3328] dark:bg-[#1D1814]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" className={controlClass} title={tr("Zoom in")} aria-label={tr("Zoom in")} onClick={() => zoomAt(1.25, undefined, undefined, true)}>
            <Plus className="h-4 w-4" />
          </button>
          <button type="button" className={controlClass} title={tr("Zoom out")} aria-label={tr("Zoom out")} onClick={() => zoomAt(0.8, undefined, undefined, true)}>
            <Minus className="h-4 w-4" />
          </button>
          <button type="button" className={controlClass} title={tr("Show the whole tree")} aria-label={tr("Show the whole tree")} onClick={() => fit()}>
            <Scan className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={controlClass}
            title={tr("Go to the focused person")}
            aria-label={tr("Go to the focused person")}
            onClick={() => centerOn(focusId, Math.max(view.k, 0.9))}
          >
            <Crosshair className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={controlClass}
            title={expanded ? tr("Exit full screen") : tr("Full screen")}
            aria-label={expanded ? tr("Exit full screen") : tr("Full screen")}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>

        {focus && (
          <p className="pointer-events-none absolute left-4 top-4 max-w-[60%] truncate rounded-lg bg-white/90 px-3 py-1.5 text-xs text-[#5C5346] shadow-sm dark:bg-[#1D1814]/90 dark:text-[#CDBEA6]">
            {tr("Focused on")} <strong>{language === "am" && focus.amharicName ? focus.amharicName : focus.fullName}</strong>
          </p>
        )}
      </div>

      {unlinked.length > 0 && !expanded && (
        <div className="border-t border-[#EAE3D6] bg-white px-4 py-3 text-xs dark:border-[#342B22] dark:bg-[#1D1814]">
          <p className="font-semibold">
            {tr("Not connected to the tree yet")} ({unlinked.length})
          </p>
          <div className="mt-2 flex max-h-24 flex-wrap gap-2 overflow-y-auto">
            {unlinked.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpen(p.id)}
                className="rounded-full border border-[#E3D9C8] px-3 py-1.5 font-medium hover:border-[#C18B58] dark:border-[#3D3328]"
              >
                {language === "am" && p.amharicName ? p.amharicName : p.fullName}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
