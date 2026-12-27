import test from "node:test";
import assert from "node:assert/strict";
import { ZONE, LAYOUTS, fit, rest, step, shift, swell, place, SPAN, tidy } from "../frontend/services/plan.js";
import { graph, columns, NODE } from "../frontend/services/graph.js";
import type { Edge } from "../frontend/services/graph.js";
import type { DockFolder, Widget, Zone, ZoneName } from "../models/settings.js";
const area = (f: number[]) => f[2] * f[3],
  hit = (a: number[], b: number[]) =>
    a[0] < b[0] + b[2] - 1e-6 && b[0] < a[0] + a[2] - 1e-6 && a[1] < b[1] + b[3] - 1e-6 && b[1] < a[1] + a[3] - 1e-6;
test("every window layout fills the desktop once", () => {
  for (const l of LAYOUTS) {
    const z = l.map((k) => ZONE[k]);
    assert.ok(Math.abs(z.reduce((s, f) => s + area(f), 0) - 1) < 1e-6, l.join());
    z.forEach((a, i) => z.slice(i + 1).forEach((b) => assert.ok(!hit(a, b), l.join())));
  }
});
test("a window beside a resized one takes what is left", () => {
  assert.deepEqual(fit("r", [[0, 0, 0.625, 1]]), [0.625, 0, 0.375, 1]);
  assert.deepEqual(fit("l", []), ZONE.l);
  assert.deepEqual(rest("l", ZONE.l, []), ["r"]);
  assert.deepEqual(rest("full", ZONE.full, []), []);
});
test("keys walk through the zones and back out", () => {
  assert.equal(step(null, "left"), "l");
  assert.equal(step(null, "up"), "full");
  assert.ok(!step("full", "down") || ZONE[step("full", "down") as ZoneName]);
});
test("a shared edge moves both windows and stops at the smallest size", () => {
  const a: Zone = [0, 0, 0.5, 1],
    b: Zone = [0.5, 0, 0.5, 1],
    l = [a, b];
  const at = shift(l, 0, 0.5, 0.7, 0.2);
  assert.ok(Math.abs(at - 0.7) < 1e-9);
  assert.ok(Math.abs(l[0][2] - 0.7) < 1e-9 && Math.abs(l[1][0] - 0.7) < 1e-9 && Math.abs(l[1][2] - 0.3) < 1e-9);
  const end = shift(l, 0, at, 0.99, 0.2);
  assert.ok(l[1][2] >= 0.2 - 1e-9, String(end));
});
test("dock icons keep their order and what is under the pointer stays there", () => {
  const it = Array.from({ length: 12 }, (_, i) => ({ l: i * 56, w: 56 }));
  for (let x = 5; x < 660; x += 37) {
    const s = swell(it, x, 0.62, 120),
      k = Math.floor(x / 56);
    assert.equal(s.at.length, 12);
    assert.ok(s.at.every((a) => a.k >= 1 - 1e-9 && a.k <= 1.62 + 1e-9));
    assert.equal(s.at.reduce((m, a, i) => (a.k > s.at[m].k ? i : m), 0) === k || Math.abs(x - (k + 0.5) * 56) > 20, true);
  }
});
test("widgets never cover each other", () => {
  const l = [
      { s: "l", at: [0, 0] },
      { s: "m", at: [0, 0] },
      { s: "s", at: [1, 1] },
      { s: "m", at: [3, 0] },
    ] as Widget[],
    p = place(l, 6, 4),
    box = p.map((at, i) => at && [at[0], at[1], ...SPAN[l[i].s]]).filter((b) => b !== null);
  assert.equal(box.length, 4);
  box.forEach((a, i) => {
    assert.ok(a[0] + a[2] <= 6 && a[1] + a[3] <= 4);
    box.slice(i + 1).forEach((b) => assert.ok(!hit(a, b)));
  });
  assert.equal(place([{ s: "l", at: [0, 0] }] as Widget[], 1, 1)[0], null);
});
test("a dock from an older version still has every app", () => {
  const all = ["a", "b", "c", "d"],
    t = tidy(["b", "zzz", { name: "F", apps: ["c", "gone"] }, "|"], all),
    flat = t.flatMap((i) => ((i as DockFolder).apps ? (i as DockFolder).apps : i === "|" ? [] : [i as string]));
  assert.deepEqual([...flat].sort(), all);
});
const big = (): [string[], Edge[]] => {
  const n: string[] = [],
    e: Edge[] = [];
  for (let i = 0; i < 40; i++) n.push("app" + i);
  for (const d of ["pg", "redis", "mongo", "proxy"]) n.push(d);
  for (let i = 0; i < 26; i++) {
    e.push(["app" + i, ["pg", "redis", "mongo"][i % 3]]);
    if (i % 4 === 0) e.push(["app" + i, "app" + (i + 1)]);
    if (i % 9 === 0) e.push(["proxy", "app" + i]);
  }
  e.push(["app30", "app31"], ["app31", "app30"]);
  return [n, e];
};
test("cards on the map never overlap and everything is there", () => {
  const [n, e] = big(),
    g = graph(n, e, { leaf: (x) => /pg|redis|mongo/.test(x) }),
    l = [...g.nodes.values()].map((o) => [o.x, o.y, NODE.w, NODE.h]);
  assert.equal(l.length, n.length);
  assert.equal(g.lines.length, e.length);
  l.forEach((a, i) => {
    assert.ok(a[0] >= 0 && a[1] >= -1e-6 && a[0] + a[2] <= g.w + 1e-6 && a[1] + a[3] <= g.h + 1e-6);
    l.slice(i + 1).forEach((b) => assert.ok(!hit(a, b)));
  });
});
test("map lines pass between the cards, not behind them", () => {
  const [n, e] = big(),
    g = graph(n, e, { leaf: (x) => /pg|redis|mongo/.test(x) }),
    l = [...g.nodes.values()];
  let seen = 0;
  for (const x of g.lines)
    for (const [vx, vy] of x.via || []) {
      seen++;
      assert.ok(!l.some((o) => Math.abs(o.x - vx) < 1 && vy > o.y && vy < o.y + NODE.h), x.a + " to " + x.b);
    }
  assert.ok(seen > 5);
});
test("what uses something is left of it, also when two use each other", () => {
  const c = columns(
      ["a", "b", "c", "db"],
      [
        ["a", "b"],
        ["b", "c"],
        ["c", "b"],
        ["c", "db"],
      ],
      (n) => n === "db",
    ),
    at = (n: string) => c.findIndex((x) => x.includes(n));
  assert.ok(at("a") < at("b") && at("b") === at("c") && at("c") < at("db"));
});
