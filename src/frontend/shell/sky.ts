/* The living wallpaper: every app is a moon. Bigger means more memory, brighter means busier, red means broken. Click one to open it. */
import { h, live } from "../lib/core.js";
import { broken, nice } from "../services/brain.js";
import { open, wins } from "./wm.js";
import type { Container } from "../../models/live.js";
const RINGS = [
    [980, 370, 4],
    [1200, 470, 7],
    [1430, 585, 8],
    [1660, 700, 9],
  ],
  CX = 1180,
  CY = 1020,
  TILT = (-14 * Math.PI) / 180,
  moons = new Map();
let box: HTMLDivElement,
  t0 = performance.now();
const has = () => ["living", "launch"].includes(live.settings.wall),
  on = () => has() && !document.hidden && !wins.some((w) => !w.min && w.max);
function place() {
  if (!on()) return;
  const W = innerWidth,
    H = innerHeight,
    k = Math.max(W / 1600, H / 1000),
    ox = (W - 1600 * k) / 2,
    oy = (H - 1000 * k) / 2,
    t = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : (performance.now() - t0) / 1000;
  const put = [];
  for (const m of moons.values()) {
    const [a, b] = RINGS[m.ring],
      f = m.bad ? 0.3 + 0.11 * (m.bad - 1) : (m.off + t / (900 + m.ring * 260)) % 1,
      th = Math.PI * (1.05 + f * 0.87),
      x = a * Math.cos(th),
      y = b * Math.sin(th),
      X = (CX + x * Math.cos(TILT) - y * Math.sin(TILT)) * k + ox,
      Y = (CY + x * Math.sin(TILT) + y * Math.cos(TILT)) * k + oy - 38;
    m.el.style.transform = `translate3d(${X.toFixed(2)}px,${Y.toFixed(2)}px,0)`;
    m.el.style.opacity = m.bad ? 1 : Math.max(0, Math.min(1, f * 25, (1 - f) * 25, (H - 135 - Y) / 60)).toFixed(2);
    m.el.inert = !m.bad && Y > H - 135;
    const left = X > W * 0.8;
    m.el.classList.toggle("left", left);
    m.w ||= m.name.offsetWidth;
    const a0 = left ? X - m.w - 30 : X - 16,
      box_ = [a0, a0 + m.w + 46, Y];
    m.el.classList.toggle("mute", !m.bad && put.some((b) => b[0] < box_[1] && b[1] > box_[0] && Math.abs(b[2] - Y) < 20));
    put.push(box_);
  }
}
function sync() {
  box.hidden = !has();
  if (box.hidden) return;
  const g = new Map();
  for (const c of live.ctr) {
    const k = c.dir || c.name;
    (g.get(k) || g.set(k, []).get(k)).push(c);
  }
  const l = [...g].filter(([, cs]) => cs.some((c: Container) => c.state === "running" || broken(c))).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  let i = 0,
    ring = 0,
    n = 0,
    sick = 0;
  const seen = new Set();
  for (const [k, cs] of l) {
    while (ring < 3 && n >= RINGS[ring][2]) {
      ring++;
      n = 0;
    }
    const left = Math.min(RINGS[ring][2], l.length - i + n),
      u = cs.reduce(
        (s: number[], c: { id: string }) => {
          const x = live.tick?.ctr[c.id];
          return x ? [s[0] + x[0], s[1] + x[1]] : s;
        },
        [0, 0],
      ),
      bad = cs.some(broken);
    seen.add(k);
    let m = moons.get(k);
    if (!m) {
      const name = h("span"),
        e = h(
          "button",
          {
            class: "mn",
            onclick: () => {
              const c = cs.find(broken);
              c ? open("fix", { id: "ctr:" + c.name }) : open("containers", { name: moons.get(k).first });
            },
          },
          h("i"),
          name,
        );
      moons.set(k, (m = { el: e, name }));
      box.append(e);
    }
    if (bad) sick++;
    m.first = cs[0].name;
    m.ring = bad ? 0 : ring;
    m.off = (n + 0.5 + (ring % 2) * 0.25) / Math.max(left, 3);
    const d = cs.length > 1 && cs[0].project ? nice(cs[0].project) : nice(cs[0].name);
    if (m.name.textContent !== d) {
      m.name.textContent = d;
      m.el.setAttribute("aria-label", d);
      m.w = 0;
    }
    m.bad = bad ? sick : 0;
    m.el.classList.toggle("bad", bad);
    m.el.style.setProperty("--d", Math.round(9 + Math.min(20, Math.sqrt(u[1] / 1048576) * 1.05)) + "px");
    m.el.style.setProperty("--g", Math.min(1, u[0] / 40).toFixed(2));
    i++;
    n++;
  }
  for (const [k, m] of moons)
    if (!seen.has(k)) {
      m.el.remove();
      moons.delete(k);
    }
  place();
}
export function sky() {
  box = h("div", { class: "sky" });
  document.getElementById("desk")!.prepend(box);
  for (const k of ["ctr", "tick", "settings", "map"] as const) live.on(k, sync);
  setInterval(place, 180);
  addEventListener("resize", place);
  sync();
}
