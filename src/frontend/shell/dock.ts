/* The dock: icons that grow under the pointer, folders, dragging to rearrange, and getting out of the way.
   Growing only moves and scales (never lays out again), and it is worked out from where the icons rest, so it keeps up with the pointer. */
import { h, live, menu, saveSettings, art, fill } from "../lib/core.js";
import { open, reg, wins, focused } from "./wm.js";
import { tidy, swell } from "../services/plan.js";
import type { DockItem, DockSettings, DockFolder, WidgetSize } from "../../models/settings.js";
import type { MenuEntry, MenuItem } from "../models/ui.js";
/* By what you came for: how is it, my apps, my tools, the machine, this app. */
export const FIRST = [
    "monitor",
    "timeline",
    "ask",
    "|",
    "apps",
    "containers",
    "logs",
    "sites",
    "databases",
    "|",
    "terminal",
    "files",
    "|",
    "activity",
    "services",
    "storage",
    "security",
    "|",
    "settings",
  ],
  IDS = FIRST.filter((i) => i !== "|");
const SIZE: Record<string, number> = { s: 38, m: 48, l: 60 },
  still = matchMedia("(prefers-reduced-motion: reduce)");
export const conf = () => ({
  hide: false,
  grow: true,
  size: "m",
  ...live.settings.dock,
  items: tidy(live.settings.dock?.items || FIRST, IDS),
});
export const setDock = (o: DockSettings | null) => {
  saveSettings({ dock: { ...live.settings.dock, ...o } });
  live.fire("settings");
};

/** One icon in the dock, and what it stands for. */
interface DockIcon extends HTMLButtonElement {
  item: DockItem;
  extra: boolean;
  /** The next click is the end of a drag. */ skip?: boolean;
}
/** Where something in the dock rests: an icon with its picture and name, or a gap. */
interface Spot {
  e: DockIcon;
  l: number;
  w: number;
  fix: boolean;
  t: HTMLElement | null;
  n: HTMLElement | null;
}
interface Drag {
  b: DockIcon;
  at: number;
  on: Spot | null;
  over?: Spot | null;
  t: number;
  g: Spot;
  rest: Spot[];
}

export function dock() {
  const el = document.getElementById("dock"),
    back = h("div", { class: "dbg glass" }),
    row = h("div", { class: "drow" }),
    edge = h("div", { class: "dedge", hidden: true });
  fill(el!, back, row);
  el!.after(edge);
  let items: DockItem[] = [],
    geo: Spot[] = [],
    size = 48,
    box = 0,
    x = 0,
    amp = 0,
    aim = 0,
    raf = 0,
    last = 0,
    drag: Drag | null = null,
    fold: { i: DockFolder; shut: () => void } | null = null,
    sig = "";
  const of = (id: string) => wins.filter((w) => w.id === id).sort((a, b) => a.z - b.z),
    go = (id: string, e?: DockIcon) => {
      const o = of(id);
      if (o.length === 1 && focused()?.id === id) o[0].hide();
      else if (o.length) o.forEach((w) => w.show());
      else {
        e?.classList.add("hop");
        open(id);
      }
    };

  /* ---------- icons ---------- */
  const appMenu = (id: string): MenuEntry[] => {
    const a = reg.get(id),
      o = of(id),
      c = conf().items,
      f = c.findIndex((i) => (i as DockFolder).apps?.includes(id));
    return [
      ...o.map((w) => ({ label: w.name || a!.name, icon: a!.icon, run: () => w.show() })),
      o.length ? "-" : null,
      { label: a!.multi ? "New window" : "Open", icon: "plus", run: () => open(id, {}, !!a!.multi) },
      o.length ? { label: "Close" + (o.length > 1 ? " all" : ""), icon: "x", run: () => o.forEach((w) => w.close()) } : null,
      ...(f >= 0 ? ["-" as const, { label: "Take out of the folder", icon: "up", run: () => out(id, f) }] : []),
    ];
  };
  const out = (id: string, f: number) => {
    const c = conf().items;
    (c[f] as DockFolder).apps = (c[f] as DockFolder).apps.filter((i) => i !== id);
    c.splice(f + 1, 0, id);
    setDock({ items: c });
  };
  const dockMenu = (): MenuEntry[] => {
    const c = conf();
    return [
      { label: "Hide it when not in use", icon: "eye", on: c.hide, run: () => setDock({ hide: !c.hide }) },
      { label: "Grow under the pointer", icon: "max", on: c.grow, run: () => setDock({ grow: !c.grow }) },
      "-",
      { head: "Size" },
      ...(
        [
          ["s", "Small"],
          ["m", "Medium"],
          ["l", "Large"],
        ] as [WidgetSize, string][]
      ).map(([k, label]) => ({ label, icon: "apps", on: c.size === k, run: () => setDock({ size: k }) })),
      "-",
      { label: "Put the icons back in order", icon: "redo", run: () => setDock({ items: null }) },
    ];
  };
  function one(i: DockItem, extra: boolean) {
    const f = (i as Partial<DockFolder>).apps,
      name = f ? (i as DockFolder).name : reg.get(i as string)!.name,
      on = f ? f.some((a) => of(a).length) : of(i as string).length > 0,
      pic = f
        ? h(
            "span",
            { class: "dfo" + (f.length > 4 ? " many" : "") },
            f.slice(0, 9).map((a) => art(a, 32)),
          )
        : art(i as string, 88);
    const b: DockIcon = h(
      "button",
      {
        class: "di" + (on ? " run" : ""),
        "data-app": f ? null : i,
        "data-in": f ? f.join(" ") : null,
        "aria-label": f ? name + ", folder" : name,
        "aria-haspopup": f ? "true" : null,
        onclick: () => {
          if (b.skip) return void (b.skip = false);
          f ? unfold(b, i as DockFolder) : go(i as string, b);
        },
        oncontextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          hold(
            menu(
              b,
              f
                ? [
                    { label: "Open", icon: "folder", run: () => unfold(b, i as DockFolder) },
                    { label: "Take everything out", icon: "up", run: () => ungroup(i as DockFolder) },
                  ]
                : appMenu(i as string),
            ),
          );
        },
      },
      h("span", { class: "dt" }, pic),
      h("span", { class: "dl" }, name),
    ) as DockIcon;
    b.item = i;
    b.extra = extra;
    return b;
  }
  /* Windows without a place in the dock (Editor, New app, Problem) are at the end while they're open. */
  function draw() {
    const c = conf(),
      hop = row.querySelector<HTMLElement>(".hop")?.dataset.app,
      more = [...new Set(wins.map((w) => w.id))].filter((i) => !IDS.includes(i));
    items = c.items;
    const all = [...items, ...(more.length ? ["|", ...more] : [])],
      gaps = all.filter((i) => i === "|").length;
    size = Math.min(SIZE[c.size] || 48, Math.floor((innerWidth - 40 - gaps * 24) / (all.length - gaps)) - 8);
    el!.style.setProperty("--ds", size + "px");
    fill(
      row,
      all.map((i, n) => (i === "|" ? h("i", { class: "dsep" }) : one(i, n >= items.length))),
    );
    if (hop) row.querySelector(`[data-app="${hop}"]`)?.classList.add("hop");
    measure();
  }
  const PAD = 9,
    measure = () => {
      geo = ([...row.children] as DockIcon[]).map((e) => ({
        e,
        l: e.offsetLeft - PAD,
        w: e.offsetWidth,
        fix: e.localName === "i",
        t: e.querySelector(".dt"),
        n: e.querySelector(".dl"),
      }));
      box = el!.getBoundingClientRect().left + PAD;
      set();
    };

  /* ---------- growing ---------- */
  function set() {
    if (drag) return;
    const on = amp > 0.001;
    el!.classList.toggle("live", on);
    if (!on) {
      for (const g of geo) {
        g.e.style.transform = "";
        if (g.t) g.t.style.transform = g.n!.style.transform = "";
      }
      back.style.cssText = "";
      return;
    }
    const s = swell(geo, x - box, 0.62 * amp, size * 2.9);
    back.style.left = s.left + "px";
    back.style.right = "auto";
    back.style.width = s.width + PAD * 2 + "px";
    geo.forEach((g, i) => {
      const { k, dx } = s.at[i];
      g.e.style.transform = `translateX(${dx.toFixed(2)}px)`;
      if (g.t) {
        g.t.style.transform = `scale(${(k / 2).toFixed(4)})`;
        g.n!.style.transform = `translate(-50%,${((1 - k) * size).toFixed(1)}px)`;
      }
    });
  }
  function frame(t: number) {
    const d = Math.min(50, t - (last || t - 16));
    last = t;
    amp = still.matches ? aim : amp + (aim - amp) * (1 - Math.exp(-d / 26));
    if (Math.abs(aim - amp) < 0.004) amp = aim;
    set();
    raf = amp !== aim ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  }
  const wake = () => {
    raf ||= requestAnimationFrame(frame);
  };
  el!.addEventListener("pointermove", (e) => {
    if (drag || e.pointerType === "touch") return;
    x = e.clientX;
    aim = conf().grow && !fold ? 1 : 0;
    wake();
  });
  el!.addEventListener("pointerleave", () => {
    aim = 0;
    wake();
    later();
  });
  el!.addEventListener("animationend", (e) => (e.target! as HTMLElement).closest(".di")?.classList.remove("hop"));

  /* ---------- folders ---------- */
  const ungroup = (i: DockFolder) => {
    const c = conf().items,
      n = c.findIndex((o) => (o as DockFolder).apps && (o as DockFolder).apps.join() === i.apps.join());
    if (n >= 0) c.splice(n, 1, ...i.apps);
    setDock({ items: c });
  };
  function unfold(b: DockIcon, i: DockFolder) {
    const was = fold;
    was?.shut();
    if (was?.i === i) return;
    aim = 0;
    wake();
    const name = h("input", {
      class: "dname",
      value: i.name,
      "aria-label": "Folder name",
      spellcheck: "false",
      maxlength: "40",
      onkeydown: (e) => {
        if (e.key === "Enter") name.blur();
      },
      onchange: () => {
        const c = conf().items,
          o = c.find((y) => (y as DockFolder).apps?.join() === i.apps.join()) as DockFolder | undefined;
        if (o && name.value.trim()) {
          o.name = i.name = name.value.trim();
          setDock({ items: c });
        }
      },
    });
    const p = h(
      "div",
      { class: "dpop glass", role: "dialog", "aria-label": i.name },
      name,
      h(
        "div",
        { class: "dgrid" },
        i.apps.map((a) => {
          const e = h(
            "button",
            {
              class: of(a).length ? "run" : "",
              onclick: () => {
                shut();
                go(a);
              },
              oncontextmenu: (v) => {
                v.preventDefault();
                menu(
                  v,
                  appMenu(a)
                    .filter((m) => m)
                    .map((m) =>
                      (m as MenuItem).run
                        ? {
                            ...(m as MenuItem),
                            run: () => {
                              shut();
                              (m as MenuItem).run!();
                            },
                          }
                        : m,
                    ),
                );
              },
            },
            art(a, 56),
            h("span", reg.get(a)!.name),
          );
          return e;
        }),
      ),
    );
    const off = (e: PointerEvent) => {
        if (!p.contains(e.target as Node) && !b.contains(e.target as Node) && !(e.target! as HTMLElement).closest(".pop,dialog")) shut();
      },
      key = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          shut();
          b.focus();
        }
      },
      shut = () => {
        if (document.activeElement === name) name.blur();
        p.remove();
        fold = null;
        el!.classList.remove("fold");
        removeEventListener("pointerdown", off, true);
        removeEventListener("keydown", key, true);
        later();
      };
    document.getElementById("over")!.append(p);
    const r = b.getBoundingClientRect();
    p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left + r.width / 2 - p.offsetWidth / 2)) + "px";
    p.style.bottom = innerHeight - r.top + 14 + "px";
    fold = { i, shut };
    el!.classList.add("fold");
    addEventListener("pointerdown", off, true);
    addEventListener("keydown", key, true);
    p.querySelector("button")?.focus({ preventScroll: true });
  }

  /* ---------- rearranging: between two icons moves it there, resting on one makes a folder ---------- */
  row.addEventListener("pointerdown", (e) => {
    const b = (e.target! as HTMLElement).closest<DockIcon>(".di");
    if (e.button || !b || b.extra) return;
    const sx = e.clientX,
      sy = e.clientY;
    const move = (m: PointerEvent) => {
      if (!drag) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 7) return;
        fold?.shut();
        amp = aim = 0;
        set();
        drag = { b, at: 0, on: null, t: 0 } as unknown as Drag;
        b.setPointerCapture(e.pointerId);
        el!.classList.add("sort");
        b.classList.add("held");
        drag.g = geo.find((g) => g.e === b)!;
        drag.rest = geo.filter((g) => g.e !== b && !g.e.extra);
        drag.at = geo.indexOf(drag.g);
      }
      const px = m.clientX - box,
        w = drag.g.w;
      b.style.transform = `translate(${m.clientX - sx}px,${Math.min(20, m.clientY - sy)}px)`;
      let s = 0,
        at = 0,
        over = null as Spot | null;
      drag.rest.forEach((g: Spot, i) => {
        const l = s + (i >= drag!.at ? w : 0),
          c = l + g.w / 2;
        s += g.w;
        if (!g.fix && !(b.item as DockFolder).apps && Math.abs(px - c) < g.w * 0.27 && sy - m.clientY < 90) over = g;
        if (px > c + (i >= drag!.at ? -g.w * 0.27 : g.w * 0.27)) at = i + 1;
      });
      if (over !== drag.over) {
        drag.over = over;
        clearTimeout(drag.t);
        drag.on?.e.classList.remove("into");
        drag.on = null;
        if (over)
          drag.t = setTimeout(() => {
            drag!.on = over;
            over!.e.classList.add("into");
          }, 260);
      }
      if (!over) drag.at = at;
      s = 0;
      drag.rest.forEach((g: Spot, i) => {
        g.e.style.transform = `translateX(${s + (i >= drag!.at ? w : 0) - g.l}px)`;
        s += g.w;
      });
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      if (!drag) return;
      const d = drag as Drag;
      drag = null;
      clearTimeout(d.t);
      el!.classList.remove("sort");
      b.skip = true;
      setTimeout(() => (b.skip = false));
      const l = d.rest.map((g: Spot) => (g.fix ? "|" : g.e.item));
      if (d.on) {
        const n = d.rest.indexOf(d.on),
          t = l[n];
        l[n] = (t as DockFolder).apps
          ? { ...(t as DockFolder), apps: [...(t as DockFolder).apps, b.item as string] }
          : { name: "Folder", apps: [t as string, b.item as string] };
      } else l.splice(d.at, 0, b.item);
      setDock({ items: l });
      draw();
      later();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  });

  /* ---------- out of the way: always, or while a window is snapped ---------- */
  let t = 0,
    held = 0;
  const hold = (close: () => void) => {
    held++;
    const i = setInterval(() => {
      if (!document.querySelector(".pop.menu")) {
        clearInterval(i);
        held--;
        later();
      }
    }, 120);
    return close;
  };
  const hides = () => conf().hide || wins.some((w) => !w.min && w.f),
    busy = () => drag || fold || held || el!.matches(":hover") || edge.matches(":hover") || el!.querySelector(":focus-visible"),
    later = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (!busy()) el!.classList.remove("up");
      }, 240);
    };
  const shy = () => {
    const v = hides();
    el!.classList.toggle("shy", v);
    edge.hidden = !v;
    if (!v) el!.classList.remove("up");
  };
  edge.addEventListener("pointerenter", () => {
    if (!document.body.classList.contains("dragging")) {
      clearTimeout(t);
      el!.classList.add("up");
      later();
    }
  });
  edge.addEventListener("pointerleave", later);
  el!.addEventListener("focusin", () => el!.querySelector(":focus-visible") && el!.classList.add("up"));
  el!.addEventListener("focusout", later);
  el!.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    hold(menu(e, dockMenu()));
  });

  live.on("wins", () => {
    shy();
    const s = wins.map((w) => w.id + w.name).join();
    if (s !== sig && !drag) {
      sig = s;
      draw();
    }
  });
  let was = "";
  live.on("settings", () => {
    shy();
    const s = JSON.stringify(conf());
    if (s !== was) {
      was = s;
      fold?.shut();
      draw();
    }
  });
  addEventListener("resize", () => (drag ? measure() : draw()));
  draw();
  shy();
}
