import type { Tick } from "../../models/live.js";
import type { Chart, ChartOptions } from "../models/ui.js";
import { fill, h } from "./dom.js";

/* ---------- a chart over time, with a line that follows the mouse ---------- */
export function chart<T extends { at: number } = Tick>({ title, series, max, fmt, height = 120 }: ChartOptions<T>): Chart<T> {
  const NS = "http://www.w3.org/2000/svg",
    mk = (t: string, a: Record<string, string | number>) => {
      const e = document.createElementNS(NS, t);
      for (const k in a) e.setAttribute(k, a[k]);
      return e;
    };
  const W = 600,
    H = height,
    svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", role: "img", "aria-label": title }),
    tip = h("div", { class: "ctip", hidden: true }),
    rule = h("i", { class: "crule", hidden: true });
  for (const y of [0, 0.5, 1]) svg.append(mk("line", { x1: 0, x2: W, y1: 1 + y * (H - 2), y2: 1 + y * (H - 2), class: "grid" }));
  const ps = series.map((s, i) => {
    const a = series.length === 1 ? mk("path", { class: "area s" + i }) : null,
      l = mk("path", { class: "line s" + i });
    if (a) svg.append(a);
    svg.append(l);
    return [a, l] as const;
  });
  const top = h("span", { class: "cmax" }),
    now = h("b"),
    box = h("div", { class: "cbox", style: { height: H + "px" } }, svg, top, rule, tip);
  let data: T[] = [],
    m = 1;
  const el = h(
    "section",
    { class: "card chart" },
    h(
      "header",
      h("h4", title),
      series.length > 1
        ? h(
            "span",
            { class: "leg" },
            series.map((s, i) => h("span", h("i", { class: "s" + i }), s.name, h("b"))),
          )
        : now,
    ),
    box,
  );
  box.addEventListener("pointermove", (e) => {
    if (data.length < 2) return;
    const r = box.getBoundingClientRect(),
      f = (e.clientX - r.left) / r.width,
      i = Math.max(0, Math.min(data.length - 1, Math.round(f * (data.length - 1)))),
      x = i / (data.length - 1);
    rule.hidden = tip.hidden = false;
    rule.style.left = x * 100 + "%";
    fill(
      tip,
      h("small", new Date(data[i].at * 1000).toLocaleTimeString()),
      series.map((s) => h("div", series.length > 1 ? s.name + " " : "", h("b", fmt(s.get(data[i]))))),
    );
    tip.style.left = `clamp(0px, calc(${x * 100}% - ${tip.offsetWidth / 2}px), calc(100% - ${tip.offsetWidth}px))`;
  });
  box.addEventListener("pointerleave", () => {
    rule.hidden = tip.hidden = true;
  });
  return {
    el,
    set(d) {
      data = d.length > 400 ? d.filter((_, i) => (d.length - 1 - i) % Math.ceil(d.length / 400) === 0) : d;
      if (!data.length) return;
      m = max || Math.max(1, ...data.flatMap((x) => series.map((s) => s.get(x)))) * 1.1;
      top.textContent = fmt(m);
      series.forEach((s, i) => {
        const pt = data.map(
            (x, n) =>
              `${(data.length < 2 ? W : (n / (data.length - 1)) * W).toFixed(1)},${(1 + (1 - Math.min(1, s.get(x) / m)) * (H - 2)).toFixed(1)}`,
          ),
          l = "M" + pt.join("L");
        ps[i][1].setAttribute("d", l);
        ps[i][0]?.setAttribute("d", l + `L${W},${H}L0,${H}Z`);
      });
      const last = data.at(-1)!;
      if (series.length > 1) el.querySelectorAll(".leg b").forEach((b, i) => (b.textContent = fmt(series[i].get(last))));
      else now.textContent = fmt(series[0].get(last));
    },
  };
}
