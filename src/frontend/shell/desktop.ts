/* The desktop: wallpaper, top bar, search (Cmd+K) and notifications. The dock is in dock.js, the widgets in board.js. */
import {
  h,
  icon,
  art,
  apply,
  gc,
  live,
  fill,
  menu,
  dialog,
  ask as askFor,
  toast,
  oops,
  bytes,
  when,
  ctr,
  saveSettings,
  meter,
  pickDemo,
  brand,
  MAC,
  useServer,
} from "../lib/core.js";
import { open, reg, focused, layout, arrange } from "./wm.js";
import { troubles } from "../services/brain.js";
import { enter } from "../services/past.js";
import { sky } from "./sky.js";
import { keys, run, help, justRan } from "./keys.js";
import { dock, IDS } from "./dock.js";
import { board } from "./board.js";
import { LOOKS } from "../lib/look.js";
import { welcome } from "./welcome.js";
import monitor from "../apps/monitor.js";
import timeline from "../apps/timeline.js";
import ask from "../apps/ask.js";
import fix from "../apps/fix.js";
import apps from "../apps/apps.js";
import newapp from "../apps/newapp.js";
import containers from "../apps/containers.js";
import logs from "../apps/logs.js";
import terminal from "../apps/terminal.js";
import files, { editor } from "../apps/files.js";
import databases from "../apps/databases.js";
import activity from "../apps/activity.js";
import services from "../apps/services.js";
import storage from "../apps/storage.js";
import security from "../apps/security.js";
import sites from "../apps/sites.js";
import settings from "../apps/settings.js";
import type { Trouble } from "../services/brain.js";
import type { Alert } from "../../models/bridge.js";
import type { SavedLayout } from "../../models/settings.js";
import type { DesktopApp, MenuEntry } from "../models/ui.js";
/* Problem, New app and Editor open from where they're needed, so they have no place in the dock. */
const ALL = [
  monitor,
  timeline,
  ask,
  apps,
  containers,
  logs,
  sites,
  databases,
  terminal,
  files,
  activity,
  services,
  storage,
  security,
  settings,
  editor,
  fix,
  newapp,
];
for (const a of ALL) reg.set(a.id, a as DesktopApp);
const APPS = IDS.map((i) => reg.get(i));
const $ = <T extends HTMLElement = HTMLElement>(i: string): T => document.getElementById(i) as T,
  root = document.documentElement;

/* ---------- theme and wallpaper ---------- */
const mq = matchMedia("(prefers-color-scheme: dark)");
export function paint() {
  const s = live.settings,
    dark = s.mode === "auto" ? mq.matches : s.mode !== "light",
    l = LOOKS.find((x) => x.id === s.look) || LOOKS[0];
  if (l.id) root.dataset.look = l.id;
  else delete root.dataset.look;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.glass = s.glass === false ? "off" : "on";
  $("wall").dataset.w = s.wall;
  live.fire("theme");
  gc.chrome?.(dark || l.id === "launch" ? "#ffffff" : "#000000").catch?.(() => {});
}
mq.addEventListener("change", paint);
const NS = "http://www.w3.org/2000/svg";
function wall() {
  // a planet with rings and a few stars, drawn in the theme's own colours
  const s = document.createElementNS(NS, "svg"),
    mk = (
      t: string,
      a: {
        class?: string;
        cx?: string | number;
        cy?: string | number;
        r?: string | number;
        opacity?: string | number;
        transform?: string;
        rx?: number;
        ry?: number;
        id?: string;
        offset?: number;
        x1?: number;
        y1?: number;
        x2?: number;
        y2?: number;
        "stop-color"?: string;
        fill?: string;
        stroke?: string;
        "stroke-width"?: number;
      },
      p: SVGElement = s,
    ) => {
      const e = document.createElementNS(NS, t);
      for (const k in a) e.setAttribute(k, a[k as keyof typeof a]!);
      p.append(e);
      return e;
    };
  s.setAttribute("viewBox", "0 0 1600 1000");
  s.setAttribute("preserveAspectRatio", "xMidYMid slice");
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const st = mk("g", { class: "stars" });
  for (let i = 0; i < 150; i++)
    mk(
      "circle",
      {
        cx: (rnd() * 1600).toFixed(0),
        cy: (rnd() * 1000).toFixed(0),
        r: (rnd() * 1.3 + 0.3).toFixed(1),
        opacity: (rnd() * 0.7 + 0.15).toFixed(2),
      },
      st,
    );
  const g = mk("g", { class: "orbits", transform: "rotate(-14 1180 1020)" });
  for (const [a, b] of [
    [620, 210],
    [790, 285],
    [980, 370],
    [1200, 470],
    [1430, 585],
    [1660, 700],
  ])
    mk("ellipse", { cx: 1180, cy: 1020, rx: a, ry: b }, g);
  const df = mk("radialGradient", { id: "pl", cx: 0.32, cy: 0.12, r: 0.8 });
  mk("stop", { class: "p0", offset: 0 }, df);
  mk("stop", { class: "p1", offset: 0.22 }, df);
  mk("stop", { class: "p2", offset: 0.8 }, df);
  mk("circle", { class: "planet", cx: 1180, cy: 1060, r: 420 });
  mk("circle", { class: "shade", cx: 1180, cy: 1060, r: 420 });
  mk("circle", { class: "moon", cx: 487, cy: 860, r: 15 });
  const eg = mk("linearGradient", { id: "er", x1: 0, y1: 0, x2: 0, y2: 1 });
  for (const [o, c] of [
    [0, "#1a1210"],
    [0.12, "#0b0c0d"],
    [1, "#050506"],
  ] as [number, string][])
    mk("stop", { offset: o, "stop-color": c }, eg);
  const e = mk("g", { class: "earth" });
  mk("circle", { cx: 800, cy: 2380, r: 1512, fill: "none", stroke: "#fff3dc", "stroke-width": 5, opacity: 0.9 }, e);
  mk("circle", { cx: 800, cy: 2380, r: 1510, fill: "url(#er)" }, e);
  $("wall").append(s);
}

/* ---------- top bar ---------- */
const go = (
    id: string,
    a?: {
      id?: string;
      run?: string;
      name?: string;
      container?: string;
      path?: string;
      tab?: string;
      view?: string;
      q?: string;
      send?: boolean;
    },
    fresh?: boolean,
  ) => open(id, a, fresh),
  prob = (t: Trouble) => go("fix", { id: t.id });
let lastError = "";
function bar() {
  const name = h(
    "button",
    {
      class: "bi an",
      onclick: (e) => {
        const w = focused();
        menu(
          e.currentTarget,
          w
            ? [
                { label: "New window", icon: "plus", k: "⌘N", disabled: !w.app.multi, run: () => run("new") },
                "-",
                { label: "Left half", icon: "panes", k: "⌃⌥←", run: () => run("left") },
                { label: "Right half", icon: "panes", k: "⌃⌥→", run: () => run("right") },
                { label: "All layouts", icon: "apps", k: "⌃⌥Z", run: () => run("layouts") },
                { label: "Fill the desktop", icon: "max", k: "⌃⌥↑", run: () => run("fill") },
                "-",
                { label: "Minimise", icon: "min", k: "⌘M", run: () => run("min") },
                { label: "Close", icon: "x", k: "⌘W", run: () => run("close") },
              ]
            : [
                { label: "Settings", icon: "slide", k: "⌘,", run: () => go("settings") },
                { label: "Shortcuts", icon: "logs", k: "⌘/", run: help },
                "-",
                ...views(),
              ],
        );
      },
    },
    "Ground Control",
  );
  const srv = h("button", {
    class: "bi",
    onclick: (e) =>
      menu(e.currentTarget, [
        { head: "Servers" },
        ...live.settings.servers.map((s) => ({
          label: s.name,
          icon: "server",
          on: s.id === live.settings.current,
          run: () => {
            if (s.id !== live.settings.current) useServer(s.id).catch(oops);
          },
        })),
        "-",
        { label: "Reconnect", icon: "redo", run: () => gc.retry() },
        { label: "Add a server…", icon: "plus", run: () => welcome(true) },
      ]),
  });
  const stats = h("button", { class: "bi stats", title: "Monitor", onclick: () => go("monitor") }),
    bell = h("button", { class: "bi", "aria-label": "Notifications", onclick: (e) => notices(e.currentTarget) }, icon("bell")),
    clock = h("button", { class: "bi clock", title: "Look back in time  ⇧⌘T", onclick: () => enter() });
  fill(
    $("bar"),
    h("span", { class: "tl" }),
    brand(17),
    name,
    srv,
    h("span", { class: "sp" }),
    stats,
    h("button", { class: "bi", title: "Search  ⌘K", "aria-label": "Search", onclick: search }, icon("search")),
    bell,
    clock,
  );
  const conn = () => {
    const c = live.conn,
      s = live.settings.servers.find((x) => x.id === live.settings.current);
    fill(
      srv,
      h("i", { class: "dot " + (c.state === "on" ? "ok" : c.state === "connecting" ? "warn" : "bad") }),
      s?.name || "No server",
      c.state === "connecting" && h("small", "connecting…"),
      c.state === "off" && h("small", "offline"),
    );
    srv.title = c.error || "";
  };
  live.on("conn", (c) => {
    conn();
    if (c.state === "off" && c.error && c.error !== lastError) toast(c.error, "bad", ["Try again", () => gc.retry()]);
    lastError = (c.state === "off" ? c.error : c.state === "on" ? "" : lastError)!;
  });
  conn();
  live.on("tick", (t) =>
    fill(
      stats,
      (
        [
          ["CPU", t.cpu],
          ["MEM", 100 * (1 - t.mem.avail / t.mem.total)],
          ["DISK", (100 * t.disk.used) / (t.disk.used + t.disk.avail)],
        ] as [string, number][]
      ).map(([n, v]) => h("span", h("small", n), Math.round(v) + "%", meter(v))),
    ),
  );
  live.on("wins", () => {
    name.textContent = focused()?.app.name || "Ground Control";
  });
  live.on("full", (f) => root.classList.toggle("fs", f));
  const tk = () => {
    clock.textContent = new Date(live.past ? live.past * 1000 : Date.now()).toLocaleString([], {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  tk();
  setInterval(tk, 5000);
  live.on("past", tk);
  const badge = () =>
      bell.classList.toggle(
        "has",
        live.alerts.some((a) => !a.seen),
      ),
    to = (a: Alert) => {
      const g = a.go;
      if (g?.[0] === "containers") {
        const t = troubles().find((x) => x.id === "ctr:" + g[1]!.name || x.hit?.includes(g[1]!.name as string));
        if (t) return prob(t);
      }
      if (g) go(...g);
    };
  live.on("alert", (a) => {
    live.alerts.unshift(a);
    live.alerts.length = Math.min(live.alerts.length, 60);
    badge();
    toast(a.title + (a.body ? ". " + a.body : ""), a.level === "ok" ? "ok" : "bad", a.go && ["Show", () => to(a)]);
  });
  function notices(at: EventTarget & HTMLButtonElement) {
    live.alerts.forEach((a) => (a.seen = true));
    badge();
    menu(
      at,
      live.alerts.length
        ? [
            { head: "Notifications" },
            ...live.alerts
              .slice(0, 14)
              .map((a) => ({ icon: a.level === "ok" ? "check" : "warn", label: a.title, k: when(a.at!), run: () => to(a) })),
            "-",
            {
              label: "Clear",
              icon: "trash",
              run: () => {
                live.alerts = [];
              },
            },
          ]
        : [{ head: "Nothing new" }, { label: "See what happened before", icon: "past", run: () => go("timeline") }],
    );
  }
}
/* Window layouts, saved by name. */
function views(): MenuEntry[] {
  const l = live.settings.layouts || [],
    put = (v: SavedLayout[]) => {
      live.settings.layouts = v;
      saveSettings({ layouts: v });
    };
  return [
    { head: "Window layouts" },
    ...l.map((x) => ({ label: x.name, icon: "panes", run: () => arrange(x.wins) })),
    {
      label: "Save this layout…",
      icon: "plus",
      disabled: !layout().length,
      run: async () => {
        const w = layout(),
          r = await askFor("Save this layout", [{ key: "n", label: "Name", hint: "Debugging" }]);
        if (r) {
          put([...l.filter((x) => x.name !== r.n), { name: r.n, wins: w }]);
          toast("Saved. It's in search too.", "ok");
        }
      },
    },
    l.length > 0 && {
      label: "Edit the list…",
      icon: "edit",
      run: () => {
        const b = h("div"),
          draw = () =>
            fill(
              b,
              live.settings.layouts.map((x) =>
                h(
                  "div",
                  { class: "set" },
                  h("div", x.name),
                  h(
                    "button",
                    {
                      class: "ib",
                      title: "Remove",
                      "aria-label": "Remove " + x.name,
                      onclick: () => {
                        put(live.settings.layouts.filter((y) => y !== x));
                        draw();
                      },
                    },
                    icon("trash"),
                  ),
                ),
              ),
              !live.settings.layouts.length && h("p", { class: "mut" }, "No layouts."),
            );
        draw();
        dialog("Window layouts", b, [{ label: "Done", kind: "primary" }]);
      },
    },
  ].filter(Boolean);
}

/* ---------- search ---------- */
/** One thing search can find. The picture is an icon's name or a picture. */
type Hit = [kind: string, name: string, picture: string | Element, run: () => unknown];
export function search() {
  const was = document.querySelector(".spot");
  if (was) return was.remove();
  const inp = h("input", { placeholder: "Search or ask", "aria-label": "Search", spellcheck: "false" }),
    out = h("div", { class: "sres" }),
    el = h(
      "div",
      {
        class: "spot",
        onpointerdown: (e) => {
          if (e.target === el) el.remove();
        },
      },
      h("div", { class: "sbox glass" }, h("label", icon("search", 20), inp), out),
    );
  let hit: Hit[] = [],
    at = 0;
  const S = live.settings,
    all: Hit[] = [
      ...troubles().map((t): Hit => ["Problem", t.text, "wrench", () => prob(t)]),
      ...APPS.map((a): Hit => ["App", a!.name, art(a!.id, 22), () => go(a!.id)]),
      ...(S.commands || []).map((c): Hit => ["Command", c.name, "mark", () => go("terminal", { run: c.cmd }, true)]),
      ...(S.layouts || []).map((x): Hit => ["Layout", x.name, "panes", () => arrange(x.wins)]),
      ...live.ctr.flatMap((c): Hit[] => [
        ["Container", c.name, "box", () => go("containers", { name: c.name })],
        ["Logs", c.name, "logs", () => go("logs", { container: c.name })],
        ...(c.state === "running" ? [["Shell", c.name, "term", () => go("terminal", { container: c.name })] as Hit] : []),
        ...ctr.sites(c).map((s): Hit => ["Website", s, "globe", () => gc.open("https://" + s)]),
      ]),
      ...[...new Set(live.ctr.filter((c) => c.dir).map((c) => c.dir))].map((d): Hit => [
        "Folder",
        d,
        "folder",
        () => go("files", { path: d }),
      ]),
      ["Action", "New app", "plus", () => go("newapp")],
      ["Action", "Look back in time", "past", () => enter()],
      ["Action", "Back up databases", "db", () => go("databases", { tab: "Backups" })],
      ["Action", "Clean up disk space", "trash", () => go("storage", { tab: "Clean up" })],
      ["Action", "Map of what uses what", "map", () => go("apps", { view: "Map" })],
      ["Action", "Firewall rules", "shield", () => go("security")],
      ["Action", "Scheduled jobs (cron)", "clock", () => go("services", { tab: "Cron" })],
      ["Action", "System updates", "down", () => go("security", { tab: "Updates" })],
      ["Action", "Edit widgets", "apps", () => live.fire("editboard")],
      ["Action", "Change theme", "eye", () => go("settings")],
      ["Action", "Keyboard shortcuts", "logs", help],
      ["Action", "Add a server", "server", () => welcome(true)],
      ["Action", "Welcome tour", "rocket", () => welcome()],
      ["Action", "Restart the server", "power", () => go("settings", { tab: "Server" })],
      ["Action", "Reconnect", "redo", () => gc.retry()],
    ];
  const n0 = troubles().length;
  const draw = () => {
    const raw = inp.value.trim(),
      q = raw.toLowerCase().split(/\s+/).filter(Boolean),
      quiz = /\?$/.test(raw) || (q.length > 2 && /^(why|what|how|is|are|when|which|who|can|did|does|do|should|where)$/.test(q[0])),
      help_: Hit = ["Ask", raw, "spark", () => go("ask", { q: raw, send: true })];
    hit = (
      q.length
        ? all
            .filter((x) => q.every((w) => (x[0] + " " + x[1]).toLowerCase().includes(w)))
            .sort((a, b) => +b[1].toLowerCase().startsWith(q[0]) - +a[1].toLowerCase().startsWith(q[0]))
        : all.slice(0, n0 + APPS.length)
    ).slice(0, 40);
    if (raw.length > 2) quiz ? hit.unshift(help_) : hit.push(help_);
    at = 0;
    fill(
      out,
      hit.length
        ? hit.map((x, i) =>
            h(
              "button",
              { class: i ? "" : "on", onclick: () => pick(i), onpointermove: () => mark(i) },
              (x[2] as Element).nodeType ? (x[2] as Element) : icon(x[2] as string, 17),
              h("span", x[1]),
              h("small", x[0]),
            ),
          )
        : h("p", { class: "none" }, "No match"),
    );
  };
  const mark = (i: number, scroll?: boolean) => {
      if (i === at && !scroll) return;
      out.children[at]?.classList.remove("on");
      at = i;
      out.children[at]?.classList.add("on");
      if (scroll) out.children[at]?.scrollIntoView({ block: "nearest" });
    },
    pick = (i: number) => {
      el.remove();
      hit[i]?.[3]();
    };
  inp.addEventListener("input", draw);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") el.remove();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      mark((at + 1) % hit.length, true);
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      mark((at - 1 + hit.length) % hit.length, true);
    }
    if (e.key === "Enter") {
      e.preventDefault();
      pick(at);
    }
  });
  $("over").append(el);
  draw();
  inp.focus();
}

/* ---------- start ---------- */
live.settings = await gc.settings();
root.classList.toggle("pc", !MAC);
root.classList.toggle("web", !!live.settings.browser);
paint();
wall();
bar();
board();
dock();
sky();
live.on("settings", paint);
live.on("go", (g) => go(...g));
live.on("guard", (m) => {
  if (m.ok) toast(`${m.name} looks fine after the deploy`, "ok");
});
const move: Record<string, HTMLDivElement> = {};
live.on("move", (m) => {
  let t = move[m.name];
  if (m.end) {
    t?.remove();
    delete move[m.name];
    return;
  }
  if (!t) {
    t = move[m.name] = h("div", { class: "toast" }, icon(m.up ? "up" : "down"), h("span"));
    (document.querySelector(".toasts") || $("over").appendChild(h("div", { class: "toasts", role: "status" }))).append(t);
  }
  t.lastChild!.textContent = m.name + "  " + (m.up ? Math.round(m.p! * 100) + "%" : bytes(m.bytes));
});
const cmds: Record<string, () => void> = {
  settings: () => go("settings"),
  search,
  ask: () => go("ask"),
  past: () => enter(),
  terminal: () => go("terminal", {}, true),
  retry: () => gc.retry(),
  tour: () => welcome(),
};
live.on("welcome", (a) => welcome(a === "add"));
live.on("menu", (m) =>
  justRan() || document.querySelector(".wel") ? 0 : cmds[m] ? cmds[m]() : document.querySelector("dialog[open]") ? 0 : run(m),
);
keys({
  "cmd+k": search,
  "alt+ ": search,
  "cmd+,": cmds.settings,
  "cmd+shift+a": cmds.ask,
  "cmd+shift+t": cmds.past,
  "cmd+t": cmds.terminal,
});
$("desk").addEventListener("contextmenu", (e) => {
  if ((e.target! as HTMLElement).id !== "desk" && !(e.target! as HTMLElement).matches(".sky,.board")) return;
  e.preventDefault();
  menu(e, [
    { label: "New terminal", icon: "term", k: "⌘T", run: cmds.terminal },
    { label: "Browse files", icon: "folder", run: () => go("files") },
    "-",
    ...views(),
    "-",
    { label: "Edit widgets…", icon: "apps", run: () => live.fire("editboard") },
    {
      label: live.settings.widgets ? "Hide widgets" : "Show widgets",
      icon: "eye",
      run: () => {
        saveSettings({ widgets: !live.settings.widgets });
        live.fire("settings");
      },
    },
    { label: "Theme and wallpaper", icon: "slide", run: () => go("settings") },
  ]);
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => e.preventDefault());
pickDemo();
if (!live.settings.toured) welcome();
for (const m of await gc.replay()) if (m) apply(m);
