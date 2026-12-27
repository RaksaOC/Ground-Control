/* The sums behind the desktop: where windows snap, how the dock is ordered, how it grows, where widgets fit.
   Nothing here touches the page, so the tests can run it as it is. Places are parts of the desktop: [x, y, width, height]. */
import type { DockItem, Widget, WidgetSize, Zone, ZoneName } from "../../models/settings.js";
const T = 1 / 3,
  Q = 2 / 3;
export const ZONE: Record<ZoneName, Zone> = {
  full: [0, 0, 1, 1],
  l: [0, 0, 0.5, 1],
  r: [0.5, 0, 0.5, 1],
  tl: [0, 0, 0.5, 0.5],
  tr: [0.5, 0, 0.5, 0.5],
  bl: [0, 0.5, 0.5, 0.5],
  br: [0.5, 0.5, 0.5, 0.5],
  l3: [0, 0, T, 1],
  m3: [T, 0, T, 1],
  r3: [Q, 0, T, 1],
  l23: [0, 0, Q, 1],
  r23: [T, 0, Q, 1],
};
export const ZNAME: Record<ZoneName, string> = {
  full: "Fill the desktop",
  l: "Left half",
  r: "Right half",
  tl: "Top left",
  tr: "Top right",
  bl: "Bottom left",
  br: "Bottom right",
  l3: "Left third",
  m3: "Middle third",
  r3: "Right third",
  l23: "Left two thirds",
  r23: "Right two thirds",
};
export const LAYOUTS: ZoneName[][] = [
  ["l", "r"],
  ["l23", "r3"],
  ["l3", "r23"],
  ["l3", "m3", "r3"],
  ["l", "tr", "br"],
  ["tl", "tr", "bl", "br"],
];
const E = 0.004,
  same = (a: number, b: number) => Math.abs(a - b) < E,
  hits = (a: Zone, b: Zone) => a[0] < b[0] + b[2] - E && b[0] < a[0] + a[2] - E && a[1] < b[1] + b[3] - E && b[1] < a[1] + a[3] - E;

/* A half takes what's left beside a window that is already there, instead of covering it. */
export function fit(k: ZoneName, others: Zone[]): Zone {
  if (k === "l") {
    const o = others.find((f) => same(f[0] + f[2], 1) && same(f[3], 1) && f[0] > 0.2 && f[0] < 0.8);
    if (o) return [0, 0, o[0], 1];
  }
  if (k === "r") {
    const o = others.find((f) => same(f[0], 0) && same(f[3], 1) && f[2] > 0.2 && f[2] < 0.8);
    if (o) return [o[2], 0, 1 - o[2], 1];
  }
  return ZONE[k];
}
/* What is still free beside a window that just snapped: the zones to suggest other windows for. */
export function rest(k: ZoneName, f: Zone, others: Zone[], layout?: ZoneName[]): ZoneName[] {
  const l = layout ? [layout] : LAYOUTS.filter((x) => x.includes(k));
  if (!layout && !same(f[2], ZONE[k][2])) return []; // it filled an odd gap, so nothing is left
  for (const x of l) {
    const free = x.filter((z) => z !== k && !others.some((o) => hits(o, ZONE[z])));
    if (free.length) return free;
  }
  return [];
}
/* Control+Option+arrow moves a window from zone to zone. */
const STEP: Record<"left" | "right" | "up" | "down", Partial<Record<ZoneName, ZoneName>>> = {
  left: { l: "l3", l3: "l23", l23: "l", tr: "tl", br: "bl", r3: "m3", m3: "l3" },
  right: { r: "r3", r3: "r23", r23: "r", tl: "tr", bl: "br", l3: "m3", m3: "r3" },
  up: { l: "tl", r: "tr", bl: "l", br: "r" },
  down: { l: "bl", r: "br", tl: "l", tr: "r" },
};
export const step = (k: ZoneName | null | undefined, dir: "left" | "right" | "up" | "down") =>
  STEP[dir][k as ZoneName] || ({ left: "l", right: "r", up: "full", down: null } as const)[dir];

/* Windows that share an edge move together. `line` is the edge's place, `axis` 0 for left to right and 1 for top to bottom. */
export const joined = (all: Zone[], axis: number, line: number) =>
  all.filter((f) => same(f[axis], line) || same(f[axis] + f[axis + 2], line));
export function shift(all: Zone[], axis: number, line: number, to: number, min: number) {
  const m = joined(all, axis, line);
  let lo = 0,
    hi = 1;
  for (const f of m) same(f[axis], line) ? (hi = Math.min(hi, f[axis] + f[axis + 2] - min)) : (lo = Math.max(lo, f[axis] + min));
  if (lo > hi) return line;
  const at = Math.max(lo, Math.min(hi, to));
  for (const f of m)
    if (same(f[axis], line)) {
      f[axis + 2] += f[axis] - at;
      f[axis] = at;
    } else f[axis + 2] = at - f[axis];
  return at;
}

/* ---------- dock ---------- */
/* An item is an app's id, "|" for a gap, or a folder { name, apps }. Apps that are missing come back at the end, so an update can add some. */
export function tidy(items: unknown, all: string[]): DockItem[] {
  const seen = new Set<string>(),
    ok = (a: unknown): a is string => typeof a === "string" && all.includes(a) && !seen.has(a) && !!seen.add(a),
    out: DockItem[] = [];
  for (const i of Array.isArray(items) ? items : []) {
    if (i === "|") {
      if (out.length && out.at(-1) !== "|") out.push("|");
    } else if (i && Array.isArray(i.apps)) {
      const apps = i.apps.filter(ok);
      if (apps.length > 1) out.push({ name: String(i.name || "Folder").slice(0, 40), apps });
      else if (apps.length) out.push(apps[0]);
    } else if (ok(i)) out.push(i);
  }
  for (const a of all) if (ok(a)) out.push(a);
  while (out.at(-1) === "|") out.pop();
  return out;
}
/* How big each icon is and where it sits with the pointer at x. What was under the pointer stays under it.
   items: [{ l, w, fix }] at rest. Gives [{ k, dx }], and the bar's own left and width. */
export function swell(items: { l: number; w: number; fix?: boolean }[], x: number, amp: number, reach: number) {
  const k = items.map((i) => {
    const d = Math.abs(i.l + i.w / 2 - x) / reach;
    return i.fix || d >= 1 ? 1 : 1 + amp * Math.cos((d * Math.PI) / 2) ** 2;
  });
  let s = 0;
  const p = items.map((i, n) => {
      const v = s;
      s += i.w * k[n];
      return v;
    }),
    end = items.at(-1),
    X = Math.max(0, Math.min(end ? end.l + end.w : 0, x)),
    n = Math.max(
      0,
      items.findLastIndex((i) => i.l <= X),
    ),
    off = items.length ? X - p[n] - (X - items[n].l) * k[n] : 0;
  return { left: off, width: s, at: items.map((i, m) => ({ k: k[m], dx: p[m] + off + (i.w * k[m]) / 2 - i.l - i.w / 2 })) };
}

/* ---------- widgets ---------- */
/* The desktop as squares, counted from the top right. Each widget keeps its place if it can, else it takes the nearest free one. */
export const SPAN: Record<WidgetSize, [columns: number, rows: number]> = { s: [1, 1], m: [2, 1], l: [2, 2] };
export function place(list: Pick<Widget, "s" | "at">[], cols: number, rows: number): ([column: number, row: number] | null)[] {
  const used = new Set<string>(),
    free = (c: number, r: number, [w, h]: [number, number]) => {
      if (c < 0 || r < 0 || c + w > cols || r + h > rows) return false;
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (used.has(c + i + "," + (r + j))) return false;
      return true;
    };
  return list.map((o) => {
    const sz = SPAN[o.s] || SPAN.s,
      [c0, r0] = o.at || [0, 0];
    let best: [number, number] | null = null,
      d0 = 1e9;
    for (let c = 0; c + sz[0] <= cols; c++)
      for (let r = 0; r + sz[1] <= rows; r++) {
        const d = (c - c0) ** 2 * 1.01 + (r - r0) ** 2;
        if (d < d0 && free(c, r, sz)) {
          best = [c, r];
          d0 = d;
        }
      }
    if (best) for (let i = 0; i < sz[0]; i++) for (let j = 0; j < sz[1]; j++) used.add(best[0] + i + "," + (best[1] + j));
    return best;
  });
}
