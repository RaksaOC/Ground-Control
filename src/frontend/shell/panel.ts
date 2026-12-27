/* The panel under the Mac's menu bar icon: how it's going, what's wrong, and a quick restart. */
import { h, icon, fill, live, gc, ctr, act, sure, btn, finder } from "../lib/core.js";
import { troubles, broken, nice } from "../services/brain.js";
import { LOOKS } from "../lib/look.js";
import type { Container } from "../../models/live.js";
const root = document.documentElement,
  mq = matchMedia("(prefers-color-scheme: dark)"),
  el = document.getElementById("mini");
let q = "";
const paint = async () => {
  const s = (live.settings = await gc.settings());
  root.dataset.look = (LOOKS.find((x) => x.id === s.look) || LOOKS[0]).id;
  root.dataset.theme = (s.mode === "auto" ? mq.matches : s.mode !== "light") ? "dark" : "light";
};
const rings = h("div", { class: "rings" }),
  bad = h("div", { class: "wl" }),
  hd = h("header"),
  find = finder((v) => {
    q = v.toLowerCase();
    list();
  }, "Find a container"),
  rows = h("div", { class: "mrows" });
fill(
  el!,
  hd,
  rings,
  bad,
  find,
  rows,
  h(
    "footer",
    btn("Open Ground Control", () => gc.go(), { kind: "primary" }),
    btn("Ask", () => gc.go(["ask"]), { icon: "spark" }),
    btn("", () => gc.go(["terminal"]), { icon: "term", name: "Terminal" }),
  ),
);
const ring = (n: string, p: number) => {
  const r = h("div", { class: "ring" }, h("div", h("b", Math.round(p) + "%")));
  r.style.setProperty("--p", p);
  r.dataset.l = p > 92 ? "bad" : p > 80 ? "warn" : "";
  return h("div", { class: "rw" }, r, h("span", n));
};
const restart = async (c: Container, b: HTMLButtonElement) => {
  if (ctr.key(c) && !(await sure("Restart it?", "Every website on the server goes offline for a moment.", "Restart"))) return;
  act(
    "container.act",
    { id: c.name, act: c.state === "running" ? "restart" : "start" },
    nice(c.name) + (c.state === "running" ? " restarted" : " started"),
    b,
  );
};
let sig: string;
const list = () => {
  const l = live.ctr
      .filter((c) => (c.state === "running" || broken(c)) && c.name.toLowerCase().includes(q))
      .sort((a, b) => +broken(b) - +broken(a) || a.name.localeCompare(b.name)),
    s = l.map((c) => c.name + c.state + c.status).join();
  if (s === sig) return;
  sig = s;
  fill(
    rows,
    l.map((c) => {
      const st = ctr.state(c),
        site = ctr.sites(c)[0],
        b: HTMLButtonElement = h(
          "button",
          {
            class: "ib",
            title: c.state === "running" ? "Restart" : "Start",
            "aria-label": (c.state === "running" ? "Restart " : "Start ") + c.name,
            onclick: () => restart(c, b),
          },
          icon(c.state === "running" ? "redo" : "play"),
        );
      return h(
        "div",
        { class: "mrow" },
        h("i", { class: "dot " + st[0], title: st[1] }),
        h("span", nice(c.name)),
        site &&
          h("button", { class: "ib", title: site, "aria-label": "Open " + site, onclick: () => gc.open("https://" + site) }, icon("globe")),
        b,
      );
    }),
  );
};
const draw = () => {
  const t = live.tick,
    l = troubles(),
    s = live.settings.servers?.find((x) => x.id === live.settings.current);
  fill(
    hd,
    h("i", { class: "dot " + (live.conn.state === "on" ? "ok" : live.conn.state === "connecting" ? "warn" : "bad") }),
    h("b", s?.name || "No server"),
    h("small", live.conn.state !== "on" ? "Not connected" : l.length ? "" : live.ctr.length ? "All good" : "Checking…"),
  );
  if (t)
    fill(
      rings,
      ring("Processor", t.cpu),
      ring("Memory", 100 * (1 - t.mem.avail / t.mem.total)),
      ring("Disk", (100 * t.disk.used) / (t.disk.used + t.disk.avail)),
    );
  fill(
    bad,
    l
      .slice(0, 4)
      .map((x) =>
        h(
          "button",
          { class: "wi", onclick: () => gc.go(["fix", { id: x.id }]) },
          h("i", { class: "dot " + x.level }),
          h("span", x.text, x.sub && h("small", x.sub)),
          icon("right", 13),
        ),
      ),
  );
  list();
};
await paint();
for (const k of ["tick", "ctr", "sys", "conn", "map"] as const) live.on(k, draw);
live.on("settings", paint);
live.on("shown", () => {
  find.input.value = q = "";
  draw();
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.blur();
});
draw();
