/**
 * Layout for the family tree canvas. Pure functions, no DOM.
 *
 * Each generation is a row. Partners and co-parents form one "unit" that always stays
 * together, siblings hang from one shared line, and every connector is computed from the
 * same coordinates as the cards, so lines always meet them.
 */

export interface TreePerson {
  id: string;
  generation: number;
  gender: string;
  birthYear: string;
  parentIds: string[];
  childIds: string[];
  partnerIds: string[];
  siblingClaimIds: string[];
}

export interface PlacedCard {
  id: string;
  x: number;
  y: number;
}

export interface FamilyLine {
  key: string;
  parentIds: string[];
  childIds: string[];
  /** Path from the parents to the shared sibling line */
  trunk: string;
  /** Path from the trunk to each child, so one bloodline can be highlighted */
  branches: Record<string, string>;
}

export interface CoupleLine {
  key: string;
  a: string;
  b: string;
  path: string;
  /** Marker position; null when the two cards are not side by side */
  mark: { x: number; y: number } | null;
}

export interface TreeLayout {
  cards: PlacedCard[];
  families: FamilyLine[];
  couples: CoupleLine[];
  claims: { key: string; path: string }[];
  width: number;
  height: number;
}

export const CARD_W = 156;
export const CARD_H = 146;
const COUPLE_GAP = 36;
const SIBLING_GAP = 28;
const FAMILY_GAP = 64;
const ROW_GAP = 72;
const LANE_STEP = 14;
const PADDING = 48;

interface Unit {
  members: string[];
  row: number;
  x: number;
}

interface Family {
  key: string;
  parents: string[];
  children: string[];
}

const birthOrder = (p: TreePerson) => Number.parseInt(p.birthYear, 10) || 9999;

const unitWidth = (u: Unit) => u.members.length * CARD_W + (u.members.length - 1) * COUPLE_GAP;

const memberOffset = (u: Unit, id: string) =>
  u.members.indexOf(id) * (CARD_W + COUPLE_GAP) + CARD_W / 2 - unitWidth(u) / 2;

/** Closest positions to `wanted` that keep the order and minimum distances (isotonic regression). */
function spread(wanted: number[], weights: number[], distances: number[]): number[] {
  const offsets: number[] = [];
  let sum = 0;
  for (let i = 0; i < wanted.length; i++) {
    if (i > 0) sum += distances[i - 1];
    offsets.push(sum);
  }
  const blocks: { value: number; weight: number; count: number }[] = [];
  for (let i = 0; i < wanted.length; i++) {
    let block = { value: wanted[i] - offsets[i], weight: weights[i], count: 1 };
    while (blocks.length && blocks[blocks.length - 1].value > block.value) {
      const prev = blocks.pop()!;
      const weight = prev.weight + block.weight;
      block = {
        value: (prev.value * prev.weight + block.value * block.weight) / weight,
        weight,
        count: prev.count + block.count,
      };
    }
    blocks.push(block);
  }
  const result: number[] = [];
  for (const block of blocks) {
    for (let i = 0; i < block.count; i++) result.push(block.value + offsets[result.length]);
  }
  return result;
}

/**
 * Rows follow relationships outwards from the focused person: parents one row up, children one
 * down, partners level. Stored generation numbers only decide where separate families start.
 */
function computeRows(people: Map<string, TreePerson>, focusId?: string) {
  const level = new Map<string, number>();
  const starts = Array.from(people.values()).sort((a, b) => a.generation - b.generation);
  const focus = focusId ? people.get(focusId) : undefined;
  if (focus) starts.unshift(focus);
  starts.forEach((start) => {
    if (level.has(start.id)) return;
    level.set(start.id, start.generation);
    const queue = [start.id];
    while (queue.length) {
      const p = people.get(queue.shift()!)!;
      const visit = (ids: string[], shift: number) =>
        ids.forEach((id) => {
          if (!people.has(id) || level.has(id)) return;
          level.set(id, level.get(p.id)! + shift);
          queue.push(id);
        });
      visit(p.parentIds, -1);
      visit(p.childIds, 1);
      visit(p.partnerIds, 0);
      visit(p.siblingClaimIds, 0);
    }
  });
  // Marriages between generations can conflict: a child must still sit below every parent
  for (let pass = 0, moved = true; moved && pass < people.size; pass++) {
    moved = false;
    people.forEach((p) => {
      for (const parentId of p.parentIds) {
        const parentLevel = level.get(parentId);
        if (parentLevel !== undefined && level.get(p.id)! <= parentLevel) {
          level.set(p.id, parentLevel + 1);
          moved = true;
        }
      }
    });
  }
  const levels = Array.from(new Set(Array.from(level.values()))).sort((a, b) => a - b);
  const rowOf = new Map<string, number>();
  level.forEach((value, id) => rowOf.set(id, levels.indexOf(value)));
  return { rowOf, rowCount: levels.length };
}

function buildUnits(people: Map<string, TreePerson>, rowOf: Map<string, number>, families: Family[]) {
  const links = new Map<string, Set<string>>();
  people.forEach((_, id) => links.set(id, new Set()));
  const link = (a: string, b: string) => {
    if (a !== b && people.has(a) && people.has(b) && rowOf.get(a) === rowOf.get(b)) {
      links.get(a)!.add(b);
      links.get(b)!.add(a);
    }
  };
  people.forEach((p) => p.partnerIds.forEach((id) => link(p.id, id)));
  families.forEach((f) => f.parents.slice(1).forEach((id, i) => link(f.parents[i], id)));

  const unitOf = new Map<string, Unit>();
  const units: Unit[] = [];
  people.forEach((_, start) => {
    if (unitOf.has(start)) return;
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      links.get(group[i])!.forEach((id) => {
        if (!group.includes(id)) group.push(id);
      });
    }
    let members: string[];
    if (group.length === 2) {
      members = [...group].sort((a, b) => genderOrder(people.get(a)!) - genderOrder(people.get(b)!));
    } else {
      // Walk outwards from the person with most partners so each partner sits beside them
      const hub = [...group].sort((a, b) => links.get(b)!.size - links.get(a)!.size)[0];
      members = [hub];
      const queue = [hub];
      let toLeft = true;
      while (queue.length) {
        const current = queue.shift()!;
        links.get(current)!.forEach((id) => {
          if (members.includes(id)) return;
          if (toLeft) members.unshift(id);
          else members.push(id);
          toLeft = !toLeft;
          queue.push(id);
        });
      }
    }
    const unit: Unit = { members, row: rowOf.get(start)!, x: 0 };
    units.push(unit);
    members.forEach((id) => unitOf.set(id, unit));
  });
  return { units, unitOf };
}

const genderOrder = (p: TreePerson) => (p.gender === "MALE" ? 0 : p.gender === "FEMALE" ? 2 : 1);

/** Rounded elbow: down from (x1,y1), across at busY, down to (x2,y2). */
function elbow(x1: number, y1: number, busY: number, x2: number, y2: number): string {
  if (Math.abs(x1 - x2) < 1) return `M ${x1} ${y1} V ${y2}`;
  const dir = x2 > x1 ? 1 : -1;
  const r = Math.min(10, Math.abs(x2 - x1) / 2, Math.abs(y2 - busY), Math.abs(busY - y1));
  return (
    `M ${x1} ${y1} V ${busY - r} Q ${x1} ${busY} ${x1 + dir * r} ${busY} ` +
    `H ${x2 - dir * r} Q ${x2} ${busY} ${x2} ${busY + r} V ${y2}`
  );
}

export function layoutFamilyTree(input: TreePerson[], focusId?: string): TreeLayout {
  const people = new Map(input.map((p) => [p.id, p]));
  if (people.size === 0) {
    return { cards: [], families: [], couples: [], claims: [], width: 0, height: 0 };
  }
  const { rowOf, rowCount } = computeRows(people, focusId);

  const familyMap = new Map<string, Family>();
  people.forEach((p) => {
    const parents = p.parentIds.filter((id) => people.has(id)).sort();
    if (parents.length === 0) return;
    const key = parents.join("|");
    if (!familyMap.has(key)) familyMap.set(key, { key, parents, children: [] });
    familyMap.get(key)!.children.push(p.id);
  });
  const families = Array.from(familyMap.values());
  families.forEach((f) =>
    f.children.sort((a, b) => birthOrder(people.get(a)!) - birthOrder(people.get(b)!))
  );

  const { units, unitOf } = buildUnits(people, rowOf, families);
  const familiesAbove = new Map<Unit, { family: Family; member: string }[]>();
  const familiesBelow = new Map<Unit, Family[]>();
  units.forEach((u) => {
    familiesAbove.set(u, []);
    familiesBelow.set(u, []);
  });
  families.forEach((f) => {
    f.children.forEach((id) => familiesAbove.get(unitOf.get(id)!)!.push({ family: f, member: id }));
    new Set(f.parents.map((id) => unitOf.get(id)!)).forEach((u) => familiesBelow.get(u)!.push(f));
  });

  // --- Starting order: walk each family line from its oldest ancestors, the focused person's first
  const rows: Unit[][] = Array.from({ length: rowCount }, () => []);
  const placed = new Set<Unit>();
  const climbed = new Set<Unit>();
  const place = (u: Unit) => {
    if (placed.has(u)) return;
    placed.add(u);
    rows[u.row].push(u);
    const children = familiesBelow.get(u)!.flatMap((f) => f.children.map((id) => unitOf.get(id)!));
    children.forEach(place);
    children.forEach(climb);
  };
  function climb(u: Unit) {
    if (climbed.has(u)) return;
    climbed.add(u);
    const parentUnits = familiesAbove.get(u)!.flatMap(({ family }) => family.parents.map((id) => unitOf.get(id)!));
    parentUnits.forEach(climb);
    if (parentUnits.length === 0) place(u);
  }
  const focusUnit = focusId ? unitOf.get(focusId) : undefined;
  if (focusUnit) climb(focusUnit);
  units.forEach((u) => {
    climb(u);
    place(u);
  });

  // --- Horizontal positions
  const center = (id: string) => unitOf.get(id)!.x + memberOffset(unitOf.get(id)!, id);
  const middle = (ids: string[]) => ids.reduce((sum, id) => sum + center(id), 0) / ids.length;
  const wantedFromParents = (u: Unit) =>
    familiesAbove.get(u)!.map(({ family, member }) => middle(family.parents) - memberOffset(u, member));
  const wantedFromChildren = (u: Unit) =>
    familiesBelow.get(u)!.map((f) => {
      const own = f.parents.filter((id) => unitOf.get(id) === u);
      const anchor = own.reduce((sum, id) => sum + memberOffset(u, id), 0) / own.length;
      return (center(f.children[0]) + center(f.children[f.children.length - 1])) / 2 - anchor;
    });
  const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const shareParents = (a: Unit, b: Unit) =>
    familiesAbove.get(a)!.some((x) => familiesAbove.get(b)!.some((y) => x.family === y.family));

  const settleRow = (row: Unit[], pull: (u: Unit) => number[]) => {
    const wanted: number[] = [];
    const weights: number[] = [];
    row.forEach((u) => {
      const pulls = pull(u);
      wanted.push(pulls.length ? average(pulls) : u.x);
      weights.push(pulls.length || 0.02);
    });
    const distances = row
      .slice(1)
      .map(
        (u, i) =>
          (unitWidth(row[i]) + unitWidth(u)) / 2 + (shareParents(row[i], u) ? SIBLING_GAP : FAMILY_GAP)
      );
    spread(wanted, weights, distances).forEach((x, i) => (row[i].x = x));
  };
  const settle = (passes: number) => {
    rows.forEach((row) => {
      let x = 0;
      row.forEach((u) => {
        u.x = x + unitWidth(u) / 2;
        x += unitWidth(u) + FAMILY_GAP;
      });
    });
    for (let i = 0; i < passes; i++) {
      rows.forEach((row) => settleRow(row, wantedFromParents));
      for (let r = rows.length - 1; r >= 0; r--) {
        settleRow(rows[r], (u) => [...wantedFromChildren(u), ...(i < passes - 1 ? wantedFromParents(u) : [])]);
      }
    }
  };

  const crossings = () => {
    let count = 0;
    const links = families.flatMap((f) =>
      f.children.map((id) => ({ row: rowOf.get(id)!, from: middle(f.parents), to: center(id), key: f.key }))
    );
    for (let i = 0; i < links.length; i++) {
      for (let j = i + 1; j < links.length; j++) {
        const a = links[i];
        const b = links[j];
        if (a.row === b.row && a.key !== b.key && (a.from - b.from) * (a.to - b.to) < 0) count++;
      }
    }
    return count;
  };
  const totalSpan = () =>
    families.reduce(
      (sum, f) => sum + f.children.reduce((s, id) => s + Math.abs(center(id) - middle(f.parents)), 0),
      0
    );

  const turnCouples = () => {
    units.forEach((u) => {
      if (u.members.length !== 2) return;
      const [left, right] = u.members.map((id) => familiesAbove.get(u)!.find((a) => a.member === id));
      if (left && right && middle(left.family.parents) > middle(right.family.parents)) u.members.reverse();
    });
  };

  const passes = people.size > 250 ? 4 : 10;
  settle(passes);
  turnCouples();
  settle(passes);
  let best = { score: Infinity, order: rows.map((r) => [...r]), members: units.map((u) => [...u.members]) };
  const remember = () => {
    const score = crossings() * 100000 + totalSpan();
    if (score < best.score) {
      best = { score, order: rows.map((r) => [...r]), members: units.map((u) => [...u.members]) };
    }
  };
  remember();
  for (let attempt = 0; attempt < (people.size > 250 ? 3 : 8); attempt++) {
    const downwards = attempt % 2 === 0;
    rows.forEach((row) => {
      const wish = new Map(
        row.map((u) => {
          // Compare parent and child centres, not card edges, so siblings tie and keep birth order
          const pulls = downwards
            ? familiesAbove.get(u)!.map(({ family }) => middle(family.parents))
            : familiesBelow.get(u)!.map((f) => middle(f.children));
          return [u, pulls.length ? average(pulls) : u.x] as const;
        })
      );
      row.sort((a, b) => wish.get(a)! - wish.get(b)!);
    });
    settle(passes);
    turnCouples();
    settle(passes);
    remember();
  }
  best.order.forEach((order, i) => (rows[i] = order));
  units.forEach((u, i) => (u.members = best.members[i]));
  settle(passes);

  const minX = Math.min(...units.map((u) => u.x - unitWidth(u) / 2));
  units.forEach((u) => (u.x += PADDING - minX));
  const width = Math.max(...units.map((u) => u.x + unitWidth(u) / 2)) + PADDING;

  // --- Each family gets its own horizontal lane where sibling lines would overlap
  const laneOf = new Map<Family, number>();
  const lanesInRow: number[] = rows.map(() => 1);
  const lineRow = (f: Family) => Math.max(...f.parents.map((id) => rowOf.get(id)!));
  rows.forEach((_, r) => {
    const lanes: { from: number; to: number }[][] = [];
    families
      .filter((f) => lineRow(f) === r)
      .map((f) => {
        const xs = [middle(f.parents), ...f.children.map(center)];
        if (!sideBySide(f)) xs.push(...f.parents.map(center));
        return { f, from: Math.min(...xs) - 12, to: Math.max(...xs) + 12 };
      })
      .sort((a, b) => a.from - b.from)
      .forEach(({ f, from, to }) => {
        let lane = lanes.findIndex((taken) => taken.every((t) => to < t.from || from > t.to));
        if (lane === -1) lane = lanes.push([]) - 1;
        lanes[lane].push({ from, to });
        laneOf.set(f, lane);
      });
    lanesInRow[r] = Math.max(1, lanes.length);
  });

  function sideBySide(f: Family): boolean {
    if (f.parents.length === 1) return true;
    const u = unitOf.get(f.parents[0])!;
    return (
      f.parents.length === 2 &&
      unitOf.get(f.parents[1]) === u &&
      Math.abs(u.members.indexOf(f.parents[0]) - u.members.indexOf(f.parents[1])) === 1
    );
  }

  const rowY: number[] = [];
  let y = PADDING;
  rows.forEach((_, r) => {
    rowY.push(y);
    y += CARD_H + ROW_GAP + (lanesInRow[r] - 1) * LANE_STEP;
  });
  const height = rowY[rowY.length - 1] + CARD_H + PADDING;
  const topOf = (id: string) => rowY[rowOf.get(id)!];

  const familyLines = families.map((f): FamilyLine => {
    const r = lineRow(f);
    const busY = rowY[r] + CARD_H + ROW_GAP / 2 + laneOf.get(f)! * LANE_STEP;
    const x = middle(f.parents);
    const adjacent = sideBySide(f);
    const startY = !adjacent
      ? busY
      : f.parents.length === 2
      ? rowY[r] + CARD_H / 2
      : rowY[r] + CARD_H;
    const trunk = adjacent
      ? `M ${x} ${startY} V ${busY}`
      : f.parents.map((id) => `M ${center(id)} ${topOf(id) + CARD_H} V ${busY} H ${x}`).join(" ");
    const branches: Record<string, string> = {};
    f.children.forEach((id) => {
      branches[id] = elbow(x, startY, busY, center(id), topOf(id));
    });
    return { key: f.key, parentIds: f.parents, childIds: f.children, trunk, branches };
  });

  const arc = (a: string, b: string) => {
    const [ax, bx] = [center(a), center(b)];
    const [ay, by] = [topOf(a), topOf(b)];
    const lift = Math.min(ay, by) - 26;
    return `M ${ax} ${ay} C ${ax} ${lift} ${bx} ${lift} ${bx} ${by}`;
  };
  const pairs = new Map<string, [string, string]>();
  const addPair = (a: string, b: string) => {
    if (people.has(a) && people.has(b)) pairs.set([a, b].sort().join("|"), [a, b]);
  };
  people.forEach((p) => p.partnerIds.forEach((id) => addPair(p.id, id)));
  families.forEach((f) => f.parents.length === 2 && addPair(f.parents[0], f.parents[1]));
  const couples = Array.from(pairs.entries()).map(([key, [a, b]]): CoupleLine => {
    const u = unitOf.get(a)!;
    const adjacent = u === unitOf.get(b) && Math.abs(u.members.indexOf(a) - u.members.indexOf(b)) === 1;
    if (!adjacent) return { key, a, b, path: arc(a, b), mark: null };
    const lineY = topOf(a) + CARD_H / 2;
    const left = Math.min(center(a), center(b)) + CARD_W / 2;
    return {
      key,
      a,
      b,
      path: `M ${left} ${lineY} H ${left + COUPLE_GAP}`,
      mark: { x: left + COUPLE_GAP / 2, y: lineY },
    };
  });

  const claimPairs = new Map<string, [string, string]>();
  people.forEach((p) =>
    p.siblingClaimIds.forEach((id) => people.has(id) && claimPairs.set([p.id, id].sort().join("|"), [p.id, id]))
  );

  return {
    cards: Array.from(people.keys()).map((id) => ({ id, x: center(id) - CARD_W / 2, y: topOf(id) })),
    families: familyLines,
    couples,
    claims: Array.from(claimPairs.entries()).map(([key, [a, b]]) => ({ key, path: arc(a, b) })),
    width,
    height,
  };
}

/** Parents, grandparents, their children, all descendants, and everyone's partners. */
export function closeFamilyIds(people: Map<string, TreePerson>, focusId: string): Set<string> {
  const ids = new Set<string>();
  const focus = people.get(focusId);
  if (!focus) return ids;
  const known = (list: string[]) => list.filter((id) => people.has(id));
  ids.add(focusId);

  const parents = known(focus.parentIds);
  const grandparents = parents.flatMap((id) => known(people.get(id)!.parentIds));
  [...parents, ...grandparents].forEach((id) => {
    ids.add(id);
    known(people.get(id)!.childIds).forEach((child) => ids.add(child));
  });
  known(focus.siblingClaimIds).forEach((id) => ids.add(id));

  const queue = [focusId];
  const seen = new Set(queue);
  while (queue.length) {
    for (const child of known(people.get(queue.shift()!)!.childIds)) {
      if (seen.has(child)) continue;
      seen.add(child);
      ids.add(child);
      queue.push(child);
    }
  }
  Array.from(ids).forEach((id) => known(people.get(id)!.partnerIds).forEach((p) => ids.add(p)));
  return ids;
}
