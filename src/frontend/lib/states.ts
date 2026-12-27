/* What a window shows while something loads, when there is nothing, and when it failed. One look for every app.
   skel.*            grey bars in the shape of what is on its way
   empty(title, …)   nothing here
   fail(error, fn)   it couldn't be loaded, with a way to try again. It also tries by itself when the server is back
   gate(kind, …)     for live readings: the state to show until they're here, or null when they are */
import { btn, fill, h } from "./dom.js";
import { gc, live } from "./live.js";
import ART from "./figures.js";
import type { Child, ViewOptions } from "../models/ui.js";
const made: Record<string, Node> = {},
  figure = (n: "empty" | "offline") =>
    (made[n] ||= document.importNode(new DOMParser().parseFromString(ART[n], "image/svg+xml").documentElement, true)).cloneNode(true);
const px = (v: string | number) => (typeof v === "number" ? v + "px" : v),
  W = ["72%", "48%", "60%", "38%", "54%", "66%", "44%"],
  many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
export const bar = (w: string | number, t = 11, cls?: string) =>
  h("i", { class: "sk" + (cls ? " " + cls : ""), style: { width: px(w), height: px(t) } });
const wrap = (cls: string, ...k: Child[]) => h("div", { class: "skw " + cls, role: "status", "aria-label": "Loading" }, k);
const line = (i: number, end = 74) =>
  h("div", { class: "set" }, h("div", bar(W[i % 7], 12), bar(W[(i + 3) % 7], 9)), end > 0 && bar(end, 22));
export const skel = {
  bar,
  rows: (n = 7, end?: number) =>
    wrap(
      "",
      many(n, (i) => line(i, end)),
    ),
  nav: (n = 8) =>
    wrap(
      "nav-sk",
      many(n, (i) => h("div", bar(15, 15, "o"), bar(W[i % 7], 11))),
    ),
  cards: (n = 9) =>
    wrap(
      "appg",
      many(n, (i) =>
        h("div", { class: "ap" }, h("header", bar(W[(i + 2) % 7], 14), bar(58, 11)), bar(W[i % 7], 10), bar(W[(i + 4) % 7], 10)),
      ),
    ),
  stats: (n = 5) => many(n, (i) => h("div", { class: "card stat" }, bar(60, 10), bar(74, 22), bar(90, 10))),
  kv: (n = 6) =>
    wrap(
      "card kv",
      many(n, (i) => [bar(70, 11), bar(W[i % 7], 11)]),
    ),
  text: (n = 16) =>
    wrap(
      "txt",
      many(n, (i) => h("div", bar(14, 9), bar([34, 52, 46, 61, 28, 57, 40, 22][i % 8] + "%", 10, i % 4 ? "ind" : ""))),
    ),
  log: (n = 20) =>
    wrap(
      "txt",
      many(n, (i) => h("div", bar(58, 9), bar([64, 42, 78, 55, 70, 36, 60][i % 7] + "%", 9))),
    ),
  duo: (n = 9) =>
    wrap(
      "",
      many(n, (i) => h("div", { class: "duo" }, bar(W[i % 7], 11), bar(100 - i * 10 + "%", 7), bar(54, 11), bar(12, 12))),
    ),
  grid: (n = 12, c = 5) =>
    wrap(
      "gr",
      many(n, (r) =>
        h(
          "div",
          many(c, (i) => bar(W[(r + i * 2) % 7], 10)),
        ),
      ),
    ),
};
/* o: { text, go: [label, fn], small, art: "empty" | "offline" } */
export function view(title: string, o: ViewOptions = {}) {
  return h(
    "div",
    { class: "sv" + (o.small ? " small" : ""), role: o.alert ? "alert" : null },
    !o.small && h("div", { class: "art" }, figure(o.art || "empty")),
    h("b", title),
    o.text && h("p", o.text),
    o.go && btn(o.go[0], o.go[1], { kind: o.small ? "" : "primary" }),
  );
}
export const empty = (title: string, o?: ViewOptions) => view(title, o);
/* When the server itself can't be reached there is one thing to say, whatever the window was for. */
export const away = (o?: ViewOptions) =>
  live.conn.state === "none"
    ? view("No server yet", {
        text: "Add the server you want to look after.",
        go: ["Add a server", () => live.fire("welcome", "add")],
        ...o,
      })
    : view("Can't reach the server", {
        art: "offline",
        alert: true,
        text: live.conn.error || "Check your connection. It keeps trying by itself.",
        go: ["Try again", () => gc.retry()],
        ...o,
      });
export function fail(e: unknown, again?: () => unknown, o: ViewOptions = {}): HTMLElement {
  const el =
    !live.past && ["off", "none"].includes(live.conn.state)
      ? away(o)
      : view(o.title || "This couldn't be loaded", {
          art: "offline",
          alert: true,
          text: String((e as Error)?.message || e || ""),
          go: again && ["Try again", again],
          ...o,
        });
  const off =
    again &&
    live.on("conn", (c) => {
      if (!el.isConnected) off!();
      else if (c.state === "on") {
        off!();
        again();
      }
    });
  return el;
}
export const waits = (k: string) => (live.past || live.got.has(k) ? "" : ["off", "none"].includes(live.conn.state) ? "away" : "wait");
export const gate = (k: string, sk: () => Child, o?: ViewOptions): Child =>
  (({ wait: sk, away: () => away(o) }) as Record<string, () => Child>)[waits(k)]?.() || null;
/* Fills an element: bars first, then what came back, or what went wrong. `stale` tells an answer that comes too late to stay away. */
export async function load<T>(
  el: HTMLElement & { n_?: number },
  sk: () => Child,
  get: () => T | Promise<T>,
  show: (result: T) => unknown,
  { stale, title }: { stale?: () => unknown; title?: string } = {},
): Promise<void> {
  const n = (el.n_ = (el.n_ || 0) + 1),
    old = () => el.n_ !== n || stale?.();
  fill(el, sk());
  try {
    const r = await get();
    if (!old()) show(r);
  } catch (e) {
    if (!old()) el.replaceChildren(fail(e, () => load(el, sk, get, show, { stale, title }), { title }));
  }
}
