import { h, live, fill, art, btn, ctr, pill } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { kind, nice, needs, users, list, mapReady, mapError, mapAgain, troubles, get, down } from "../services/brain.js";
import { graph, NODE } from "../services/graph.js";
import { skel, empty, fail, waits, away } from "../lib/states.js";
import type { Win } from "../models/ui.js";
import type { Edge } from "../services/graph.js";
import type { Container } from "../../models/live.js";
/* What uses what: from the apps on the left to the databases on the right. A line means the left one uses the right one.
   Drag to look around, pinch or Cmd+scroll to zoom. Where things go is worked out in graph.js. */
const NS = "http://www.w3.org/2000/svg",
  mk = (t: string, a: { class?: string; width?: number; height?: number; "aria-hidden"?: string; d?: string }) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, String(a[k as keyof typeof a]!));
    return e;
  },
  lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** One container on the map: its box, the words in it and where it is. */
interface MapNode {
  b: HTMLElement;
  s: HTMLElement;
  x: number;
  y: number;
}

export function mapView(w: Win) {
  const view = h("div", { class: "mp-v" }),
    zoom = h(
      "div",
      { class: "mp-z", hidden: true },
      btn("", () => near(1 / 1.25), { icon: "min", name: "Zoom out" }),
      btn(
        "Fit",
        () => {
          mine = false;
          seat(true);
        },
        { title: "Show everything" },
      ),
      btn("", () => near(1.25), { icon: "plus", name: "Zoom in" }),
    ),
    foot = h("div", { class: "mp-f", hidden: true }),
    el = h(
      "div",
      {
        class: "mp",
        onkeydown: (e) => {
          if (e.key === "Escape" && sel) {
            e.stopPropagation();
            pick("");
          }
        },
      },
      h("div", { class: "mp-w" }, view, zoom),
      foot,
    );
  let sel = "",
    q = "",
    sig = "",
    foots = "",
    nodes = new Map<string, MapNode>(),
    lines: { a: string; b: string; p: SVGElement }[] = [],
    inner: HTMLDivElement | null = null,
    size = { w: 1, h: 1 },
    mine = false,
    X = 0,
    Y = 0,
    Z = 1;
  const edges = () => {
    const seen = new Set(),
      on = new Set(live.ctr.map((c) => c.name));
    return live.map
      .filter(([a, b]) => a !== b && on.has(a) && on.has(b) && !seen.has(a + " " + b) && seen.add(a + " " + b))
      .map(([a, b]): Edge => [a, b]);
  };
  const pick = (n: string) => {
    sel = n === sel ? "" : n;
    state();
  };

  /* ---------- looking around ---------- */
  const show = (glide?: boolean | undefined) => {
    inner!.classList.toggle("glide", !!glide);
    inner!.style.transform = `translate(${X}px,${Y}px) scale(${Z})`;
    view.style.backgroundPosition = `${X}px ${Y}px`;
    view.style.backgroundSize = 26 * Z + "px " + 26 * Z + "px";
  };
  const seat = (glide?: boolean) => {
    if (!inner || !view.clientWidth) return;
    const W = view.clientWidth,
      H = view.clientHeight;
    Z = lim(Math.min((W - 56) / size.w, (H - 56) / size.h), 0.35, 1.15);
    X = Math.max(28, (W - size.w * Z) / 2);
    Y = Math.max(28, (H - size.h * Z) / 2);
    show(glide);
  };
  const zoomAt = (k: number, cx: number, cy: number, glide?: boolean) => {
      const z = lim(Z * k, 0.3, 2);
      X = cx - ((cx - X) * z) / Z;
      Y = cy - ((cy - Y) * z) / Z;
      Z = z;
      mine = true;
      hold();
      show(glide);
    },
    near = (k: number) => inner && zoomAt(k, view.clientWidth / 2, view.clientHeight / 2, true);
  const hold = () => {
    const m = 80;
    X = lim(X, m - size.w * Z, view.clientWidth - m);
    Y = lim(Y, m - size.h * Z, view.clientHeight - m);
  }; // never lost off the side
  view.addEventListener(
    "wheel",
    (e) => {
      if (!inner) return;
      e.preventDefault();
      const r = view.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) return zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.004)), e.clientX - r.left, e.clientY - r.top);
      X -= e.deltaX;
      Y -= e.deltaY;
      mine = true;
      hold();
      show();
    },
    { passive: false },
  );
  view.addEventListener("pointerdown", (e) => {
    if (e.button || !inner) return;
    const x = e.clientX - X,
      y = e.clientY - Y,
      sx = e.clientX,
      sy = e.clientY;
    let on = false;
    const mv = (m: PointerEvent) => {
        if (!on && Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
        if (!on) {
          on = true;
          view.setPointerCapture(e.pointerId);
          view.classList.add("pan");
        }
        X = m.clientX - x;
        Y = m.clientY - y;
        mine = true;
        hold();
        show();
      },
      up = () => {
        removeEventListener("pointermove", mv);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        view.classList.remove("pan");
        if (on) {
          view.moved = true;
          setTimeout(() => (view.moved = false));
        }
      };
    addEventListener("pointermove", mv);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  });
  view.addEventListener("click", () => {
    if (!view.moved && sel) pick("");
  });
  view.addEventListener("scroll", () => {
    view.scrollTop = view.scrollLeft = 0;
  });
  view.addEventListener("focusin", (e) => {
    const o = (e.target! as HTMLElement).matches?.(".mp-n:focus-visible") && nodes.get((e.target! as HTMLElement).dataset.n!);
    if (!o) return;
    const x = X + o.x * Z,
      y = Y + o.y * Z;
    if (x < 8 || y < 8 || x + NODE.w * Z > view.clientWidth - 8 || y + NODE.h * Z > view.clientHeight - 8) {
      X += view.clientWidth / 2 - x - (NODE.w * Z) / 2;
      Y += view.clientHeight / 2 - y - (NODE.h * Z) / 2;
      mine = true;
      show(true);
    }
  });

  /* ---------- drawing ---------- */
  const about = (c: Container) => ctr.sites(c)[0] || kind(c) || (c.service && c.service !== c.name ? c.service : "");
  function build() {
    const es = edges(),
      names = live.ctr.map((c) => c.name).sort((a, b) => nice(a).localeCompare(nice(b)));
    nodes = new Map();
    lines = [];
    inner = null;
    zoom.hidden = true;
    view.style.backgroundSize = "0 0";
    if (sel && !get(sel)) sel = "";
    const st = waits("ctr");
    if (st === "away" && !names.length) return fill(view, away());
    if (names.length && !mapReady() && mapError()) return fill(view, fail(mapError(), mapAgain));
    if (st || (names.length && !mapReady() && !es.length)) return fill(view, skeleton());
    if (!names.length) return fill(view, empty("Nothing to draw yet", { text: "Containers show up here with lines to what they use." }));
    const g = graph(names, es, {
        leaf: (n) => !!kind(get(n)!),
        shape: Math.max(1, (view.clientWidth || 900) / (view.clientHeight || 560)),
      }),
      svg = mk("svg", { class: "mp-s", width: g.w, height: g.h, "aria-hidden": "true" });
    size = g;
    lines = g.lines.map(({ a, b, d }) => {
      const p = mk("path", { d });
      svg.append(p);
      return { a, b, p };
    });
    inner = h(
      "div",
      { class: "mp-i", style: { width: g.w + "px", height: g.h + "px" } },
      svg,
      g.alone != null && h("h4", { style: { top: g.alone + "px" } }, es.length ? "On their own" : "Nothing here uses anything else"),
      names.map((n) => {
        const o = g.nodes.get(n),
          c = get(n),
          s = h("small"),
          b = h(
            "button",
            {
              class: "mp-n",
              title: n,
              "data-n": n,
              style: { left: o!.x + "px", top: o!.y + "px" },
              onclick: (e) => {
                e.stopPropagation();
                if (!view.moved) pick(n);
              },
              ondblclick: () => open("containers", { name: n }),
            },
            h(
              "i",
              { class: "mp-a" },
              art(kind(c!) ? "databases" : ctr.sites(c!).length ? "sites" : "containers", 30),
              h("i", { class: "dot" }),
            ),
            h("span", h("b", nice(n)), s),
          );
        nodes.set(n, { b, s, x: o!.x, y: o!.y });
        return b;
      }),
    );
    fill(view, inner);
    zoom.hidden = false;
    mine = false;
    seat();
    state();
  }
  const skeleton = () =>
    h(
      "div",
      { class: "skw mp-sk", role: "status", "aria-label": "Working out what uses what" },
      [3, 5, 2].map((n) =>
        h(
          "div",
          Array.from({ length: n }, () => h("div", { class: "mp-n" }, skel.bar(30, 30), h("span", skel.bar(92, 11), skel.bar(60, 8)))),
        ),
      ),
    );
  function state() {
    if (!inner) return void (foot.hidden = true);
    const tr = troubles().filter((t) => t.id.startsWith("ctr:")),
      bad = new Set(tr.map((t) => t.id.slice(4))),
      hurt = new Set(tr.flatMap((t) => [...t.hit!, ...(down(get(t.id.slice(4))) ? users(t.id.slice(4)) : [])]).filter((n) => !bad.has(n)));
    const below = sel ? new Set([sel, ...needs(sel)]) : null,
      above = sel ? new Set([sel, ...users(sel)]) : null,
      match = (n: string) =>
        !q ||
        (n + " " + nice(n) + " " + about(get(n) || ({ rules: [], image: "", name: "" } as unknown as Container))).toLowerCase().includes(q);
    for (const [n, { b, s }] of nodes) {
      const c = get(n);
      if (!c) continue;
      const [k, t] = ctr.state(c),
        say = k === "ok" ? about(c) : t;
      b.querySelector(".dot")!.className = "dot " + k;
      if (s.textContent !== say) s.textContent = say;
      b.classList.toggle("bad", bad.has(n));
      b.classList.toggle("hurt", hurt.has(n));
      b.classList.toggle("on", n === sel);
      b.classList.toggle("dim", (!!sel && !below!.has(n) && !above!.has(n)) || !match(n));
      b.setAttribute("aria-pressed", String(n === sel));
    }
    for (const { a, b, p } of lines) {
      const lit = sel && ((below!.has(a) && below!.has(b)) || (above!.has(a) && above!.has(b))),
        hit = (bad.has(b) && down(get(b))) || (hurt.has(b) && hurt.has(a));
      p.setAttribute("class", (hit ? "hit " : "") + (sel ? (lit ? "lit" : "dim") : q ? "dim" : ""));
      if (lit || (hit && !sel)) p.parentNode!.append(p);
    }
    const c = sel && get(sel);
    if (!c) {
      foots = "";
      foot.hidden = true;
      return;
    }
    const u = users(sel),
      d = [...new Set(lines.filter((e) => e.a === sel).map((e) => e.b))],
      t = tr.find((x) => x.id === "ctr:" + sel || x.hit!.includes(sel)),
      f = JSON.stringify([sel, ctr.state(c), u.length, d, t?.id, !!live.past]);
    foot.hidden = false;
    if (f === foots) return;
    foots = f;
    fill(
      foot,
      h("b", { title: sel }, nice(sel)),
      pill(ctr.state(c)),
      h("span", { class: "mut", title: u.map(nice).join(", ") || null }, u.length ? `Used by ${u.length}` : "Nothing uses it"),
      d.length > 0 && h("span", { class: "mut mp-u", title: d.map(nice).join(", ") }, "Uses " + list(d.map(nice))),
      h("span", { class: "sp" }),
      t && btn(live.past ? "See the problem" : "Fix", () => open("fix", { id: t.id }), { kind: "primary", icon: "wrench" }),
      btn("Open", () => open("containers", { name: sel })),
    );
  }
  /* The view can be taken off screen and put back, so it only works while it's shown and catches up when it returns. */
  const upd = () => {
    if (!el.isConnected && sig) return;
    const s = JSON.stringify([
      live.ctr.map((c) => c.name).sort(),
      live.map,
      mapReady(),
      !!mapError(),
      live.ctr.length ? "" : waits("ctr") + live.conn.state,
    ]);
    if (s !== sig) {
      sig = s;
      build();
    } else state();
  };
  const watch = new ResizeObserver(() => {
    if (el.isConnected && el.offsetWidth) {
      upd();
      if (inner) mine ? (hold(), show()) : seat();
    }
  });
  watch.observe(view);
  for (const k of ["ctr", "map", "past", "conn"] as const) w.on(k, upd);
  w.onClose(() => watch.disconnect());
  upd();
  return {
    el,
    find: (v: string) => {
      q = v.trim().toLowerCase();
      state();
    },
  };
}
