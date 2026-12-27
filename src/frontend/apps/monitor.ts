import { h, live, chart, fill, bytes, pct, span, icon, meter } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { troubles } from "../services/brain.js";
import { skel, gate, waits } from "../lib/states.js";
import type { DesktopApp } from "../models/ui.js";
import type { Tick } from "../../models/live.js";
export default {
  id: "monitor",
  name: "Monitor",
  icon: "monitor",
  hue: 250,
  w: 980,
  h: 680,
  open(w) {
    const memp = (t: Tick) => 100 * (1 - t.mem.avail / t.mem.total);
    const cs = [
      chart({ title: "Processor", series: [{ name: "Processor", get: (t) => t.cpu }], max: 100, fmt: pct }),
      chart({ title: "Memory", series: [{ name: "Memory", get: memp }], max: 100, fmt: pct }),
      chart({
        title: "Network",
        series: [
          { name: "In", get: (t) => t.net[0] },
          { name: "Out", get: (t) => t.net[1] },
        ],
        fmt: (v) => bytes(v) + "/s",
      }),
      chart({
        title: "Disk activity",
        series: [
          { name: "Read", get: (t) => t.rw[0] },
          { name: "Write", get: (t) => t.rw[1] },
        ],
        fmt: (v) => bytes(v) + "/s",
      }),
    ];
    const st = h("div", { class: "stats4" }),
      tr = h("div"),
      top = h("section", { class: "card" }),
      inf = h("section", { class: "card" });
    const page = h(
      "div",
      { class: "pad" },
      tr,
      st,
      h(
        "div",
        { class: "grid two" },
        cs.map((c) => c.el),
      ),
      h("div", { class: "grid", style: { "margin-top": "12px" } }, top, inf),
    );
    w.body.append(page);
    const wait = () =>
      (w.body.firstChild as HTMLElement)?.dataset?.wait
        ? true
        : h(
            "div",
            { class: "pad", "data-wait": "1" },
            h("div", { class: "stats4" }, skel.stats(5)),
            h(
              "div",
              { class: "grid two" },
              [0, 1, 2, 3].map(() =>
                h("section", { class: "card" }, skel.bar(76, 12), h("div", { style: { height: "12px" } }), skel.bar("100%", 120)),
              ),
            ),
            h("div", { class: "grid", style: { "margin-top": "12px" } }, h("section", { class: "card" }, skel.duo(7)), skel.kv(7)),
          );
    let on = "";
    const show = (el: HTMLElement) => {
      const k = el === page ? "page" : el.dataset.wait ? "wait" : live.conn.state;
      if (k === on) return;
      on = k;
      fill(w.body, el);
    }; // the page itself stays the same one
    const stat = (n: string, v: string | number, s: string, g: Parameters<typeof open>) =>
      h(
        "button",
        { class: "card stat", style: { "text-align": "left" }, onclick: () => open(...g) },
        h("small", n),
        h("b", v),
        h("small", s),
      );
    const tick = () => {
      const t = live.tick,
        i = live.info,
        g = gate("tick", wait) || (!i && wait());
      if (g) return g !== true && show(g as HTMLElement);
      show(page);
      cs.forEach((c) => c.set(live.hist));
      const up = live.ctr.filter((c) => c.state === "running").length;
      fill(
        st,
        stat("Containers", `${up} / ${live.ctr.length}`, "running", ["containers"]),
        stat("Load", t!.load[0], `${i!.cores} processors`, ["activity"]),
        stat("Disk", Math.round((100 * t!.disk.used) / (t!.disk.used + t!.disk.avail)) + "%", bytes(t!.disk.avail) + " free", ["storage"]),
        stat(
          "Swap",
          t!.mem.swapTotal ? Math.round(100 * (1 - t!.mem.swapFree / t!.mem.swapTotal)) + "%" : "Off",
          t!.mem.swapTotal ? bytes(t!.mem.swapFree) + " free" : "",
          ["activity", { by: "mem" }],
        ),
        stat("Up", t!.up == null ? "–" : span(t!.up), "since restart", ["settings", { tab: "Server" }]),
      );
      const l = live.ctr
          .filter((c) => t!.ctr[c.id])
          .sort((a, b) => t!.ctr[b.id][1] - t!.ctr[a.id][1])
          .slice(0, 7),
        m = l.length ? t!.ctr[l[0].id][1] : 1;
      fill(
        top,
        h("h4", { style: { "margin-bottom": "8px" } }, "Most memory"),
        l.map((c) =>
          h(
            "button",
            {
              class: "duo",
              style: { "grid-template-columns": "minmax(0,1fr) 110px 74px" },
              onclick: () => open("containers", { name: c.name }),
            },
            h("span", { style: { overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" } }, c.name),
            meter((100 * t!.ctr[c.id][1]) / m, 101, 101),
            h("span", bytes(t!.ctr[c.id][1])),
          ),
        ),
        !l.length && (waits("ctr") === "wait" ? skel.duo(5) : h("p", { class: "mut" }, "Nothing is running.")),
      );
      fill(
        inf,
        h("h4", { style: { "margin-bottom": "10px" } }, "Server"),
        h(
          "dl",
          { class: "kv" },
          [
            ["Name", i!.host],
            ["System", i!.os],
            ["Kernel", i!.kernel],
            ["Processor", `${i!.cores} × ${i!.cpu || i!.arch}`],
            ["Memory", bytes(t!.mem.total)],
            ["Waiting on disk", pct(t!.io)],
            ["Taken by the host", pct(t!.steal)],
          ].map(([a, b]) => [h("dt", a), h("dd", b)]),
        ),
      );
      need();
    };
    let sig: string;
    const need = () => {
      const x = troubles(),
        k = JSON.stringify(x);
      if (k === sig) return;
      sig = k;
      fill(
        tr,
        x.length > 0 &&
          h(
            "section",
            { class: "card", style: { "margin-bottom": "12px" } },
            h("h4", { style: { "margin-bottom": "4px" } }, "Needs attention"),
            x.map((p) =>
              h(
                "button",
                { class: "nav", onclick: () => open("fix", { id: p.id }) },
                h("i", { class: "dot " + p.level }),
                h("span", p.text, p.sub && h("small", p.sub)),
                icon("right", 14),
              ),
            ),
          ),
      );
    };
    w.on("tick", tick);
    w.on("ctr", tick);
    w.on("sys", need);
    w.on("map", need);
    w.on("past", tick);
    w.on("conn", tick);
    w.on("info", tick);
    tick();
  },
} satisfies DesktopApp;
