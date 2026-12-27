/* Widgets on the desktop. Drag one to move it, pull its corner to resize it, right-click for the rest.
   They sit on a grid counted from the top right, so they keep their corner when the window changes size. */
import { h, icon, art, gc, live, fill, menu, bytes, pct, span, when, meter, ctr, saveSettings } from "../lib/core.js";
import { open } from "./wm.js";
import { place, SPAN } from "../services/plan.js";
import { troubles, nice, broken, days } from "../services/brain.js";
import { skel, view, waits } from "../lib/states.js";
import type { Tick } from "../../models/live.js";
import type { LiveEvents, Win, Child } from "../models/ui.js";
import type { PastEvent } from "../../models/record.js";
import type { Widget, WidgetSize } from "../../models/settings.js";
const C = 150,
  GAP = 12,
  P = C + GAP,
  EDGE = 18,
  NS = "http://www.w3.org/2000/svg",
  FIRST: Widget[] = [
    { k: "health", s: "m", at: [0, 0] },
    { k: "care", s: "m", at: [0, 1] },
  ];
/** What one kind of widget shows. */
interface Kind {
  name: string;
  sizes: WidgetSize[];
  draw(el: HTMLElement, size: WidgetSize): void;
  /** Looks again when these change; `sig` tells whether that changes anything. */
  on: (keyof LiveEvents)[];
  sig?: () => string;
  /** The reading it can't do without, and what stands there meanwhile. */
  wait?: "ctr" | "sys" | "tick";
  sk?: () => Child;
  /** The app a click opens. */
  go?: string;
  /** Data of its own, and how often it is fetched again. */
  get?: () => Promise<void>;
  every?: number;
}
const memp = (t: Tick | null) => 100 * (1 - t!.mem.avail / t!.mem.total),
  diskp = (t: Tick | null) => (100 * t!.disk.used) / (t!.disk.used + t!.disk.avail),
  level = (p: number) => (p > 92 ? "bad" : p > 80 ? "warn" : "");

/* ---------- what each one shows. draw(el, size) fills it, on says when to look again, wait what it needs first ---------- */
const ring = (n: string, p: number, t: string, go: () => Promise<Win | undefined>) =>
  h(
    "button",
    { class: "rw", onclick: go },
    h("div", { class: "ring", "data-l": level(p), style: { "--p": p } }, h("div", h("b", Math.round(p) + "%"))),
    h("span", n),
    h("small", t),
  );
function line(gets: ((tick: Tick) => number)[], max?: number) {
  // a small graph of the last few minutes
  const s = document.createElementNS(NS, "svg"),
    d = live.hist.slice(-90),
    top = max || Math.max(1, ...d.flatMap((t) => gets.map((g) => g(t)))) * 1.15;
  s.setAttribute("viewBox", "0 0 100 40");
  s.setAttribute("preserveAspectRatio", "none");
  s.setAttribute("aria-hidden", "true");
  gets.forEach((g, i) => {
    if (d.length < 2) return;
    const pts = d.map((t, n) => `${((n / (d.length - 1)) * 100).toFixed(1)},${(39 - 37 * Math.min(1, g(t) / top)).toFixed(1)}`).join("L");
    for (const [c, v] of [...(gets.length < 2 ? [["area", `M${pts}L100,40L0,40Z`]] : []), ["line", "M" + pts]]) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("class", `${c} s${i}`);
      p.setAttribute("d", v);
      s.append(p);
    }
  });
  return s;
}
const head = (t: string, s?: string | false) => h("header", h("b", t), s && h("small", s)),
  graph = (name: string, get: (tick: Tick) => number, sub: (tick: Tick) => string) => (el: HTMLElement) => {
    const t = live.tick;
    fill(el, head(name), h("strong", pct(get(t!))), h("small", { class: "mut" }, sub(t!)), line([get], 100));
  };
let recent: PastEvent[] | null = null;
const KIND: Record<string, Kind> = {
  health: {
    name: "Health",
    sizes: ["s", "m"],
    wait: "tick",
    on: ["tick"],
    sk: () =>
      h(
        "div",
        { class: "rings" },
        [0, 1, 2].map(() => h("div", { class: "rw" }, skel.bar(70, 70, "o"), skel.bar(52))),
      ),
    draw(el: HTMLElement, s: WidgetSize) {
      const t = live.tick,
        l: [string, number, string, string][] = [
          ["Processor", t!.cpu, "load " + t!.load[0], "monitor"],
          ["Memory", memp(t), bytes(t!.mem.avail) + " free", "monitor"],
          ["Disk", diskp(t), bytes(t!.disk.avail) + " free", "storage"],
        ];
      fill(
        el,
        s === "m"
          ? h(
              "div",
              { class: "rings" },
              l.map(([n, p, x, a]) => ring(n, p, x, () => open(a))),
            )
          : h(
              "div",
              { class: "lvl" },
              l.map(([n, p, , a]) => h("button", { onclick: () => open(a) }, h("span", n, h("b", Math.round(p) + "%")), meter(p))),
            ),
      );
    },
  },
  care: {
    name: "Needs attention",
    sizes: ["m", "l"],
    wait: "ctr",
    on: ["ctr", "sys", "tick", "map"],
    sk: () => [skel.bar("58%", 13), skel.bar("80%"), skel.bar("64%"), skel.bar("72%")],
    sig: () => JSON.stringify([troubles(), live.ctr.filter((x) => x.state === "running").length, live.ctr.length]),
    draw(el: HTMLElement, s: WidgetSize) {
      const l = troubles(),
        max = s === "l" ? 7 : 3,
        run = live.ctr.filter((x) => x.state === "running").length,
        show = l.slice(0, l.length > max ? max - 1 : max);
      fill(
        el,
        head(
          l.length ? l.length + (l.length > 1 ? " things need" : " thing needs") + " attention" : "All good",
          live.ctr.length > 0 && `${run} of ${live.ctr.length} running`,
        ),
        l.length
          ? h(
              "div",
              { class: "wl" },
              show.map((t) =>
                h(
                  "button",
                  { class: "wi", onclick: () => open("fix", { id: t.id }) },
                  h("i", { class: "dot " + t.level }),
                  h("span", t.text, s === "l" && t.sub && h("small", t.sub)),
                  icon("right", 13),
                ),
              ),
              l.length > max &&
                h(
                  "button",
                  { class: "wi mut", onclick: () => open("monitor") },
                  h("span", `${l.length - max + 1} more`),
                  icon("right", 13),
                ),
            )
          : h("div", { class: "calm" }, icon("check", 26), h("span", live.ctr.length ? "Nothing needs you" : "No containers yet")),
      );
    },
  },
  cpu: {
    name: "Processor",
    sizes: ["s", "m"],
    wait: "tick",
    on: ["tick"],
    go: "monitor",
    draw: graph(
      "Processor",
      (t) => t.cpu,
      (t) => "load " + t.load[0],
    ),
  },
  mem: {
    name: "Memory",
    sizes: ["s", "m"],
    wait: "tick",
    on: ["tick"],
    go: "monitor",
    draw: graph("Memory", memp, (t) => bytes(t.mem.avail) + " free"),
  },
  net: {
    name: "Network",
    sizes: ["s", "m"],
    wait: "tick",
    on: ["tick"],
    go: "monitor",
    draw(el: HTMLElement) {
      const t = live.tick;
      fill(
        el,
        head("Network"),
        h(
          "div",
          { class: "leg" },
          h("span", h("i", { class: "s0" }), "In", h("b", bytes(t!.net[0]) + "/s")),
          h("span", h("i", { class: "s1" }), "Out", h("b", bytes(t!.net[1]) + "/s")),
        ),
        line([(x: Tick) => x.net[0], (x: Tick) => x.net[1]]),
      );
    },
  },
  disk: {
    name: "Disk",
    sizes: ["s"],
    wait: "tick",
    on: ["tick", "map"],
    go: "storage",
    sig: () => live.tick!.disk.used + "" + live.forecast?.left,
    draw(el: HTMLElement) {
      const t = live.tick,
        f = live.forecast?.left;
      fill(
        el,
        head("Disk"),
        h("strong", bytes(t!.disk.avail)),
        h("small", { class: "mut" }, "free"),
        h("div", { class: "sp" }),
        meter(diskp(t), 85, 92),
        h("small", { class: "mut" }, f && f < 365 ? "Full in " + days(f) : "Room for a long time"),
      );
    },
  },
  boxes: {
    name: "Containers",
    sizes: ["s", "m", "l"],
    wait: "ctr",
    on: ["ctr"],
    sig: () => live.ctr.map((c) => c.name + c.state + c.status.includes("unh")).join(),
    draw(el: HTMLElement, s: WidgetSize) {
      const l = [...live.ctr].sort((a, b) => +broken(b) - +broken(a) || nice(a.name).localeCompare(nice(b.name))),
        max = { s: 24, m: 48, l: 120 }[s];
      fill(
        el,
        head("Containers", s !== "s" && `${l.filter((c) => c.state === "running").length} of ${l.length} running`),
        l.length
          ? h(
              "div",
              { class: "boxes" },
              l.slice(0, max).map((c) =>
                h("button", {
                  class: ctr.state(c)[0],
                  title: `${nice(c.name)}, ${ctr.state(c)[1].toLowerCase()}`,
                  "aria-label": nice(c.name),
                  onclick: () => open("containers", { name: c.name }),
                }),
              ),
            )
          : h("p", { class: "mut" }, "None yet"),
      );
    },
  },
  recent: {
    name: "Recently",
    sizes: ["m", "l"],
    on: ["record", "activity", "alert"],
    every: 300e3,
    sk: () => [skel.bar("34%", 13), skel.bar("76%"), skel.bar("60%"), skel.bar("68%")],
    async get() {
      const b = Math.floor(Date.now() / 1000);
      recent = (await gc.events(b - 2 * 86400, b)).filter((e) => e.kind !== "you" || e.op !== "files.write").reverse();
    },
    draw(el: HTMLElement, s: WidgetSize) {
      const l = (recent || []).filter((e) => e.title).slice(0, s === "l" ? 7 : 3);
      fill(
        el,
        head("Recently"),
        l.length
          ? h(
              "div",
              { class: "wl" },
              l.map((e) =>
                h(
                  "button",
                  { class: "wi", onclick: () => open("timeline", { who: e.who || "" }) },
                  h("i", { class: "dot tl-" + e.kind }),
                  h("span", e.who ? e.title!.replace(e.who, () => nice(e.who!)) : e.title),
                  h(
                    "small",
                    when(e.t * 1000)
                      .split(" ")
                      .slice(-2)
                      .join(" "),
                  ),
                ),
              ),
            )
          : h("div", { class: "calm" }, icon("past", 24), h("span", "Nothing in the last two days")),
      );
    },
  },
  clock: {
    name: "Clock",
    sizes: ["s"],
    on: [],
    every: 1000,
    draw(el: HTMLElement) {
      const d = new Date(),
        k = 360 / 60;
      if (!el.querySelector(".clk"))
        fill(
          el,
          h(
            "div",
            { class: "clk" },
            Array.from({ length: 12 }, (_, i) => h("i", { class: "tk", style: { rotate: i * 30 + "deg" } })),
            h("i", { class: "hh" }),
            h("i", { class: "mm" }),
            h("i", { class: "ss" }),
          ),
          h("small", { class: "mut" }),
        );
      const [a, b, c] = ["hh", "mm", "ss"].map((x) => el.querySelector("." + x));
      (a! as HTMLElement).style.rotate = (d.getHours() % 12) * 30 + d.getMinutes() / 2 + "deg";
      (b! as HTMLElement).style.rotate = d.getMinutes() * k + "deg";
      (c! as HTMLElement).style.rotate = d.getSeconds() * k + "deg";
      el.lastChild!.textContent = live.tick?.up ? "Up " + span(live.tick.up) : d.toLocaleDateString([], { weekday: "long" });
    },
  },
  cmds: {
    name: "Commands",
    sizes: ["m", "l"],
    on: ["settings"],
    draw(el: HTMLElement, s: WidgetSize) {
      const l = live.settings.commands || [];
      fill(
        el,
        head("Commands"),
        l.length
          ? h(
              "div",
              { class: "wl" },
              l
                .slice(0, s === "l" ? 7 : 3)
                .map((c) =>
                  h(
                    "button",
                    { class: "wi", title: c.cmd, onclick: () => open("terminal", { run: c.cmd }, true) },
                    icon("play", 13),
                    h("span", c.name),
                  ),
                ),
            )
          : h("div", { class: "calm" }, icon("mark", 24), h("span", "Save commands in Terminal to run them from here")),
      );
    },
  },
};

export function board() {
  const el = h("div", { class: "board" }),
    hint = h("div", { class: "wgh", hidden: true }),
    tray = h("div", { class: "wtray glass", role: "dialog", "aria-label": "Widgets", hidden: true });
  document.getElementById("desk")!.append(el);
  el.append(hint);
  let list: Widget[] = [],
    edit = false,
    made = new Map<Widget, ReturnType<typeof make>>(),
    sig = "";
  const grid = () => [
    Math.max(2, Math.floor((innerWidth - EDGE * 2 + GAP) / P)),
    Math.max(1, Math.floor((innerHeight - 38 - EDGE - 88 + GAP) / P)),
  ];
  const xy = ([c, r]: [column: number, row: number], s: WidgetSize) => ({
      left: innerWidth - EDGE - (c + SPAN[s][0]) * P + GAP + "px",
      top: EDGE + r * P + "px",
      width: SPAN[s][0] * P - GAP + "px",
      height: SPAN[s][1] * P - GAP + "px",
    }),
    put = (e: HTMLElement, at: Widget["at"], s: WidgetSize) => {
      for (const [k, v] of Object.entries(xy(at, s))) (e.style as unknown as Record<string, string>)[k] = v;
    };
  const save = () => {
    sig = JSON.stringify(list);
    saveSettings({ board: list.map(({ k, s, at }) => ({ k, s, at })) });
  };

  /* ---------- one widget ---------- */
  function make(o: Widget) {
    const K = KIND[o.k],
      body = h("div", { class: "wb1" }),
      e = h(
        "section",
        { class: "wdg wcard glass k-" + o.k, "aria-label": K.name, tabindex: "-1" },
        body,
        h("button", { class: "wx", "aria-label": "Remove " + K.name, onclick: () => drop(o) }, icon("x", 12)),
        h("i", { class: "wrz", title: "Resize" }),
      ),
      off: (() => void)[] = [];
    let last: string | null,
      bad: unknown | null = null,
      got = !K.get;
    const up = () => {
      if (!live.settings.widgets) return;
      const w = K.wait && waits(K.wait),
        id = bad ? "bad" : w ? w + live.conn.state : got ? "ok" + o.s + (K.sig ? K.sig() : Math.random()) : "wait";
      if (id === last) return;
      last = id;
      body.classList.toggle("tap", id.startsWith("ok") && !!K.go);
      if (bad || w === "away")
        fill(
          body,
          head(K.name),
          view(bad ? "Couldn't load" : live.conn.state === "none" ? "No server" : "Not connected", {
            small: true,
            go: ["Try again", () => (bad ? get() : live.conn.state === "none" ? open("settings", { tab: "Servers" }) : gc.retry())],
          }),
        );
      else if (w || !got)
        fill(body, h("div", { class: "wsk" }, K.sk ? K.sk() : [skel.bar("46%", 12), skel.bar("64%", 24), skel.bar("100%", 44)]));
      else K.draw(body, o.s);
    };
    const get = async () => {
      if (!K.get) return up();
      try {
        await K.get();
        bad = null;
        got = true;
      } catch (x) {
        bad = x;
      }
      last = null;
      up();
    };
    for (const k of new Set<keyof LiveEvents>([...K.on, "conn", "past"]))
      off.push(live.on(k, () => (K.get && k !== "past" ? get() : up())));
    const t = K.every && setInterval(() => !document.hidden && get(), K.every);
    off.push(() => clearInterval(t));
    body.addEventListener("click", () => K.go && !e.moved && !edit && live.tick && open(K.go));
    e.addEventListener("contextmenu", (v) => {
      v.preventDefault();
      v.stopPropagation();
      menu(v, [
        { head: K.name },
        ...(K.sizes.length > 1
          ? K.sizes.map((s) => ({ label: { s: "Small", m: "Medium", l: "Large" }[s], icon: "max", on: o.s === s, run: () => size(o, s) }))
          : []),
        "-",
        { label: "Edit widgets…", icon: "apps", run: () => editing(true) },
        { label: "Remove", icon: "trash", bad: true, run: () => drop(o) },
      ]);
    });
    e.addEventListener("pointerdown", (v) => grab(v, o, e));
    e.addEventListener(
      "click",
      (v) => {
        if (e.moved || (edit && !(v.target! as HTMLElement).closest(".wx"))) {
          v.preventDefault();
          v.stopPropagation();
        }
      },
      true,
    );
    e.addEventListener("keydown", (v) => {
      const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[v.key];
      if (!edit || v.target !== e || !d) return;
      v.preventDefault();
      move(o, [Math.max(0, o.at[0] + d[0]), Math.max(0, o.at[1] + d[1])]);
    });
    off.push(() => e.remove());
    return {
      e,
      get,
      redraw: () => {
        last = null;
        up();
      },
      end: () => off.forEach((f) => f()),
    };
  }
  const drop = (o: Widget) => {
      list = list.filter((x) => x !== o);
      save();
      draw();
      shelf();
    },
    size = (o: Widget, s: WidgetSize) => {
      o.s = s;
      move(o, o.at);
      made.get(o)!.redraw();
    },
    move = (o: Widget, at: Widget["at"]) => {
      o.at = at;
      list = [o, ...list.filter((x) => x !== o)];
      draw();
      save();
    };
  /* The one you moved goes where you put it and the others make room. */
  function draw() {
    const [c, r] = grid(),
      at = place(list, c, r);
    list.forEach((o, i) => {
      let m = made.get(o);
      if (!m) {
        made.set(o, (m = make(o)));
        el.append(m.e);
        m.get();
      }
      m.e.hidden = !at[i];
      m.e.tabIndex = edit ? 0 : -1;
      if (at[i]) put(m.e, at[i], o.s);
    });
    for (const [o, m] of made)
      if (!list.includes(o)) {
        m.end();
        made.delete(o);
      }
  }
  function grab(v: PointerEvent, o: Widget, e: HTMLElement) {
    const rz = (v.target! as HTMLElement).classList.contains("wrz");
    if (v.button || (v.target! as HTMLElement).closest(".wx")) return;
    const sx = v.clientX,
      sy = v.clientY,
      r = e.getBoundingClientRect(),
      K = KIND[o.k];
    let on = false,
      at = o.at,
      s = o.s;
    const mv = (m: PointerEvent) => {
      const dx = m.clientX - sx,
        dy = m.clientY - sy;
      if (!on) {
        if (Math.hypot(dx, dy) < 6) return;
        on = e.moved = true;
        e.setPointerCapture(v.pointerId);
        e.classList.add("up");
        hint.hidden = false;
      }
      const [cols, rows] = grid();
      if (rz) {
        const w = r.width + dx,
          t = r.height + dy;
        e.style.width = Math.max(110, w) + "px";
        e.style.height = Math.max(110, t) + "px";
        s = K.sizes.reduce((b, k) => {
          const d = (k2: WidgetSize) => Math.hypot(SPAN[k2][0] * P - GAP - w, SPAN[k2][1] * P - GAP - t);
          return d(k) < d(b) ? k : b;
        }, o.s);
        const right = Math.round((innerWidth - EDGE - r.left + GAP) / P);
        at = [Math.max(0, right - SPAN[s][0]), Math.max(0, Math.round((r.top - 38 - EDGE) / P))];
      } else {
        e.style.left = r.left + dx + "px";
        e.style.top = r.top - 38 + dy + "px";
        at = [Math.round((innerWidth - EDGE - (r.right + dx)) / P), Math.round((r.top - 38 + dy - EDGE) / P)].map((n, i) =>
          Math.max(0, Math.min((i ? rows : cols) - SPAN[s][i], n)),
        ) as Widget["at"];
      }
      put(hint, at, s);
    };
    const end = () => {
      removeEventListener("pointermove", mv);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      hint.hidden = true;
      e.classList.remove("up");
      if (!on) return;
      setTimeout(() => (e.moved = false));
      const ch = s !== o.s;
      o.s = s;
      move(o, at);
      if (ch) made.get(o)!.redraw();
    };
    addEventListener("pointermove", mv);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }

  /* ---------- editing: the windows step aside and a tray offers the rest ---------- */
  const shelf = (): unknown =>
    fill(
      tray,
      h(
        "header",
        h("b", "Widgets"),
        h("span", { class: "sp" }),
        h(
          "button",
          {
            class: "lnk",
            onclick: () => {
              list = FIRST.map((o) => ({ ...o }));
              save();
              draw();
              shelf();
            },
          },
          "Put back the first ones",
        ),
        h("button", { class: "btn primary", onclick: () => editing(false) }, "Done"),
      ),
      h(
        "div",
        { class: "wkinds" },
        Object.entries(KIND).map(([k, K]) => {
          const n = list.some((o) => o.k === k);
          return h(
            "button",
            { disabled: n, onclick: () => add(k) },
            art(
              {
                care: "fix",
                cpu: "monitor",
                health: "activity",
                mem: "monitor",
                net: "sites",
                disk: "storage",
                boxes: "containers",
                recent: "timeline",
                clock: "timeline",
                cmds: "terminal",
              }[k]!,
              40,
            ),
            h("span", K.name),
            n && icon("check", 13),
          );
        }),
      ),
    );
  const add = (k: string) => {
    const s: WidgetSize = KIND[k].sizes.includes("m") ? "m" : KIND[k].sizes[0],
      o: Widget = { k, s, at: [0, 0] },
      [c, r] = grid();
    list.push(o);
    const at = place(list, c, r).at(-1);
    if (!at) {
      list.pop();
      return shelf();
    }
    o.at = at;
    draw();
    save();
    shelf();
    made.get(o)!.e.focus({ preventScroll: true });
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      editing(false);
    }
  };
  function editing(v: boolean) {
    if (v === edit) return;
    edit = v;
    if (v && !live.settings.widgets) {
      saveSettings({ widgets: true });
      live.fire("settings");
    }
    if (v) document.getElementById("over")!.append(tray);
    else tray.remove();
    document.body.classList.toggle("editing", v);
    tray.hidden = !v;
    if (v) {
      shelf();
      addEventListener("keydown", esc, true);
    } else removeEventListener("keydown", esc, true);
    draw();
  }
  const read = () => {
    el.hidden = !live.settings.widgets;
    const b = live.settings.board || FIRST,
      s = JSON.stringify(b);
    if (s === sig) return;
    sig = s;
    list = b
      .filter((o) => KIND[o.k])
      .map((o) => ({ k: o.k, s: KIND[o.k].sizes.includes(o.s) ? o.s : KIND[o.k].sizes[0], at: Array.isArray(o.at) ? o.at : [0, 0] }));
    draw();
  };
  live.on("settings", () => {
    const h0 = el.hidden;
    read();
    if (h0 && !el.hidden) for (const m of made.values()) m.redraw();
  });
  live.on("editboard", () => editing(true));
  addEventListener("resize", draw);
  read();
}
