import type { TreePerson } from "@/lib/familyTreeLayout";

/** Where someone sits around the person in the middle. */
export type Branch = "SELF" | "FATHER" | "MOTHER" | "PARTNER" | "CHILD" | "SIBLING";
type Step = "P" | "C" | "S" | "W";

export interface LivingNode {
  id: string;
  /** Position relative to the middle person, in pixels. */
  x: number;
  y: number;
  size: number;
  depth: number;
  branch: Branch;
  /** The neighbour one step closer to the middle. */
  via: string | null;
  /** English kinship word, ready for translation. */
  kinship: string;
}

const SIZES = [104, 72, 58, 48];
const RING = 150;
const NAME_ROOM = 44;

const WORDS: Record<string, [string, string, string]> = {
  P: ["Father", "Mother", "Parent"],
  C: ["Son", "Daughter", "Child"],
  S: ["Brother", "Sister", "Sibling"],
  W: ["Husband", "Wife", "Partner"],
  PP: ["Grandfather", "Grandmother", "Grandparent"],
  PS: ["Uncle", "Aunt", "Relative"],
  CC: ["Grandson", "Granddaughter", "Grandchild"],
  SC: ["Nephew", "Niece", "Relative"],
  WP: ["Father-in-law", "Mother-in-law", "Parent-in-law"],
  CW: ["Son-in-law", "Daughter-in-law", "Relative"],
  PSC: ["Cousin", "Cousin", "Cousin"],
};

function kinshipWord(path: string, gender: string) {
  const words = WORDS[path];
  if (!words) return "Relative";
  return words[gender === "MALE" ? 0 : gender === "FEMALE" ? 1 : 2];
}

/**
 * Places relatives on rings around one person: ancestors rise above, descendants spread
 * below, partners and siblings stand at the sides. Each family branch gets room in
 * proportion to how many people it holds, and rings widen until nobody overlaps.
 */
export function layoutLivingTree(byId: Map<string, TreePerson>, focusId: string, maxDepth: number): LivingNode[] {
  const focus = byId.get(focusId);
  if (!focus) return [];

  const neighbours = (p: TreePerson): [string, Step][] => [
    ...p.parentIds.map((id): [string, Step] => [id, "P"]),
    ...p.partnerIds.map((id): [string, Step] => [id, "W"]),
    ...p.childIds.map((id): [string, Step] => [id, "C"]),
    ...p.parentIds
      .flatMap((id) => byId.get(id)?.childIds || [])
      .concat(p.siblingClaimIds)
      .map((id): [string, Step] => [id, "S"]),
  ];

  interface Item {
    id: string;
    depth: number;
    path: string;
    via: string | null;
    branch: Branch;
    kids: Item[];
    weight: number;
  }
  const root: Item = { id: focusId, depth: 0, path: "", via: null, branch: "SELF", kids: [], weight: 1 };
  const seen = new Set([focusId]);
  let queue = [root];
  while (queue.length) {
    const next: Item[] = [];
    for (const item of queue) {
      if (item.depth >= maxDepth) continue;
      for (const [id, step] of neighbours(byId.get(item.id)!)) {
        const person = byId.get(id);
        if (!person || seen.has(id)) continue;
        seen.add(id);
        const branch: Branch =
          item.depth > 0
            ? item.branch
            : step === "P"
            ? person.gender === "FEMALE"
              ? "MOTHER"
              : "FATHER"
            : step === "W"
            ? "PARTNER"
            : step === "C"
            ? "CHILD"
            : "SIBLING";
        const kid: Item = { id, depth: item.depth + 1, path: item.path + step, via: item.id, branch, kids: [], weight: 1 };
        item.kids.push(kid);
        next.push(kid);
      }
    }
    queue = next;
  }
  const weigh = (item: Item): number => {
    item.weight = Math.max(1, item.kids.reduce((sum, kid) => sum + weigh(kid), 0));
    return item.weight;
  };
  weigh(root);

  // Clockwise from the top left: father's side, mother's side, partner, children, siblings
  const sides: { branch: Branch[]; share: number }[] = [
    { branch: ["FATHER", "MOTHER"], share: 150 },
    { branch: ["PARTNER"], share: 50 },
    { branch: ["CHILD"], share: 110 },
    { branch: ["SIBLING"], share: 50 },
  ];
  const active = sides
    .map((side) => {
      const kids = side.branch.flatMap((b) => root.kids.filter((k) => k.branch === b));
      return { ...side, kids, weight: kids.reduce((sum, k) => sum + k.weight, 0) };
    })
    .filter((side) => side.kids.length);
  const totalShare = active.reduce((sum, s) => sum + s.share, 0) || 1;
  const totalWeight = active.reduce((sum, s) => sum + s.weight, 0) || 1;
  const spread = active.length === 1 ? 200 : 360;
  const widths = active.map((s) => spread * (0.5 * (s.share / totalShare) + 0.5 * (s.weight / totalWeight)));
  const startsBelow = active[0]?.branch[0] === "CHILD";
  let cursor = (startsBelow ? 90 : active[0]?.branch[0] === "PARTNER" ? 0 : -90) - (widths[0] || 0) / 2;

  const placed: { item: Item; angle: number }[] = [];
  const spreadOut = (kids: Item[], from: number, to: number) => {
    const total = kids.reduce((sum, k) => sum + k.weight, 0) || 1;
    let at = from;
    for (const kid of kids) {
      const width = ((to - from) * kid.weight) / total;
      placed.push({ item: kid, angle: at + width / 2 });
      spreadOut(kid.kids, at, at + width);
      at += width;
    }
  };
  active.forEach((side, i) => {
    spreadOut(side.kids, cursor, cursor + widths[i]);
    cursor += widths[i];
  });

  const sizeAt = (depth: number) => SIZES[Math.min(depth, SIZES.length - 1)];
  const radii: number[] = [0];
  const deepest = Math.max(0, ...placed.map((p) => p.item.depth));
  for (let depth = 1; depth <= deepest; depth++) {
    const angles = placed.filter((p) => p.item.depth === depth).map((p) => p.angle).sort((a, b) => a - b);
    let radius = radii[depth - 1] + (depth === 1 ? RING + 10 : RING - 14);
    const room = sizeAt(depth) + NAME_ROOM;
    angles.forEach((angle, i) => {
      if (angles.length < 2) return;
      const gap = i ? angle - angles[i - 1] : angle + 360 - angles[angles.length - 1];
      if (gap < 180) radius = Math.max(radius, room / 2 / Math.sin((gap * Math.PI) / 360));
    });
    radii.push(radius);
  }

  return [
    { id: focusId, x: 0, y: 0, size: SIZES[0], depth: 0, branch: "SELF", via: null, kinship: "" },
    ...placed.map(({ item, angle }) => {
      const rad = (angle * Math.PI) / 180;
      return {
        id: item.id,
        x: Math.cos(rad) * radii[item.depth],
        y: Math.sin(rad) * radii[item.depth],
        size: sizeAt(item.depth),
        depth: item.depth,
        branch: item.branch,
        via: item.via,
        kinship: kinshipWord(item.path, byId.get(item.id)!.gender),
      };
    }),
  ];
}
