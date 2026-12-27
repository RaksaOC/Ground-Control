/* The time machine: a slider over the last month. The whole desktop shows the moment you stop at. */
import { h, icon, live, gc, setPast, when, toast, oops, btn } from "../lib/core.js";
import type { PastEvent } from "../../models/record.js";
let el: HTMLDivElement | null,
  from: number | undefined,
  to: number,
  ev: PastEvent[] = [],
  at: number,
  range: HTMLInputElement,
  lab: HTMLElement,
  t: number,
  seq = 0;
const go = (s: number) => {
  at = Math.max(from!, Math.min(to, s));
  range.value = String(at);
  range.style.setProperty("--p", (100 * (at - from!)) / (to - from!) + "%");
  lab.textContent = when(at * 1000);
  clearTimeout(t);
  t = setTimeout(load, 60);
};
async function load() {
  const n = ++seq;
  try {
    const f = await gc.frame(at);
    if (n !== seq || !el) return;
    el.classList.toggle("gap", !f);
    if (f) setPast(f);
    else lab.textContent = when(at * 1000) + ", no readings";
  } catch (e) {
    oops(e);
  }
}
const jump = (d: number) => {
  const l = ev.map((e) => e.t),
    x = d > 0 ? l.find((v) => v > at + 59) : l.findLast((v) => v < at - 59);
  if (x) go(x);
  else toast(d > 0 ? "Nothing happened after this." : "Nothing happened before this.");
};
export function leave() {
  clearTimeout(t);
  seq++;
  el?.classList.add("bye");
  const x = el;
  setTimeout(() => x?.remove(), 200);
  el = null;
  document.documentElement.classList.remove("past");
  setPast(null);
}
export async function enter(when_?: number) {
  if (el) return when_ ? go(when_) : leave();
  to = Math.floor(Date.now() / 1000) - 60;
  await gc.sync().catch(() => {});
  const r = await gc.range(to - 31 * 86400, to).catch(() => null);
  from = r?.first;
  if (!from || to - from < 120) return toast("There's nothing to look back at yet. Readings are kept from now on.");
  ev = (await gc.events(from, to).catch(() => [])).filter((e) => e.kind === "bad" || e.kind === "deploy");
  range = h("input", {
    type: "range",
    min: String(from),
    max: String(to),
    step: "60",
    "aria-label": "Moment",
    oninput: () => go(+range.value),
  });
  lab = h("b");
  const ticks = h(
    "div",
    { class: "pticks" },
    ev.map((e) => h("i", { class: e.kind, title: e.title, style: { left: (100 * (e.t - from!)) / (to - from!) + "%" } })),
  );
  el = h(
    "div",
    {
      class: "pastbar glass",
      role: "group",
      "aria-label": "Time machine",
      onkeydown: (e) => {
        if (e.key === "Escape") leave();
      },
    },
    icon("past", 18),
    lab,
    btn("", () => jump(-1), { icon: "left", name: "Earlier event" }),
    h("div", { class: "prange" }, ticks, range),
    btn("", () => jump(1), { icon: "right", name: "Later event" }),
    btn("Now", leave, { kind: "primary" }),
  );
  document.getElementById("over")!.append(el);
  document.documentElement.classList.add("past");
  go(when_ || to - 3600);
  range.focus();
}
live.on("leave", leave);
live.on("conn", (c) => {
  if (c.state === "none" && el) leave();
});
