/* Windows: open, drag, resize, snap, minimise, and remember where each one was.
   A snapped window has w.f, its part of the desktop [x, y, width, height], so it follows the screen's size. The zones and sums are in plan.js. */
import { h, icon, art, live, saveSettings, menu } from "../lib/core.js";
import { lacking } from "../services/needs.js";
import { genie, shoot, kept } from "./genie.js";
import { ZONE, ZNAME, LAYOUTS, fit, rest, step, shift } from "../services/plan.js";
import type { Box, PlacedWindow, Zone, ZoneName } from "../../models/settings.js";
import type { DesktopApp, SnapOptions, Win, WinArgs, MenuEntry } from "../models/ui.js";
const BAR = 38,
  desk = () => document.getElementById("desk")!;
let z = 10;
const opening = { quiet: false };
export const wins: Win[] = [],
  reg = new Map<string, DesktopApp>();
export const focused = () => wins.filter((w) => !w.min).sort((a, b) => b.z - a.z)[0];
const space = () => ({ w: innerWidth, h: innerHeight - BAR }),
  room = () => innerHeight - BAR - 86;
const change = () => live.fire("wins"),
  rect = (f: Zone, S = space()): Box => {
    const x = Math.round(f[0] * S.w),
      y = Math.round(f[1] * S.h);
    return { x, y, w: Math.round((f[0] + f[2]) * S.w) - x, h: Math.round((f[1] + f[3]) * S.h) - y };
  };
const snapped = (not: Win) => wins.filter((w) => w.f && !w.min && !w.max && w !== not) as (Win & { f: Zone })[];

export async function open(id: string, args: WinArgs = {}, fresh = false): Promise<Win | undefined> {
  const app = reg.get(id);
  if (!app) return;
  const had = !fresh && wins.filter((w) => w.id === id && (!app.same || app.same(w.args, args))).sort((a, b) => b.z - a.z)[0];
  if (had) {
    had.show();
    if (Object.keys(args).length) had.reuse?.(args);
    return had;
  }
  const s = space(),
    sv = live.settings.wins?.[id],
    W = Math.min(sv?.w || app.w || 900, s.w - 24),
    H = Math.min(sv?.h || app.h || 580, s.h - 24),
    off = (wins.filter((o) => !o.min).length % 6) * 26;
  const w = { id, args, app, z: ++z, min: false, max: false, off: [] as Win["off"] } as Win;
  w.title = h("span", { class: "wt" }, app.name);
  w.tools = h("div", { class: "wtools" });
  w.body = h("div", { class: "wb" });
  const cap = (n: string, i: string, f: () => unknown, k: string) =>
      h("button", { class: "cap " + k, title: n, "aria-label": n, onclick: f }, icon(i, 9)),
    zoom = cap(
      "Zoom",
      "plus",
      () => {
        shutPick();
        w.zoom();
      },
      "z",
    );
  zoom.removeAttribute("title");
  let hov: ReturnType<typeof setTimeout> | undefined;
  zoom.addEventListener("pointerenter", () => {
    clearTimeout(hov);
    hov = setTimeout(() => layouts(w, zoom), 380);
  });
  zoom.addEventListener("pointerleave", () => {
    clearTimeout(hov);
    leavePick();
  });
  const bar = h(
    "header",
    { class: "wh" },
    h(
      "div",
      { class: "caps" },
      cap("Close", "x", () => w.close(), "c"),
      cap("Minimise", "min", () => w.hide(), "m"),
      zoom,
    ),
    w.title,
    w.tools,
  );
  w.el = h(
    "section",
    { class: "win", role: "dialog", "aria-label": app.name, "data-app": id },
    bar,
    w.body,
    ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => h("i", { class: "rz " + d, "data-d": d })),
  );
  const put = (r: Box) => {
    w.r = r;
    w.el.style.cssText += `;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    w.onsize?.();
  };
  w.place = put;
  const back = sv && !wins.some((o) => o.id === id),
    x0 = back ? sv.x : (s.w - W) / 2 + off - 60,
    y0 = back ? sv.y : Math.max(10, Math.min(room() - H, (room() - H) / 2 - 20 + off));
  put({ x: Math.max(0, Math.min(s.w - W, x0)), y: Math.max(0, Math.min(s.h - 60, y0)), w: W, h: H });
  w.setTitle = (t) => {
    w.title.textContent = t;
    w.el.setAttribute("aria-label", t);
    w.name = t;
    change();
  };
  w.on = (k, f) => {
    w.off.push(live.on(k, f));
    return f;
  };
  w.onClose = (f) => w.off.push(f);
  w.front = () => {
    w.z = ++z;
    w.el.style.zIndex = String(z);
    wins.forEach((o) => o.el.classList.toggle("on", o === w));
    change();
  };
  const out = async (img?: HTMLCanvasElement | ImageBitmap | null) => {
    w.el.classList.add("off");
    w.busy = true;
    await genie(w, -1, img);
    w.el.classList.remove("off");
    w.busy = false;
  };
  w.show = (quick) => {
    const was = w.min && quick !== true;
    w.min = false;
    w.el.classList.remove("min");
    w.front();
    w.onsize?.();
    if (was) out(kept(id));
  };
  w.hide = async (quick) => {
    if (w.min || w.busy) return;
    w.busy = true;
    const img = !quick && (focused() === w ? await shoot(w) : null);
    w.busy = false;
    w.min = true;
    w.el.classList.add("off");
    focused()?.front();
    change();
    if (!quick) await genie(w, 1, img);
    if (w.min) w.el.classList.add("min");
    w.el.classList.remove("off");
  };
  w.close = async () => {
    if (w.guard && !(await w.guard())) return;
    w.off.forEach((f) => f());
    w.el.classList.add("bye");
    wins.splice(wins.indexOf(w), 1);
    setTimeout(() => w.el.remove(), 130);
    focused()?.front();
    change();
  };
  const glide = () => {
      w.el.classList.add("glide");
      clearTimeout(w.gl);
      w.gl = setTimeout(() => {
        w.el.classList.remove("glide");
        w.onsize?.();
      }, 260);
    },
    marks = () => {
      w.el.classList.toggle("full", w.max);
      w.el.classList.toggle("snap", !!w.f);
    };
  w.snap = (k, f) => {
    if (!w.old) w.old = w.r;
    w.k = k;
    w.f = [...(f || ZONE[k as ZoneName])] as Zone;
    w.max = k === "full";
    glide();
    put(rect(w.f));
    marks();
    change();
  };
  w.free = () => {
    w.old = w.k = w.f = null;
    w.max = false;
    marks();
  };
  w.unsnap = () => {
    if (!w.old) return;
    const o = w.old;
    w.free();
    glide();
    put(o);
    change();
  };
  w.zoom = () => (w.old ? w.unsnap() : w.snap("full"));
  const keep = () => {
    if (!w.old) saveSettings({ wins: { ...live.settings.wins, [id]: w.r } });
  };
  w.el.addEventListener("pointerdown", () => w.front(), true);
  bar.addEventListener("dblclick", (e) => {
    if (!(e.target! as HTMLElement).closest("button,input,select")) w.zoom();
  });
  bar.addEventListener("contextmenu", (e) => {
    if ((e.target! as HTMLElement).closest("input")) return;
    e.preventDefault();
    menu(
      e,
      (["l", "r", "tl", "tr", "bl", "br", "full"] as ZoneName[])
        .map((k): MenuEntry => ({ label: ZNAME[k], icon: "panes", on: w.k === k, run: () => tile(w, k) }) as MenuEntry)
        .concat(
          { label: "More layouts", icon: "apps", k: "⌃⌥Z", run: () => layouts(w, zoom, true) },
          w.old ? ["-", { label: "Put back", icon: "back", run: w.unsnap }] : [],
        ),
    );
  });
  w.el.addEventListener("pointerdown", (e) => {
    const el = e.target as HTMLElement,
      d = el.dataset?.d;
    if (e.button || (!d && (!el.closest(".wh") || el.closest("button,input,select,.seg")))) return;
    e.preventDefault();
    shutPick();
    shutAssist();
    const t = d ? el : bar,
      sx = e.clientX,
      sy = e.clientY;
    let r = { ...w.r },
      moved = false,
      zone: { k: ZoneName; l?: ZoneName[]; f?: Zone } | null = null,
      strip: HTMLElement | null = null;
    t.setPointerCapture(e.pointerId);
    document.body.classList.add("dragging");
    /* A snapped window's inner edge moves every window that shares it. An edge on the screen's border lets it go. */
    const lines =
      d && w.f && !w.max
        ? [...d]
            .map((c) => ({
              c,
              axis: "ew".includes(c) ? 0 : 1,
              at: c === "e" ? w.f![0] + w.f![2] : c === "w" ? w.f![0] : c === "s" ? w.f![1] + w.f![3] : w.f![1],
            }))
            .filter((l) => l.at > 0.01 && l.at < 0.99)
        : [];
    const move = (m: PointerEvent) => {
      let dx = m.clientX - sx,
        dy = m.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved && !d && w.old) {
        const f = (sx - r.x) / r.w,
          o = w.old;
        w.free();
        r = { ...o, x: sx - f * o.w, y: r.y };
        change();
      }
      moved = true;
      const S = space();
      if (!d) {
        put({ ...r, x: Math.max(80 - r.w, Math.min(S.w - 80, r.x + dx)), y: Math.max(0, Math.min(S.h - 40, r.y + dy)) });
        const X = m.clientX,
          Y = m.clientY - BAR,
          L = X < 6,
          R = X > S.w - 6,
          T = Y < 4,
          near = S.h * 0.22;
        if (Y < 46 && !strip) desk().append((strip = zones("snapbar glass")));
        strip?.classList.toggle("down", Y < (strip.classList.contains("down") ? 130 : 46) && Math.abs(X - S.w / 2) < 430);
        const over = strip?.classList.contains("down")
          ? (document.elementsFromPoint(m.clientX, m.clientY).find((n) => (n as HTMLElement).dataset?.z) as HTMLElement | undefined)
          : null;
        strip?.querySelectorAll(".on").forEach((n) => n !== over && n.classList.remove("on"));
        over?.classList.add("on");
        zone = over
          ? { k: over.dataset.z as ZoneName, l: LAYOUTS[+over.dataset.l!] }
          : L || R
            ? { k: ((Y < near ? "t" : Y > S.h - near ? "b" : "") + (L ? "l" : "r")) as ZoneName }
            : T
              ? { k: "full" }
              : null;
        if (zone)
          zone.f = zone.l
            ? ZONE[zone.k]
            : fit(
                zone.k,
                snapped(w).map((o) => o.f),
              );
        ghost(zone?.f);
        return;
      }
      if (lines.length) {
        const all = [w as Win & { f: Zone }, ...snapped(w)],
          fs = all.map((o) => o.f);
        for (const l of lines)
          l.at = shift(fs, l.axis, l.at, l.axis ? (m.clientY - BAR) / S.h : m.clientX / S.w, l.axis ? 170 / S.h : 300 / S.w);
        all.forEach((o) => o.place(rect(o.f, S)));
        return;
      }
      const n = { ...r },
        mw = app.minw || 420,
        mh = 240;
      if (w.f) {
        w.free();
        change();
      }
      if (d.includes("e")) n.w = Math.max(mw, r.w + dx);
      if (d.includes("s")) n.h = Math.max(mh, Math.min(S.h - r.y, r.h + dy));
      if (d.includes("w")) {
        n.w = Math.max(mw, r.w - dx);
        n.x = r.x + r.w - n.w;
      }
      if (d.includes("n")) {
        const y = Math.max(0, Math.min(r.y + r.h - mh, r.y + dy));
        n.h = r.y + r.h - y;
        n.y = y;
      }
      put(n);
    };
    const up = (v: PointerEvent) => {
      t.removeEventListener("pointermove", move);
      t.removeEventListener("pointerup", up);
      t.removeEventListener("pointercancel", up);
      document.body.classList.remove("dragging");
      ghost(null);
      strip?.remove();
      if (zone && v.type === "pointerup") tile(w, zone.k, { f: zone.f, layout: zone.l });
      else if (moved) keep();
    };
    t.addEventListener("pointermove", move);
    t.addEventListener("pointerup", up);
    t.addEventListener("pointercancel", up);
  });
  wins.push(w);
  desk().append(w.el);
  w.front();
  new ResizeObserver(() => w.onsize?.()).observe(w.body);
  if (!opening.quiet) out();
  const lack = lacking(app, () => {
    w.close();
    open(id, args, true);
  });
  if (lack) w.body.append(lack);
  else app.open(w, args);
  return w;
}

/* ---------- snapping ---------- */
let gh: HTMLElement | null = null;
const ghost = (f?: Zone | null | false) => {
  if (!f) {
    gh?.remove();
    gh = null;
    return;
  }
  const r = rect(f);
  if (!gh) desk().append((gh = h("div", { class: "ghost" })));
  gh.style.cssText = `left:${r.x + 8}px;top:${r.y + 8}px;width:${r.w - 16}px;height:${r.h - 16}px`;
};
/* Puts a window in a zone, then offers the others for what's still free. */
export function tile(w: Win, k: ZoneName | null | undefined, { f, layout, quiet }: SnapOptions = {}): void {
  shutPick();
  shutAssist();
  if (!k) return w.unsnap();
  const others = snapped(w).map((o) => o.f);
  f ||= layout ? ZONE[k] : fit(k, others);
  w.snap(k, f);
  w.front();
  if (k === "full" || quiet || live.settings.assist === false) return;
  const free = layout ? layout.filter((x) => x !== k) : rest(k, f, others);
  setTimeout(() => assist(free, [w, ...(layout ? [] : snapped(w))]), 220);
}
export const nudge = (w: Win, dir: "left" | "right" | "up" | "down") =>
  tile(w, step(w.k, dir), { quiet: !["left", "right"].includes(dir) });
const mini = (l: ZoneName[], n: number, pick?: (zone: ZoneName, layout: ZoneName[]) => unknown) =>
  h(
    "div",
    { class: "sl" },
    l.map((k) => {
      const [x, y, a, b] = ZONE[k];
      return h(
        "button",
        {
          "data-z": k,
          "data-l": n,
          "aria-label": ZNAME[k],
          style: { left: x * 100 + "%", top: y * 100 + "%", width: a * 100 + "%", height: b * 100 + "%" },
          onclick: () => pick?.(k, l),
        },
        h("i"),
      );
    }),
  );
const zones = (cls: string, pick?: (zone: ZoneName, layout: ZoneName[]) => unknown) =>
  h(
    "div",
    { class: "zones " + cls },
    LAYOUTS.map((l, n) => mini(l, n, pick)),
  );
let picker: { shut(): void } | null = null,
  away: ReturnType<typeof setTimeout> | undefined;
const shutPick = () => {
    clearTimeout(away);
    picker?.shut();
    picker = null;
  },
  leavePick = () => {
    clearTimeout(away);
    away = setTimeout(shutPick, 260);
  };
export function layouts(w: Win, at: Element = w.el.querySelector(".cap.z")!, keys?: boolean) {
  shutPick();
  shutAssist();
  w.front();
  const p = zones("snaps glass", (k, l) => tile(w, k, { layout: l })),
    r = at.getBoundingClientRect(),
    key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        shutPick();
      }
      const l = [...p.querySelectorAll("button")],
        i = l.indexOf(document.activeElement as HTMLButtonElement);
      if (/^Arrow/.test(e.key) && i >= 0) {
        e.preventDefault();
        e.stopPropagation();
        l[(i + (/Right|Down/.test(e.key) ? 1 : -1) + l.length) % l.length].focus();
      }
    },
    off = (e: PointerEvent) => {
      if (!p.contains(e.target as Node)) shutPick();
    };
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-label", "Window layouts");
  p.addEventListener("pointerenter", () => clearTimeout(away));
  p.addEventListener("pointerleave", () => {
    ghost(null);
    leavePick();
  });
  p.addEventListener("pointerover", (e) => {
    const b = (e.target! as HTMLElement).closest<HTMLElement>("[data-z]");
    ghost(b && ZONE[b.dataset.z as ZoneName]);
  });
  document.getElementById("over")!.append(p);
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left - 14)) + "px";
  p.style.top = Math.min(innerHeight - p.offsetHeight - 8, r.bottom + 8) + "px";
  addEventListener("keydown", key, true);
  addEventListener("pointerdown", off, true);
  picker = {
    shut: () => {
      ghost(null);
      p.remove();
      removeEventListener("keydown", key, true);
      removeEventListener("pointerdown", off, true);
    },
  };
  if (keys) p.querySelector("button")!.focus();
}
/* The other windows, shown in the free place. Choosing one puts it there and goes on to the next place. */
let helper: (() => void) | null = null;
const shutAssist = () => {
  helper?.();
  helper = null;
};
function assist(free: ZoneName[], used: Win[]): void {
  shutAssist();
  const [k, ...more] = free,
    l = wins.filter((o) => !used.includes(o)).sort((a, b) => b.z - a.z);
  if (!k || !l.length || document.body.classList.contains("dragging") || !used.every((o) => wins.includes(o) && o.f)) return;
  const r = rect(ZONE[k]),
    pic = (o: Win) => {
      const i = kept(o.id);
      if (!i) return h("span", art(o.id, 64));
      const c = h("canvas");
      c.width = i.width;
      c.height = i.height;
      c.getContext("2d")!.drawImage(i, 0, 0);
      return h("span", c);
    };
  const el = h(
    "div",
    {
      class: "assist glass",
      role: "dialog",
      "aria-label": ZNAME[k],
      style: { left: r.x + 8 + "px", top: r.y + 8 + "px", width: r.w - 16 + "px", height: r.h - 16 + "px" },
    },
    h(
      "div",
      l.map((o) =>
        h(
          "button",
          {
            onclick: () => {
              shutAssist();
              o.show(true);
              o.snap(k);
              o.front();
              setTimeout(() => assist(more, [...used, o]), 200);
            },
          },
          h("header", art(o.id, 20), h("b", o.name || o.app.name)),
          pic(o),
        ),
      ),
    ),
  );
  const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        shutAssist();
      }
    },
    off = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) shutAssist();
    };
  addEventListener("keydown", key, true);
  addEventListener("pointerdown", off, true);
  desk().append(el);
  el.querySelector("button")!.focus({ preventScroll: true });
  helper = () => {
    el.remove();
    removeEventListener("keydown", key, true);
    removeEventListener("pointerdown", off, true);
  };
}

/* Window layouts: which windows are open and where, as parts of the desktop so they fit any screen size. */
export const layout = (): PlacedWindow[] => {
  const S = space();
  return [...wins]
    .filter((w) => !w.min && reg.get(w.id)?.keep !== false)
    .sort((a, b) => a.z - b.z)
    .map((w) => ({
      id: w.id,
      args: w.args,
      k: w.k || null,
      f: w.f || undefined,
      r: [w.r.x / S.w, w.r.y / S.h, w.r.w / S.w, w.r.h / S.h].map((n) => +n.toFixed(4)),
    }));
};
export async function arrange(list: PlacedWindow[]) {
  shutAssist();
  for (const w of [...wins])
    if (w.guard) w.hide(true);
    else await w.close();
  opening.quiet = true;
  try {
    for (const o of list) {
      const w = await open(o.id, o.args || {}, true);
      if (!w) continue;
      const S = space();
      w.el.classList.add("glide");
      setTimeout(() => w.el.classList.remove("glide"), 260);
      if (o.k && ZONE[o.k]) w.snap(o.k, o.f);
      else w.place({ x: o.r[0] * S.w, y: o.r[1] * S.h, w: Math.max(420, o.r[2] * S.w), h: Math.max(240, o.r[3] * S.h) });
    }
  } finally {
    opening.quiet = false;
  }
}
addEventListener("resize", () => {
  shutPick();
  shutAssist();
  const s = space();
  for (const w of wins) {
    if (w.f) w.place(rect(w.f, s));
    else {
      const r = w.r;
      w.el.style.left = (r.x = Math.max(0, Math.min(r.x, s.w - 120))) + "px";
      w.el.style.top = (r.y = Math.max(0, Math.min(r.y, s.h - 60))) + "px";
    }
  }
});
