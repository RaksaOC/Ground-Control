import { h, live, gc, fill, icon, btn, tabs, pct } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { nice, needs, troubles } from "../services/brain.js";
import { enter } from "../services/past.js";
import { skel, empty, fail } from "../lib/states.js";
import type { DesktopApp, WinArgs } from "../models/ui.js";
import type { PastEvent, Range } from "../../models/record.js";
/* What happened and when: the readings on top, the events below, both on the same clock. */
const N: Record<string, string> = {
  "container.act": "Container",
  "app.create": "New app",
  "app.pause": "Deploy switch",
  "app.save": "Edited app settings",
  "app.compose": "App",
  "app.deploy": "Deployed",
  clean: "Cleaned up",
  "files.write": "Edited a file",
  "files.mkdir": "New folder",
  "files.create": "New file",
  "files.move": "Moved",
  "files.copy": "Copied",
  "files.chmod": "Changed permissions",
  "files.trash": "Moved to trash",
  "files.emptyTrash": "Emptied the trash",
  "files.upload": "Uploaded",
  "pg.write": "Changed a database",
  "units.act": "Service",
  "cron.write": "Edited cron",
  "image.rm": "Deleted an image",
  "volume.rm": "Deleted a volume",
  "fw.add": "Firewall rule",
  "fw.del": "Deleted a firewall rule",
  "fw.ban": "Banned",
  "fw.unban": "Unbanned",
  "proc.kill": "Stopped a process",
  "power.reboot": "Restarted the server",
  "rec.on": "Turned the recorder on",
  "rec.off": "Turned the recorder off",
  "backup.restore": "Restored a backup",
  "gh.addBuild": "Added a build to a repo",
};
const DID: Record<string, string> = {
  start: "started",
  stop: "stopped",
  restart: "restarted",
  kill: "force stopped",
  rm: "removed",
  pause: "paused",
  unpause: "continued",
};
const TABS = ["Day", "Week", "Month"],
  LEN = [86400, 7 * 86400, 31 * 86400],
  ONLY = ["Everything", "Problems", "Deploys", "Yours"],
  KIND = [null, "bad", "deploy", "you"];
const LANES: [name: string, get: (reading: Reading) => number][] = [
  ["Processor", (p) => p[1]],
  ["Memory", (p) => p[2]],
  ["Disk", (p) => (100 * p[3]) / (p[3] + p[4] || 1)],
];
const NS = "http://www.w3.org/2000/svg",
  mk = (t: string, a: Record<string, string | number>) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, a[k as keyof typeof a]);
    return e;
  };
const hm = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  day = (t: number) => {
    const d = new Date(t * 1000),
      n = new Date(),
      y = new Date(n);
    y.setDate(n.getDate() - 1);
    return d.toDateString() === n.toDateString()
      ? "Today"
      : d.toDateString() === y.toDateString()
        ? "Yesterday"
        : d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  };
/** A reading: when, then how busy each thing was. */
type Reading = number[];
/** The readings on screen. `bad`: they couldn't be read. */
type Readings = Range & { bad?: boolean };
/** An event with the words for it. */
interface Happening extends PastEvent {
  text?: string;
  sub: string;
  full?: string;
}
/** The same thing several times in a row on one day. */
interface Group {
  e: Happening;
  n: number;
  first: number;
  ids: string[];
}
interface Row extends HTMLElement {
  g?: Group;
}
/* The same event in words for people. */
const ENDED: Record<string, string> = {
  "exit-code": "It ended with an error.",
  timeout: "It took too long.",
  "oom-kill": "It ran out of memory.",
  signal: "It was killed.",
  "core-dump": "It crashed.",
};
const word = (e: PastEvent): Happening => {
  if (e.kind !== "you")
    return { ...e, text: e.who ? e.title!.replace(e.who, () => nice(e.who!)) : e.title, sub: ENDED[e.why!] || e.why || "" };
  const a = Object.fromEntries(
      (e.what || "").split("  ").map((s) => {
        const i = s.indexOf(": ");
        return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 2)];
      }),
    ),
    n = a.id || a.unit,
    d = DID[a.act];
  return {
    ...e,
    who: e.op === "container.act" ? a.id : undefined,
    text: (n && d ? `You ${d} ${nice(n)}` : N[e.op!] || e.op) + (e.ok ? "" : ", but it failed"),
    sub: e.why || (n && d ? "" : e.what) || "",
    full: e.what,
  };
};

export default {
  id: "timeline",
  name: "Timeline",
  icon: "past",
  hue: 75,
  w: 960,
  h: 660,
  open(w, args) {
    let tab = 0,
      only = 0,
      who = "",
      from = 0,
      to = 1,
      data: Readings | null = null,
      all: Happening[] | null = null,
      err = "",
      seq = 0,
      opened = "",
      sig = "",
      dead = false;
    const x = (t: number) => (100 * (t - from)) / (to - from);
    const vals = LANES.map(() => h("b")),
      svgs = LANES.map(([n]) => mk("svg", { viewBox: "0 0 1000 100", preserveAspectRatio: "none", role: "img", "aria-label": n })),
      dots = h("div", { class: "tl-dots" }),
      axis = h("div", { class: "tl-axis" }),
      rule = h("i", { class: "crule", hidden: true }),
      tip = h("div", { class: "ctip", hidden: true }),
      gone = h("div", { class: "tl-gone mut", hidden: true });
    const plot = h("div", { class: "tl-plot" }, svgs, dots, axis, rule, tip, gone),
      top = h(
        "div",
        { class: "tl-top" },
        h(
          "div",
          { class: "tl-names" },
          LANES.map(([n]) => h("span", n)),
          h("span", "Events"),
        ),
        plot,
        h("div", { class: "tl-vals" }, vals),
      ),
      chip = h("div", { class: "bari", hidden: true }),
      list = h("div", { class: "pad tl-list" });
    const seg = tabs(TABS, (i) => {
        tab = i;
        data = all = null;
        load();
      }),
      sel = tabs(ONLY, (i) => {
        only = i;
        draw(true);
      });
    w.tools.append(seg, sel);
    w.body.append(top, chip, list);

    const shown = () =>
        (all || []).filter(
          (e) => e.t >= from && (!only || e.kind === KIND[only] || (only === 2 && /^Deploy of /.test(e.title!))) && (!who || e.who === who),
        ),
      near = (t: number, max: number) => {
        let b: Reading | null = null;
        for (const p of data?.pts || []) if (Math.abs(p[0] - t) <= max && (!b || Math.abs(p[0] - t) < Math.abs(b[0] - t))) b = p;
        return b;
      };
    const read = (p: Reading | null | undefined) => vals.forEach((b, i) => (b.textContent = p ? pct(LANES[i][1](p)) : "–")),
      rest = () => {
        rule.hidden = tip.hidden = true;
        read(data?.pts.at(-1));
      };
    function lanes() {
      const pts = data?.pts || [],
        cut = (data?.step || 60) * 2.5;
      gone.hidden = !data || data.bad || pts.length > 0;
      gone.textContent = data ? "No readings for this time. They're kept from now on, one a minute." : "";
      LANES.forEach(([, get], i) => {
        const runs: Reading[][] = [];
        for (const p of pts) {
          if (!runs.length || p[0] - runs.at(-1)!.at(-1)![0] > cut) runs.push([]);
          runs.at(-1)!.push(p);
        }
        const X = (p: Reading) => (x(p[0]) * 10).toFixed(1),
          Y = (p: Reading) => (98 - 0.96 * Math.min(100, Math.max(0, get(p)))).toFixed(1),
          one = (r: Reading[]) =>
            (r.length > 1 ? r : [r[0], [r[0][0] + (to - from) / 900, ...r[0].slice(1)]]).map((p) => X(p) + "," + Y(p)).join("L");
        svgs[i].replaceChildren(
          mk("line", { x1: 0, x2: 1000, y1: 98, y2: 98, class: "grid" }),
          mk("path", { class: "area s0", d: runs.map((r) => `M${X(r[0])},98L${one(r)}L${X(r.at(-1)!)},98Z`).join("") }),
          mk("path", { class: "line s0", d: runs.map((r) => "M" + one(r)).join("") }),
        );
      });
      const marks: HTMLElement[] = [],
        d = new Date(from * 1000);
      if (tab) d.setHours(24, 0, 0, 0);
      else d.setMinutes(60, 0, 0);
      for (; +d / 1000 < to; tab ? d.setDate(d.getDate() + (tab === 1 ? 1 : 5)) : d.setHours(d.getHours() + 1))
        if (tab || d.getHours() % 4 === 0) {
          const p = x(+d / 1000);
          if (p > 3 && p < 97)
            marks.push(
              h(
                "span",
                { style: { left: p + "%" } },
                tab === 1
                  ? d.toLocaleDateString([], { weekday: "short" })
                  : tab
                    ? d.toLocaleDateString([], { day: "numeric", month: "short" })
                    : hm(+d / 1000),
              ),
            );
        }
      fill(axis, marks);
      rest();
    }
    /* The half hour before: things it needs, itself, and the server as a whole. */
    function before(e: Happening, t0: number) {
      const dep = e.who ? needs(e.who) : [],
        l = all!
          .filter((o) => o.t >= t0 - 1800 && o.t < t0 && o.kind !== "ok" && (!e.who || !o.who || o.who === e.who || dep.includes(o.who)))
          .slice(-8),
        out: { t: number; kind: string; text?: string; sub?: string }[] = l.map((o) => ({
          t: o.t,
          kind: o.kind,
          text: o.text,
          sub: o.sub,
        }));
      const step = data?.step || 60,
        ps = (data?.pts || []).filter((p: Reading) => p[0] > t0 - Math.max(1800, step) && p[0] <= t0 + step),
        hi = (f: (reading: Reading) => number) => ps.reduce<Reading | null>((b, p) => (!b || f(p) > f(b) ? p : b), null);
      for (const [i, lim, say] of [
        [2, 95, "The disk was % full"],
        [1, 92, "Memory was % full"],
        [0, 90, "The processor was % busy"],
      ] as [number, number, string][]) {
        const f = LANES[i][1],
          p = hi(f);
        if (p && f(p) >= lim) out.push({ t: Math.min(p[0], t0), kind: "warn", text: say.replace("%", Math.round(f(p)) + "%") });
      }
      return out.sort((a, b) => a.t - b.t);
    }
    const dot = (k: string) => h("i", { class: "dot tl-" + k });
    function detail(g: Group) {
      const e = g.e,
        t0 = g.first,
        l = before(e, t0),
        cure =
          e.kind === "bad" &&
          !live.past &&
          troubles().find((y) => y.id === "ctr:" + e.who || y.id === "unit:" + e.who || y.hit?.includes(e.who!));
      return h(
        "div",
        { class: "tl-more" },
        (e.sub || e.full) && h("p", { class: "sel" }, e.sub || e.full),
        e.about && h("p", { class: "mut" }, "The time is rough. There were no readings right before it."),
        g.n > 1 && h("p", { class: "mut" }, `${g.n} times, from ${hm(t0)} to ${hm(e.t)}.`),
        e.kind !== "you" && [
          h("h4", "Just before"),
          l.length
            ? l.map((o) => h("div", { class: "tl-b" }, h("time", hm(o.t)), dot(o.kind), h("span", o.text, o.sub && h("small", o.sub))))
            : h("p", { class: "mut" }, "Nothing else is known to have happened in the half hour before."),
        ],
        h(
          "div",
          { class: "tl-acts" },
          cure && h("button", { class: "lnk", onclick: () => open("fix", { id: cure.id }) }, "Fix it"),
          e.kind === "bad" &&
            h(
              "button",
              {
                class: "lnk",
                onclick: () =>
                  open("ask", {
                    q: `Why did this happen: "${e.title}" on ${new Date(t0 * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}?`,
                    send: true,
                  }),
              },
              "Ask why",
            ),
          e.who && who !== e.who && h("button", { class: "lnk", onclick: () => only1(e.who!) }, `Only ${nice(e.who)}`),
          data!.first > 0 &&
            e.t >= data!.first &&
            h("button", { class: "lnk", onclick: () => enter(Math.round(e.t) + 60) }, "See the desktop then"),
        ),
      );
    }
    const id = (e: Happening) => [e.kind, e.text, Math.round(e.t)].join("|"),
      only1 = (n: string) => {
        who = n || "";
        chip.hidden = !who;
        fill(
          chip,
          who && [
            h("span", { class: "mut" }, "Only"),
            h("b", nice(who)),
            h("span", { class: "sp" }),
            btn("Show everything", () => only1("")),
          ],
        );
        draw(true);
      };
    function draw(force?: boolean) {
      const l = shown(),
        s = JSON.stringify([from, only, who, l.map(id), data?.first, err]);
      lanes();
      fill(
        dots,
        l.map((e) => h("i", { class: "tl-" + e.kind, style: { left: x(e.t) + "%" } })),
      );
      if (s === sig && !force) return;
      sig = s;
      if (!all)
        return fill(
          list,
          err
            ? fail(err, () => {
                err = "";
                draw(true);
                load();
              })
            : skel.rows(8, 0),
        );
      if (!l.length)
        return fill(
          list,
          empty(
            who
              ? `Nothing happened to ${nice(who)}`
              : ["Nothing happened", "No problems", "No deploys", "You changed nothing from here"][only],
            { text: "In the last " + ["day", "week", "month"][tab] + "." },
          ),
        );
      const gs: Group[] = [];
      for (const e of [...l].reverse()) {
        const g = gs.at(-1);
        if (g && g.e.kind === e.kind && g.e.text === e.text && day(g.e.t) === day(e.t)) {
          g.n++;
          g.first = e.t;
          g.ids.push(id(e));
        } else gs.push({ e, n: 1, first: e.t, ids: [id(e)] });
      }
      const y = list.scrollTop;
      let was = "";
      fill(
        list,
        gs.map((g) => {
          const e = g.e,
            D = day(e.t),
            head = D !== was && h("h4", { class: "sec" }, (was = D)),
            box: Row = h("div", { class: "tl-e" }),
            on = () => g.ids.includes(opened);
          const row = h(
            "button",
            {
              class: "nav",
              "aria-expanded": String(on()),
              title: e.who && nice(e.who) !== e.who ? e.who : null,
              onclick: () => {
                const was = on();
                list.querySelectorAll(".tl-more").forEach((m) => m.remove());
                list.querySelectorAll("[aria-expanded=true]").forEach((b) => b.setAttribute("aria-expanded", "false"));
                opened = was ? "" : g.ids[0];
                if (!was) {
                  row.setAttribute("aria-expanded", "true");
                  box.append(detail(g));
                  box.scrollIntoView({ block: "nearest" });
                }
              },
              onpointerenter: () => {
                rule.hidden = false;
                rule.style.left = x(e.t) + "%";
              },
              onpointerleave: rest,
            },
            h("time", hm(e.t)),
            dot(e.kind),
            h("span", e.text, e.sub && h("small", e.sub)),
            g.n > 1 && h("b", { class: "tagx" }, "×" + g.n),
            icon("right", 13),
          );
          box.append(row);
          box.g = g;
          if (on()) box.append(detail(g));
          return [head, box];
        }),
      );
      list.scrollTop = y;
    }
    const hit = (ev: PointerEvent) => {
      const r = plot.getBoundingClientRect(),
        f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)),
        t = from + f * (to - from),
        e = shown().reduce<Happening | null>((b, o) => (Math.abs(o.t - t) < Math.abs((b?.t ?? 1e12) - t) ? o : b), null);
      return { t, f, e: e && (Math.abs(e.t - t) / (to - from)) * r.width < 7 ? e : null };
    };
    plot.addEventListener("pointermove", (ev) => {
      const { t, f, e } = hit(ev),
        at = e ? e.t : t;
      read(near(at, (data?.step || 60) * 1.5));
      rule.hidden = tip.hidden = false;
      rule.style.left = (e ? x(e.t) : f * 100) + "%";
      fill(
        tip,
        h(
          "small",
          (tab ? new Date(at * 1000).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) + " " : "") + hm(at),
        ),
        e && h("div", e.text),
      );
      tip.style.left = `clamp(0px, calc(${f * 100}% - ${tip.offsetWidth / 2}px), calc(100% - ${tip.offsetWidth}px))`;
    });
    plot.addEventListener("pointerleave", rest);
    plot.addEventListener("click", (ev) => {
      const { e } = hit(ev);
      if (!e) return;
      const b = ([...list.children] as Row[]).find((n) => n.g?.ids.includes(id(e)));
      if (!b) return;
      if (!b.g!.ids.includes(opened)) (b.firstChild! as HTMLElement).click();
      b.scrollIntoView({ block: "center" });
      (b.firstChild! as HTMLElement).focus({ preventScroll: true });
    });

    async function load() {
      const n = ++seq,
        b = Math.floor(Date.now() / 1000),
        a = b - LEN[tab],
        ok = () => n === seq && !dead;
      [from, to] = [a, b];
      draw();
      gc.range(a, b).then(
        (r) => {
          if (ok()) {
            data = r;
            draw(true);
          }
        },
        () => ok() && ((data = { pts: [], step: 60, first: 0, bad: true }), draw()),
      );
      try {
        const l = await gc.events(a, b);
        if (!ok()) return;
        err = "";
        all = l.map(word);
      } catch (e) {
        if (!ok()) return;
        err = (e as Error).message;
        all ||= null;
      }
      draw(true);
    }
    const take = (a: WinArgs) => {
      if (a.who !== undefined) only1(a.who);
      const i = TABS.indexOf(a.tab!),
        k = ONLY.indexOf(a.tab!);
      if (k >= 0) sel.set(k);
      if (i >= 0) seg.set(i);
    };
    w.reuse = take;
    w.keys = { "cmd+r": load };
    w.on("record", load);
    w.on("activity", load);
    w.on("map", () => draw(true));
    w.on("past", () => draw(true));
    let host = live.info?.host;
    w.on("info", (i) => {
      if (i.host !== host) {
        host = i.host;
        all = data = null;
      }
      load();
    });
    const every = setInterval(() => {
      if (!w.min) load();
    }, 300e3);
    w.onClose(() => {
      dead = true;
      clearInterval(every);
    });
    take(args);
    if (!seq) load();
  },
} satisfies DesktopApp;
