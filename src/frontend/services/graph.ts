/* Where everything goes on the map, worked out without the page so the tests can run it.
   Things that are connected stay together as one island. In an island what uses something is left of it, and databases are last.
   Long columns stand in two staggered rows, so a line from the back row passes between the cards of the front one. */
export type Edge = readonly [from: string, to: string, ...unknown[]];
/** A card: its corner, and the left and right edge of its column. */
export interface MapNode {
  x: number;
  y: number;
  l?: number;
  r?: number;
  col?: number;
}
interface Placed extends MapNode {
  l: number;
  r: number;
  col: number;
}
interface Island {
  nodes: Map<string, Placed>;
  w: number;
  h: number;
}
interface Pass {
  x: number;
  y: number;
  g: number[];
}
interface Line {
  a: string;
  b: string;
  d: string;
  via?: number[][];
}
export const NODE = { w: 204, h: 46 };
const GAPX = 96,
  PITCH = 62,
  SUB = 26,
  LONG = 6,
  ISLAND = 64;
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

/* Columns by how deep something sits. Things that use each other share a column. */
export function columns(names: string[], edges: readonly Edge[], leaf: (name: string) => boolean = () => false): string[][] {
  const next = new Map(names.map((n) => [n, [] as string[]])),
    prev = new Map(names.map((n) => [n, [] as string[]]));
  for (const [a, b] of edges) {
    next.get(a)!.push(b);
    prev.get(b)!.push(a);
  }
  const reach = new Map(
    names.map((n) => {
      const s = new Set<string>(),
        q = [n];
      while (q.length)
        for (const m of next.get(q.pop()!)!)
          if (!s.has(m)) {
            s.add(m);
            q.push(m);
          }
      return [n, s];
    }),
  );
  const team = new Map(names.map((n) => [n, names.filter((m) => m === n || (reach.get(n)!.has(m) && reach.get(m)!.has(n)))])),
    memo = new Map<string, number>(),
    end = (n: string) => leaf(n) && !next.get(n)!.length,
    spot = new Map<string, number>();
  const depth = (n: string): number => {
    const t = team.get(n)!,
      k = t[0];
    if (!memo.has(k))
      memo.set(
        k,
        Math.max(
          0,
          ...t
            .flatMap((x) => prev.get(x)!)
            .filter((u) => !t.includes(u))
            .map((u) => depth(u) + 1),
        ),
      );
    return memo.get(k)!;
  };
  const deep = Math.max(0, ...names.filter((n) => !end(n)).map((n) => depth(n) + 1)); // each one then moves up next to what it uses, so lines stay short
  const col = (n: string): number => {
    if (end(n)) return deep;
    const t = team.get(n)!,
      k = t[0];
    if (!spot.has(k)) {
      const x = t
        .flatMap((y) => next.get(y)!)
        .filter((u) => !t.includes(u))
        .map(col);
      spot.set(k, x.length ? Math.min(...x) - 1 : depth(n));
    }
    return spot.get(k)!;
  };
  const cols: string[][] = [];
  for (const n of names) (cols[col(n)] ||= []).push(n);
  return Array.from(cols, (c) => c || []).filter((c) => c.length);
}
const islands = (names: string[], edges: readonly Edge[]) => {
  const by = new Map(names.map((n) => [n, [] as string[]])),
    seen = new Set<string>(),
    out: string[][] = [];
  for (const [a, b] of edges) {
    by.get(a)!.push(b);
    by.get(b)!.push(a);
  }
  for (const n of names)
    if (!seen.has(n)) {
      const l: string[] = [],
        q = [n];
      seen.add(n);
      while (q.length) {
        const x = q.pop()!;
        l.push(x);
        for (const m of by.get(x)!)
          if (!seen.has(m)) {
            seen.add(m);
            q.push(m);
          }
      }
      out.push(names.filter((x) => l.includes(x)));
    }
  return out;
};

function island(names: string[], edges: readonly Edge[], leaf?: (name: string) => boolean): Island {
  const cols = columns(names, edges, leaf),
    at = new Map(cols.flatMap((c, i) => c.map((n) => [n, i]))),
    y = new Map<string, number>(),
    near = (n: string, d: number) =>
      edges
        .flatMap(([a, b]) => (a === n && b !== n ? [b] : b === n && a !== n ? [a] : []))
        .filter((m) => at.get(m) !== at.get(n) && (!d || Math.sign(at.get(m)! - at.get(n)!) === d));
  const step = cols.map((c) => (c.length > LONG ? PITCH / 2 : PITCH));
  cols.forEach((c, i) => c.forEach((n, k) => y.set(n, (k - (c.length - 1) / 2) * step[i])));
  /* Order each column by its neighbours, then let every card move towards them as far as the others allow. */
  for (let r = 0; r < 10; r++)
    for (const [i, c] of r % 2 ? [...cols.entries()].reverse() : cols.entries()) {
      const want = new Map(
        c.map((n) => {
          const l = near(n, r < 6 ? (r % 2 ? 1 : -1) : 0);
          return [n, l.length ? mean(l.map((m) => y.get(m)!)) : y.get(n)!];
        }),
      );
      c.sort((a, b) => want.get(a)! - want.get(b)! || (a < b ? -1 : 1));
      let last = -1e9;
      const got = c.map((n) => (last = Math.max(want.get(n)!, last + step[i]))),
        off = mean(c.map((n, k) => want.get(n)! - got[k]));
      c.forEach((n, k) => y.set(n, got[k] + off));
      if (step[i] < PITCH) c.forEach((n, k) => y.set(n, mean(got) + off + (k - (c.length - 1) / 2) * step[i])); // two rows need an even beat to keep the gaps open
    }
  const nodes = new Map<string, Placed>();
  let x = 0;
  cols.forEach((c, i) => {
    const two = step[i] < PITCH,
      w = two ? NODE.w * 2 + SUB : NODE.w;
    c.forEach((n, k) => nodes.set(n, { x: x + (two && k % 2 ? NODE.w + SUB : 0), y: y.get(n)!, l: x, r: x + w, col: i }));
    x += w + GAPX;
  });
  const top = Math.min(...[...nodes.values()].map((o) => o.y));
  for (const o of nodes.values()) o.y -= top;
  return { nodes, w: x - GAPX, h: Math.max(...[...nodes.values()].map((o) => o.y)) + NODE.h };
}

/* { nodes: name -> {x, y}, lines: [{a, b, d}], w, h, alone: y of the row of loners or null }. `shape` is the width to height of the view. */
export function graph(
  names: string[],
  edges: readonly Edge[],
  { leaf, shape = 1.6 }: { leaf?: (name: string) => boolean; shape?: number } = {},
) {
  const used = new Set<unknown>(edges.flat()),
    l = islands(
      names.filter((n) => used.has(n)),
      edges,
    )
      .map((n) =>
        island(
          n,
          edges.filter(([a]) => n.includes(a)),
          leaf,
        ),
      )
      .sort((a, b) => b.w * b.h - a.w * a.h),
    area = l.reduce((s, i) => s + (i.w + ISLAND) * (i.h + ISLAND), 0),
    W = Math.max(...l.map((i) => i.w), Math.sqrt(area * shape), 700);
  const nodes = new Map<string, MapNode>();
  let x = 0,
    y = 0,
    tall = 0,
    wide = 0;
  for (const i of l) {
    if (x && x + i.w > W) {
      x = 0;
      y += tall + ISLAND;
      tall = 0;
    }
    for (const [n, o] of i.nodes) nodes.set(n, { ...o, x: o.x + x, l: o.l + x, r: o.r + x, y: o.y + y });
    x += i.w + ISLAND * 1.4;
    wide = Math.max(wide, x - ISLAND * 1.4);
    tall = Math.max(tall, i.h);
  }
  y += tall;
  const rest = names.filter((n) => !used.has(n));
  let alone: number | null = null;
  if (rest.length) {
    alone = l.length ? y + ISLAND : 0;
    const per = Math.max(3, Math.floor((Math.max(wide, l.length ? 0 : 900) + 14) / (NODE.w + 14)));
    rest.forEach((n, i) => nodes.set(n, { x: (i % per) * (NODE.w + 14), y: alone! + 30 + Math.floor(i / per) * (NODE.h + 12) }));
    wide = Math.max(wide, Math.min(per, rest.length) * (NODE.w + 14) - 14);
    y = alone + 30 + Math.ceil(rest.length / per) * (NODE.h + 12) - 12;
  }
  const port = (n: string, m: string, list: string[]) => {
      const s = [...list].sort((a, b) => nodes.get(a)!.y - nodes.get(b)!.y),
        i = s.indexOf(m),
        g = Math.min(8, (NODE.h - 18) / Math.max(1, s.length - 1));
      return nodes.get(n)!.y + NODE.h / 2 + (i - (s.length - 1) / 2) * g;
    },
    r1 = (v: number) => +v.toFixed(1);
  /* A line goes level past each row of cards, through the gap nearest to where it's heading. Lines in one gap keep a little apart. */
  const home = new Map(l.flatMap((o, k) => [...o.nodes.keys()].map((n): [string, number] => [n, k]))),
    rows = new Map<string, { k: string; i: number; x: number; ys: number[] }>(),
    wants = new Map<string, Pass[]>();
  for (const [n, o] of nodes)
    if (home.has(n)) {
      const k = home.get(n) + ":" + o.x;
      if (!rows.has(k)) rows.set(k, { k, i: home.get(n)!, x: o.x, ys: [] });
      rows.get(k)!.ys.push(o.y);
    }
  const free = (r: { ys: number[] }) => {
      const y = r.ys.sort((a, b) => a - b),
        g = [[-1e6, y[0] - 7]];
      y.forEach((v, i) => {
        const a = v + NODE.h + 4,
          b = i + 1 < y.length ? y[i + 1] - 4 : 1e6;
        if (b > a) g.push([a, b]);
      });
      return g;
    },
    near = ([a, b]: number[], y: number) => Math.max(a, Math.min(b, y));
  const plan = edges.map(([a, b]) => {
    const A = nodes.get(a) as Placed,
      B = nodes.get(b) as Placed,
      x1 = A.x + NODE.w,
      e = {
        a,
        b,
        A,
        B,
        x1,
        y1: port(
          a,
          b,
          edges.filter((o) => o[0] === a).map((o) => o[1]),
        ),
        y2: port(
          b,
          a,
          edges.filter((o) => o[1] === b).map((o) => o[0]),
        ),
        via: [] as Pass[],
      };
    if (B.l < A.r) return e;
    for (const r of [...rows.values()].filter((r) => r.i === home.get(a) && r.x >= x1 && r.x + NODE.w <= B.x).sort((p, q) => p.x - q.x)) {
      const y = r.x < A.r ? e.y1 : r.x >= B.l ? e.y2 : e.y1 + ((e.y2 - e.y1) * (r.x + NODE.w / 2 - x1)) / (B.x - x1),
        g = free(r).reduce((m, o) => (Math.abs(near(o, y) - y) < Math.abs(near(m, y) - y) ? o : m)),
        v = { x: r.x, y: near(g, y), g },
        k = r.k + ":" + g[0];
      e.via.push(v);
      wants.set(k, [...(wants.get(k) || []), v]);
    }
    return e;
  });
  for (const l of wants.values()) {
    const [lo, hi] = l[0].g,
      gap = Math.min(4, (hi - lo) / Math.max(1, l.length - 1));
    l.sort((a, b) => a.y - b.y);
    l.forEach((v, i) => i && (v.y = Math.max(v.y, l[i - 1].y + gap)));
    for (let i = l.length - 1, top = hi; i >= 0; i--, top -= gap) l[i].y = Math.min(l[i].y, top);
  }
  const bend = (x1: number, y1: number, x2: number, y2: number) => {
    const m = Math.min(90, (x2 - x1) / 2);
    return `C${r1(x1 + m)} ${r1(y1)} ${r1(x2 - m)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`;
  };
  const lines = plan.map(({ a, b, A, B, x1, y1, y2, via }): Line => {
    if (B.l < A.r) {
      const R = Math.max(A.r, B.r),
        m = 24 + Math.min(20, Math.abs(y1 - y2) / 8);
      return { a, b, d: `M${x1} ${r1(y1)}H${R}C${R + m} ${r1(y1)} ${R + m} ${r1(y2)} ${R} ${r1(y2)}H${B.x + NODE.w}` };
    } // they use each other
    let d = `M${x1} ${r1(y1)}`,
      x = x1,
      y = y1;
    for (const v of via) {
      d += bend(x, y, v.x, v.y) + `H${v.x + NODE.w}`;
      x = v.x + NODE.w;
      y = v.y;
    }
    return { a, b, d: d + bend(x, y, B.x, y2), via: via.map((v) => [v.x, v.y]) };
  });
  return { nodes, lines, w: wide, h: y, alone };
}
