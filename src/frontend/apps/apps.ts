/* Every compose app with its site, version, deploys, settings and logs. Apps can be put in folders, by dragging one onto another. */
import {
  h,
  live,
  gc,
  fill,
  icon,
  btn,
  pill,
  ctr,
  tabs,
  toast,
  oops,
  sure,
  ask,
  act,
  job,
  menu,
  finder,
  bytes,
  pct,
  sw,
  when,
  dialog,
  saveSettings,
} from "../lib/core.js";
import { skel, empty, fail, waits, away, load as loading } from "../lib/states.js";
import { open } from "../shell/wm.js";
import { textarea } from "./files.js";
import { mapView } from "./map.js";
import type { DesktopApp, MenuEntry, Child, WinArgs } from "../models/ui.js";
import type { AppFolder, Commit, Comparison } from "../../models/ops.js";
import type { AppGroup } from "../../models/settings.js";
const SHA = /^[0-9a-f]{40}$/,
  tagOf = (img: string) => (img ? img.slice(ctr.base(img).length + 1) : ""),
  guards = new Map();
live.on("guard", (m) => guards.set(m.name, m));
/* What is different between two versions: the commits, and each file's lines when you open it. */
async function changes(title: string, repo: string | undefined, base: string, head: string, note?: string) {
  const body = h("div", { class: "chg" });
  dialog(title, body, [{ label: "Close" }], { wide: true });
  loading(
    body,
    () => skel.rows(5),
    () => gc.op("gh.compare", { repo: repo!, base, head }),
    (r) => {
      const line = (l: string) => h("div", { class: l[0] === "+" ? "a" : l[0] === "-" ? "d" : l[0] === "@" ? "h" : null }, l || " ");
      const file = (f: Comparison["files"][number]) => {
        const d = h(
          "details",
          {
            ontoggle: () => {
              if (d.open && !d.done) {
                d.done = true;
                d.append(
                  f.p
                    ? h("div", { class: "diff" }, f.p.split("\n").map(line))
                    : h("p", { class: "mut" }, "Too big to show here, or not text."),
                );
              }
            },
          },
          h(
            "summary",
            h("span", { class: "mono" }, f.n),
            f.s !== "modified" && h("span", { class: "tagx" }, f.s),
            h("span", { class: "sp" }),
            h("span", { class: "ok-t" }, "+" + f.a),
            h("span", { class: "bad-t" }, "−" + f.d),
          ),
        );
        return d;
      };
      fill(
        body,
        note && h("p", note),
        h("h4", { class: "sec" }, r.commits.length + (r.commits.length === 1 ? " commit" : " commits")),
        r.commits.map(([s, m]) => h("div", { class: "cm" }, h("span", { class: "mono mut" }, s), h("span", m))),
        h("h4", { class: "sec" }, r.files.length + (r.files.length === 1 ? " file" : " files")),
        r.files.map(file),
        h("p", h("button", { class: "lnk", onclick: () => gc.open(r.url) }, "Open on GitHub")),
      );
    },
  );
}
/* A small letter in a colour of its own, so an app is easy to spot. */
const HUES = ["#ff5a1f", "#ffb020", "#6cc4ff", "#ffe7c4", "#ff8f66", "#5fb3ff", "#ffd07a", "#c9d1d9"],
  mixed = (n: string) => [...n].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
const tile = (n: string) =>
  h(
    "i",
    {
      class: "apt",
      "aria-hidden": "true",
      style: { "--h": [...n].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 7), "--c": HUES[mixed(n) % 8] },
    },
    n.replace(/[^a-z0-9]/gi, "")[0]?.toUpperCase() || "?",
  );
/** A line of an .env file: what's before the name, the name and the value, or the whole line when it's something else. */
interface SecretLine {
  pre?: string;
  k?: string;
  v?: string;
  raw?: string;
}
/** How one of several requests ended. */
interface Settled<T> {
  value?: T;
  reason?: Error;
}
export default {
  id: "apps",
  needs: "docker",
  name: "Apps",
  icon: "apps",
  hue: 285,
  w: 1000,
  h: 660,
  async open(w, args) {
    let apps: AppFolder[] = [],
      canDeploy: string | boolean = false,
      cur: AppFolder | null = null,
      off: (() => void)[] = [],
      q = "",
      view = 0,
      map: { el: HTMLElement; find: (text: string) => void } | undefined,
      again: () => Promise<void>,
      got = false,
      err: unknown = null,
      inside = "",
      held: AppFolder | null = null;
    const find = finder((v) => {
      q = v.toLowerCase();
      map?.find(v);
      draw();
    }, "Find an app");
    const of = (a: AppFolder) => live.ctr.filter((c) => c.dir === a.dir),
      sites = (a: AppFolder) => [...new Set(of(a).flatMap(ctr.sites))];
    const state = (a: AppFolder): readonly [string, string] => {
      const l = of(a);
      if (!l.length) return ["off", "Not running"];
      const s = l.map(ctr.state);
      return (
        s.find((x) => x[0] === "bad") ||
        s.find((x) => x[0] === "warn") ||
        (s.every((x) => x[0] === "off") ? ["off", "Stopped"] : s.some((x) => x[0] === "off") ? ["warn", "Partly running"] : s[0])
      );
    };
    const use = (a: AppFolder) =>
      of(a).reduce(
        (s, c) => {
          const u = live.tick?.ctr[c.id];
          return u ? [s[0] + u[0], s[1] + u[1]] : s;
        },
        [0, 0],
      );
    const load = async () => {
      try {
        const r = await gc.op("app.list");
        canDeploy = r.deploy;
        apps = r.apps;
        err = null;
      } catch (e) {
        err = e;
        if (got) oops(e);
      }
      got = true;
      merge();
      drawn = 0;
      draw();
    };
    const merge = () => {
      const have = new Set(apps.map((a) => a.dir));
      for (const c of live.ctr)
        if (c.dir && !have.has(c.dir)) {
          have.add(c.dir);
          apps.push({ name: c.project.length > 20 && c.service ? c.service : c.project, dir: c.dir, image: c.image, other: true });
        }
    };
    const act1 = (a: AppFolder, k: string, title: string) => job(title + " " + a.name, "app.compose", { dir: a.dir, act: k });
    const isKey = (a: AppFolder) => of(a).some(ctr.key);
    const stop = async (a: AppFolder) => {
      if (
        await sure(
          "Stop " + a.name + "?",
          isKey(a)
            ? "This carries every website on the server. All of them go offline until you start it again."
            : "Its website goes offline until you start it again.",
          "Stop",
          isKey(a) ? { type: "stop" } : {},
        )
      )
        act1(a, "stop", "Stop");
    };
    const restart = async (a: AppFolder) => {
      if (isKey(a) && !(await sure("Restart " + a.name + "?", "Every website on the server goes offline for a moment.", "Restart"))) return;
      act1(a, "restart", "Restart");
    };
    const items = (a: AppFolder, at: Element | MouseEvent): MenuEntry[] => [
      { label: "Restart", icon: "redo", run: () => restart(a) },
      { label: "Start", icon: "play", run: () => act1(a, "up", "Start") },
      { label: "Stop", icon: "stop", run: () => stop(a) },
      "-",
      {
        label: "Pull newest and restart",
        icon: "down",
        run: async () =>
          (await sure("Update " + a.name + "?", "Downloads the image named in its compose file again, then restarts it.", "Update", {
            kind: "primary",
          })) && act1(a, "update", "Update"),
      },
      {
        label: "Rebuild containers",
        icon: "box",
        run: async () =>
          (await sure("Recreate " + a.name + "?", "Its containers are replaced with fresh ones. Volumes stay.", "Recreate", {
            kind: "primary",
          })) && act1(a, "recreate", "Recreate"),
      },
      "-",
      { label: "Open its folder", icon: "folder", run: () => open("files", { path: a.dir }) },
      of(a)[0] && { label: "Logs", icon: "logs", run: () => open("logs", { container: of(a)[0].name }) },
      "-",
      ...inFolder(a, at),
    ];
    /* ---------- folders: which apps belong together, kept on this computer ---------- */
    const groups = () => (live.settings.groups || []).filter((g) => g.server === live.settings.current),
      holds = (a: AppFolder) => groups().find((g) => g.dirs.includes(a.dir));
    const keep = (l: AppGroup[]) => {
      saveSettings({ groups: [...(live.settings.groups || []).filter((g) => g.server !== live.settings.current), ...l] });
      if (inside && !l.some((g) => g.id === inside)) inside = "";
      if (!cur) home();
    };
    const move = (dirs: string[], id: string) =>
      keep(groups().map((g) => ({ ...g, dirs: [...g.dirs.filter((d) => !dirs.includes(d)), ...(g.id === id ? dirs : [])] })));
    const add = (name: string, dirs: string[]) => {
      const id = "g" + Date.now();
      keep([
        ...groups().map((g) => ({ ...g, dirs: g.dirs.filter((d) => !dirs.includes(d)) })),
        { id, server: live.settings.current, name, dirs },
      ]);
      return id;
    };
    const rename = async (g: AppGroup | null) => {
      const r = await ask("Rename folder", [{ key: "n", label: "Name", value: g!.name }], "Rename");
      if (r) keep(groups().map((x) => (x.id === g!.id ? { ...x, name: r.n } : x)));
    };
    const ungroup = (g: AppGroup) => {
      const old = groups();
      keep(old.filter((x) => x.id !== g.id));
      toast(`${g.name} is taken apart. The apps are still there.`, "", ["Undo", () => keep(old)]);
    };
    async function choose(g?: AppGroup | null) {
      // a new folder, or which apps are in this one
      const on = new Set(g?.dirs),
        n = h("input", {
          class: "in",
          value: g?.name || "",
          placeholder: "Shop",
          "aria-label": "Name",
          autofocus: true,
          spellcheck: "false",
        }),
        l = [...apps].sort((a, b) => +!!a.other - +!!b.other || a.name.localeCompare(b.name));
      const r = await dialog(
        g ? "Apps in " + g.name : "New folder",
        h(
          "div",
          { class: "form" },
          h("label", h("span", "Name"), n),
          h(
            "div",
            { class: "tick" },
            l.map((a) => {
              const o = holds(a);
              return h(
                "label",
                h("input", {
                  type: "checkbox",
                  checked: on.has(a.dir),
                  onchange: (e) => ((e.target! as HTMLInputElement).checked ? on.add(a.dir) : on.delete(a.dir)),
                }),
                tile(a.name),
                h("span", a.name),
                o && o.id !== g?.id && h("small", { class: "mut" }, "in " + o.name),
              );
            }),
          ),
        ),
        [
          { label: "Cancel", value: () => null },
          { label: g ? "Save" : "Create", kind: "primary", value: () => (n.value.trim() ? { n: n.value.trim() } : (n.focus(), undefined)) },
        ],
      );
      if (!r) return;
      const dirs = [...on];
      if (!g) return add(r.n, dirs);
      keep(groups().map((x) => (x.id === g.id ? { ...x, name: r.n, dirs } : { ...x, dirs: x.dirs.filter((d) => !on.has(d)) })));
    }
    const inFolder = (a: AppFolder, at: Element | MouseEvent): MenuEntry[] => {
      const g = holds(a);
      return [
        {
          label: g ? "Move to another folder…" : "Put in a folder…",
          icon: "folder",
          run: () =>
            menu(at, [
              { head: a.name },
              ...groups()
                .filter((x) => x !== g && x.id !== g?.id)
                .map((x) => ({ label: x.name, icon: "folder", run: () => move([a.dir], x.id) })),
              {
                label: "New folder…",
                icon: "plus",
                run: async () => {
                  const r = await ask("New folder", [{ key: "n", label: "Name", hint: "Shop" }], "Create");
                  if (r) add(r.n, [a.dir]);
                },
              },
            ]),
        },
        g && { label: "Take out of " + g.name, icon: "back", run: () => move([a.dir], "") },
      ];
    };
    /* Dragging: onto a folder puts it in, onto another app makes a folder of the two. */
    const drags = (el: HTMLButtonElement, a: AppFolder) => {
      el.draggable = true;
      el.addEventListener("dragstart", (e) => {
        held = a;
        e.dataTransfer!.effectAllowed = "move";
        e.dataTransfer!.setData("text/plain", a.name);
        setTimeout(() => el.classList.add("held"));
      });
      el.addEventListener("dragend", () => {
        held = null;
        el.classList.remove("held");
      });
      return el;
    };
    const takes = (el: HTMLButtonElement, f: (a: AppFolder) => void, ok: (x: AppFolder) => boolean = () => true) => {
      el.addEventListener("dragover", (e) => {
        if (held && ok(held)) {
          e.preventDefault();
          el.classList.add("into");
        }
      });
      el.addEventListener("dragleave", (e) => {
        if (!el.contains(e.relatedTarget as Node)) el.classList.remove("into");
      });
      el.addEventListener("drop", (e) => {
        e.preventDefault();
        el.classList.remove("into");
        const a = held;
        held = null;
        if (a && ok(a)) f(a);
      });
      return el;
    };
    const pair = async (a: AppFolder, b: AppFolder) => {
      const id = add("New folder", [b.dir, a.dir]),
        g = groups().find((x) => x.id === id);
      await rename(g!);
    };

    const main = h("div", { class: "pad" }),
      fresh = () => btn("", () => (cur ? again() : load()), { icon: "redo", name: "Refresh" }),
      make = () => open("newapp");
    const vs = tabs(["List", "Map"], (i) => {
        view = i;
        home();
      }),
      top = [vs, find, btn("", () => choose(), { icon: "folder", name: "New folder" }), btn("New app", make, { icon: "plus" }), fresh()];
    w.keys = { "cmd+n": make, "cmd+shift+n": () => choose(), "cmd+[": () => (cur ? back() : inside ? out() : "skip") };
    const out = () => {
      inside = "";
      home();
    };
    function home() {
      fill(w.tools, top);
      w.setTitle((!view && groups().find((g) => g.id === inside)?.name) || "Apps");
      if (view && !map) {
        map = mapView(w);
        map.find(find.input.value);
      }
      fill(w.body, view ? map!.el : main);
      drawn = 0;
      draw();
    }
    let drawn = 0;
    function draw() {
      if (cur || view || held) return;
      const gs = groups(),
        fo = !q && gs.find((g) => g.id === inside),
        l = apps.filter((a) =>
          q ? (a.name + sites(a).join() + (holds(a)?.name || "")).toLowerCase().includes(q) : fo ? fo.dirs.includes(a.dir) : !holds(a),
        ),
        rank: Record<string, number> = { bad: 0, warn: 1, ok: 2, off: 3 };
      const card = (a: AppFolder) => {
        const s = state(a),
          u = use(a),
          t = sites(a);
        return takes(
          drags(
            h(
              "button",
              {
                class: "ap",
                onclick: () => detail(a),
                oncontextmenu: (e) => {
                  e.preventDefault();
                  menu(e, items(a, e));
                },
              },
              h("header", tile(a.name), h("b", a.name), pill(s)),
              t[0] ? h("span", { class: "link" }, t[0]) : h("small", of(a)[0]?.service || "No website"),
              h(
                "small",
                ctr.tag(a.image) + (u[1] ? "  ·  " + pct(u[0]) + "  ·  " + bytes(u[1]) : "") + (a.paused ? "  ·  deploys paused" : ""),
              ),
            ),
            a,
          ),
          (x) => pair(x, a),
          (x) => x !== a && !fo && !q,
        );
      };
      const folder = (g: AppGroup) => {
        const m = apps.filter((a) => g.dirs.includes(a.dir)),
          ss = m.map(state),
          worst = [...ss].sort((a, b) => rank[a[0]] - rank[b[0]])[0],
          u = m.map(use).reduce((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]),
          bad = ss.filter((s) => s[0] === "bad" || s[0] === "warn").length,
          enter = () => {
            inside = g.id;
            home();
            main.scrollTop = 0;
          };
        return takes(
          h(
            "button",
            {
              class: "ap fo",
              onclick: enter,
              oncontextmenu: (e) => {
                e.preventDefault();
                menu(e, [
                  { label: "Open", icon: "folder", run: enter },
                  { label: "Choose apps…", icon: "apps", run: () => choose(g) },
                  { label: "Rename…", icon: "edit", run: () => rename(g) },
                  "-",
                  { label: "Take apart", icon: "back", run: () => ungroup(g) },
                ]);
              },
            },
            h(
              "header",
              icon("folder", 18),
              h("b", g.name),
              worst &&
                pill(
                  bad ? [worst[0], bad === 1 ? "1 needs a look" : bad + " need a look"] : worst[0] === "ok" ? ["ok", "All good"] : worst,
                ),
            ),
            h(
              "div",
              { class: "stack" },
              m.slice(0, 6).map((a) => tile(a.name)),
              m.length > 6 && h("small", "+" + (m.length - 6)),
              !m.length && h("small", "Drag an app here"),
            ),
            h("small", m.length + (m.length === 1 ? " app" : " apps") + (u[1] ? "  ·  " + pct(u[0]) + "  ·  " + bytes(u[1]) : "")),
          ),
          (a) => move([a.dir], g.id),
          (a) => !g.dirs.includes(a.dir),
        );
      };
      const by = (x: AppFolder[]) => x.sort((a, b) => rank[state(a)[0]] - rank[state(b)[0]] || a.name.localeCompare(b.name)),
        mine = by(l.filter((a) => !a.other)),
        rest = by(l.filter((a) => a.other)),
        y = main.scrollTop;
      const sig = l.length + inside + gs.map((g) => g.name + g.dirs).join();
      if (main.querySelector(":hover.ap") && main.dataset.n === sig && drawn > Date.now() - 9000) return;
      drawn = Date.now();
      main.dataset.n = sig;
      const st = apps.length ? "" : err ? "bad" : waits("ctr") === "away" ? "away" : got && waits("ctr") === "" ? "none" : "wait";
      if (st)
        return void fill(
          main,
          st === "bad"
            ? fail(err, load)
            : st === "away"
              ? away()
              : st === "wait"
                ? skel.cards(9)
                : empty("No apps yet", { text: "An app is a folder on the server with a compose file.", go: ["New app", make] }),
        );
      const top = !fo && !q && gs.length > 0;
      fill(
        main,
        fo &&
          h(
            "div",
            { class: "row", style: { "margin-bottom": "12px" } },
            takes(btn("All apps", out, { icon: "left" }), (a) => move([a.dir], "")),
            h("span", { class: "sp" }),
            btn("Choose apps…", () => choose(fo as AppGroup), { icon: "apps" }),
            btn(
              "",
              (e) =>
                menu(e.currentTarget, [
                  { label: "Rename…", icon: "edit", run: () => rename(fo as AppGroup) },
                  { label: "Take apart", icon: "back", run: () => ungroup(fo as AppGroup) },
                ]),
              { icon: "dots", name: "More" },
            ),
          ),
        (mine.length > 0 || top) && h("div", { class: "appg" }, top && gs.map(folder), mine.map(card)),
        rest.length > 0 && [
          (mine.length > 0 || top) && h("h4", { class: "sec" }, "Everything else"),
          h("div", { class: "appg" }, rest.map(card)),
        ],
        !l.length &&
          !top &&
          (q
            ? empty("No match", { small: true })
            : empty("This folder is empty", {
                text: "Choose what goes in it, or drag an app onto it.",
                go: ["Choose apps…", () => choose(fo as AppGroup)],
              })),
      );
      main.scrollTop = y;
    }
    function detail(a: AppFolder, tab = "Overview") {
      off.forEach((f) => f());
      cur = a;
      fill(w.tools, fresh());
      w.setTitle(a.name);
      let seq = 0,
        dep: (() => void | null) | null = null;
      const st = h("span"),
        pane = h("div", { class: "splitr", style: { flex: 1 } });
      const T = ["Overview", ...(a.other ? [] : ["Deploys"]), "Compose", "Secrets"],
        seg = tabs(T, (i) => show(T[i]));
      again = async () => {
        if (w.guard && !(await w.guard())) return;
        const k = T[now()];
        await load();
        Object.assign(
          a,
          apps.find((x) => x.dir === a.dir),
        );
        if (cur === a) show(k);
      };
      const head = h(
        "div",
        { class: "bari" },
        btn("", () => back(), { icon: "left", name: "All apps" }),
        st,
        seg,
        h("span", { class: "sp" }),
        btn("Restart", () => restart(a), { icon: "redo" }),
        btn("", (e) => menu(e.currentTarget, items(a, e.currentTarget)), { icon: "dots", name: "More" }),
      );
      fill(w.body, head, pane);
      const upd = () => {
        fill(st, pill(state(a)));
        if (T[now()] === "Overview") over();
        else if (T[now()] === "Deploys") dep?.();
      };
      off = [live.on("ctr", upd), live.on("tick", upd)];
      const now = () => [...seg.children].findIndex((b) => b.getAttribute("aria-selected") === "true");
      let ov: HTMLDivElement | null;
      function over() {
        const t = sites(a),
          l = of(a),
          sig = JSON.stringify([l.map((c) => [c.id, c.status]), a.paused]);
        if (ov?.isConnected && ov.sig === sig) {
          for (const c of l) {
            const u = live.tick?.ctr[c.id],
              e = ov.querySelector(`[data-c="${c.id}"]`);
            if (e && u) e.textContent = pct(u[0]) + "  ·  " + bytes(u[1]);
          }
          return;
        }
        ov = h(
          "div",
          { class: "pad" },
          h(
            "dl",
            { class: "kv card" },
            (
              [
                [
                  "Website",
                  t.length
                    ? h(
                        "span",
                        { class: "row", style: { "flex-wrap": "wrap" } },
                        t.map((s) => h("button", { class: "lnk", onclick: () => gc.open("https://" + s) }, s)),
                      )
                    : "None",
                ],
                ["Image", h("span", { class: "mono" }, ctr.base(a.image))],
                ["Version", h("span", { class: "mono" }, ctr.tag(a.image))],
                ["Folder", h("button", { class: "lnk mono", onclick: () => open("files", { path: a.dir }) }, a.dir)],
                a.last && ["Last deploy", a.last[0] + "  ·  " + a.last[1]],
              ].filter(Boolean) as [string, Child][]
            ).map(([k, v]) => [h("dt", k), h("dd", v)]),
          ),
          !a.other &&
            h(
              "div",
              { class: "set" },
              h("div", "Deploy new pushes", h("small", "Off means GitHub's deploys are skipped for this app.")),
              sw(
                !a.paused,
                async (v, b) => {
                  if ((await act("app.pause", { dir: a.dir, on: !v }, v ? "Deploys are on" : "Deploys are paused", b)) !== false)
                    a.paused = !v;
                  else b.setAttribute("aria-checked", !v);
                },
                "Deploy new pushes",
              ),
            ),
          h("h4", { class: "sec" }, "Containers"),
          l.map((c) =>
            h(
              "div",
              { class: "set" },
              h("div", h("b", c.name), h("small", c.status)),
              h("span", { class: "mut", "data-c": c.id }),
              pill(ctr.state(c)),
              btn("Logs", () => open("logs", { container: c.name }), { icon: "logs" }),
              c.state === "running" && btn("Shell", () => open("terminal", { container: c.name }), { icon: "term" }),
            ),
          ),
          !l.length && h("p", { class: "mut" }, "No containers. Start it to make them."),
        );
        ov.sig = sig;
        fill(pane, ov);
      }
      async function show(k: string): Promise<unknown> {
        const n = ++seq;
        w.guard = dep = null;
        delete w.keys!["cmd+s"];
        if (k === "Overview") {
          ov = null;
          return over();
        }
        if (k === "Deploys") return deploys();
        const file = k === "Secrets" ? ".env" : null,
          names = file ? [file] : ["compose.yaml", "docker-compose.yml", "docker-compose.yaml", "compose.yml"];
        fill(pane, file ? skel.rows(7) : skel.text());
        let text = null,
          name = names[0],
          err;
        for (const f of names)
          try {
            const r = await gc.op("files.read", { path: a.dir + "/" + f, root: a.other });
            if (r.text != null) {
              text = r.text;
              name = f;
              break;
            }
          } catch (e) {
            err = e;
          }
        if (n !== seq) return;
        if (text == null)
          return fill(
            pane,
            err && !/isn't a file|no such file/i.test((err as Error).message)
              ? fail(err, () => show(k))
              : file
                ? empty("No secrets", { text: "This app has no .env file.", go: a.other ? null : ["Add one", () => secrets("")] })
                : empty("No compose file", { text: a.dir }),
          );
        if (file) return secrets(text);
        editor(text, name);
      }
      /* Commits from GitHub with their builds. Without GitHub, the versions already on the server. */
      async function deploys() {
        const n = seq,
          on = () => n === seq && cur === a,
          repo = /^ghcr\.io\/([^/]+\/[^/]+)/.exec(ctr.base(a.image))?.[1],
          hist = h("div", skel.rows(3, 0)),
          box = h("div", skel.rows(6, 96)),
          note = h("p", { class: "mut", style: { margin: "10px 0 0" } }),
          top = h("div", { class: "row", style: { "margin-bottom": "6px" } });
        let list: Commit[] | null = null,
          vers: string[][] = [],
          all = false,
          sig = "",
          t: number;
        fill(pane, h("div", { class: "pad" }, top, box, canDeploy && note, h("h4", { class: "sec" }, "History"), hist));
        const tag = () => tagOf(a.image),
          up = () => of(a).some((c) => c.state === "running");
        const done = async () => {
          await load();
          Object.assign(
            a,
            apps.find((x) => x.dir === a.dir),
          );
          if (on()) show("Deploys");
        };
        const go = async (sha: string) => {
          if (!SHA.test(sha)) return toast("Use the full 40-letter commit.", "bad");
          if (sha === tag() && !up()) await act1(a, "up", "Deploy");
          else await job("Deploy " + a.name + " " + sha.slice(0, 7), "app.deploy", { name: a.name, sha, dir: a.dir });
          await done();
        };
        const undo = async (sha: string) =>
          (await sure(
            "Go back to " + sha.slice(0, 7) + "?",
            "If it doesn't start properly, the current version comes back by itself.",
            "Go back",
            { kind: "primary" },
          )) && go(sha);
        const watched = () => {
          const g = guards.get(a.name);
          note.textContent =
            g?.until > Date.now()
              ? `Watching its logs for new errors until ${when(g.until)}.`
              : g?.bad
                ? "It logs more errors since the last deploy."
                : g?.ok
                  ? "No new errors since the last deploy."
                  : "After a deploy, its logs are watched for new errors for five minutes.";
          note.className = g?.bad ? "bad-t" : "mut";
        };
        function versions(why: string | undefined) {
          const cur_ = tag(),
            prev = tagOf(a.prev!),
            v = [...vers];
          if (prev && prev !== cur_ && !v.some((x) => x[0] === prev)) v.push([prev, "before this one", "will be downloaded"]);
          fill(
            top,
            h("h4", "Versions on the server"),
            h("span", { class: "sp" }),
            canDeploy &&
              btn(
                "Deploy a commit…",
                async () => {
                  const r = await ask(
                    "Deploy " + a.name,
                    [{ key: "sha", label: "Commit (its image must have been built)", hint: "e4f1c02…", mono: true }],
                    "Deploy",
                  );
                  if (r) go(r.sha.toLowerCase());
                },
                { icon: "rocket", kind: "primary" },
              ),
          );
          fill(
            box,
            why && h("p", { class: "mut" }, "GitHub didn't answer: " + why),
            v.map(([x, age, size]) =>
              h(
                "div",
                { class: "set" },
                h("div", h("span", { class: "mono" }, x.slice(0, 12)), h("small", age + "  ·  " + size)),
                x === cur_ && up()
                  ? h("span", { class: "tagx" }, "Live")
                  : canDeploy &&
                      SHA.test(x) &&
                      btn(x === cur_ ? "Deploy" : "Go back to this", () => (x === cur_ ? go(x) : undo(x)), {
                        icon: x === cur_ ? "rocket" : "back",
                      }),
              ),
            ),
            !v.length && h("p", { class: "mut" }, "None yet."),
          );
        }
        const waits = (c: Commit) => c.build === "run" || (!c.build && c.sha === tag() && !up() && Date.now() - c.at < 6e5);
        function commits() {
          const now_ = tag(),
            prev = tagOf(a.prev!),
            run = up(),
            s = JSON.stringify([list, now_, prev, run, all, vers.length]);
          if (s === sig) return;
          sig = s;
          const l = [...list!];
          for (const x of [now_, prev])
            if (SHA.test(x) && !l.some((c) => c.sha === x)) l.push({ sha: x, msg: "An older commit", at: 0, build: "ok" } as Commit);
          const at = run ? l.findIndex((c) => c.sha === now_) : -1,
            max = all ? l.length : Math.max(10, at + 3);
          fill(top, h("h4", "Commits"), h("button", { class: "lnk", onclick: () => gc.open("https://github.com/" + repo) }, repo));
          fill(
            box,
            l.slice(0, max).map((c, i) => {
              const cur_ = i === at,
                old = at >= 0 && i > at,
                wait = waits(c),
                can = c.build === "ok" || (!wait && c.build !== "bad" && vers.some((v) => v[0] === c.sha)),
                was = prev && prev !== now_ && c.sha === prev;
              return h(
                "div",
                { class: "set" },
                h(
                  "span",
                  { class: "bst" },
                  wait
                    ? h("i", { class: "spin" })
                    : c.build === "ok"
                      ? icon("check", 15)
                      : c.build === "bad" && h("span", { class: "bad-t" }, icon("x", 15)),
                ),
                h(
                  "div",
                  c.msg,
                  h(
                    "small",
                    [c.at && when(c.at), c.sha.slice(0, 7)].filter(Boolean).join("  ·  "),
                    wait
                      ? "  ·  building"
                      : c.build === "bad"
                        ? ["  ·  ", h("button", { class: "lnk", onclick: () => gc.open(c.url) }, "build failed")]
                        : !can && "  ·  no build",
                  ),
                ),
                cur_ && h("span", { class: "tagx" }, "Live"),
                was && h("span", { class: "tagx" }, "Previous"),
                SHA.test(now_) &&
                  (cur_ ? SHA.test(prev) && !was && prev !== now_ : c.sha !== now_) &&
                  btn("What changed", () =>
                    cur_
                      ? changes("What the last deploy changed", repo, prev, now_)
                      : old
                        ? changes("What going back undoes", repo, c.sha, now_, "These changes go away.")
                        : changes("What this deploy changes", repo, now_, c.sha),
                  ),
                canDeploy &&
                  can &&
                  !cur_ &&
                  btn(old ? "Go back to this" : "Deploy", () => (old ? undo(c.sha) : go(c.sha)), {
                    icon: old ? "back" : "rocket",
                    kind: !old && i === l.findIndex((x) => x.build === "ok") ? "primary" : "",
                  }),
              );
            }),
            max < l.length &&
              h(
                "div",
                { style: { "margin-top": "10px" } },
                btn("Show older", () => {
                  all = true;
                  commits();
                }),
              ),
          );
        }
        const poll = async () => {
          clearTimeout(t);
          if (!on()) return;
          if (!w.min && !document.hidden)
            try {
              const l = await gc.op("gh.commits", { repo: repo! });
              if (!on()) return;
              list = l;
              commits();
            } catch {}
          if (list!.some(waits)) t = setTimeout(poll, 15000);
        };
        watched();
        off.push(
          live.on("guard", () => on() && watched()),
          () => clearTimeout(t),
        );
        dep = () => list && commits();
        const [v, l, g] = (await Promise.allSettled([
          gc.op("app.versions", { image: ctr.base(a.image) }),
          gc.op("app.history", { name: a.name }),
          repo ? gc.op("gh.commits", { repo: repo }) : Promise.reject(new Error("")),
        ])) as [Settled<string[][]>, Settled<string[]>, Settled<Commit[]>];
        if (!on()) return;
        vers = v.value || [];
        if (g.value?.length) {
          list = g.value;
          commits();
          if (list.some(waits)) t = setTimeout(poll, 15000);
        } else versions(repo && (g.reason?.message || "no commits there"));
        const past = l.value || [];
        fill(
          hist,
          l.reason
            ? fail(l.reason, () => show("Deploys"), { small: true })
            : past.length
              ? past.reverse().map((x) => {
                  const m = /^(\S+ \S+) [^:]+: (.*)$/.exec(x) || [0, "", x];
                  return h(
                    "div",
                    { class: "set" },
                    h("i", {
                      class: "dot " + (/^deployed|^rolled back/.test(m[2]) ? "ok" : /fail|not become|FAILED/.test(m[2]) ? "bad" : ""),
                    }),
                    h("div", { style: { flex: 1 } }, m[2]),
                    h("small", m[1]),
                  );
                })
              : h("p", { class: "mut" }, "No deploys yet."),
        );
      }
      const saved = async (text: string, name: string) => {
        if (a.other) {
          toast("This one belongs to the system. Edit it in Files with admin rights.", "bad");
          return false;
        }
        if (!(await act("app.save", { dir: a.dir, file: name, text }))) return false;
        if (
          await sure("Saved. Restart " + a.name + " now?", "It keeps the old settings until it restarts.", "Restart now", {
            kind: "primary",
          })
        )
          act1(a, "up", "Restart");
        return true;
      };
      function editor(text: string, name: string) {
        const ed = textarea(text, () => {
            s.disabled = ed.value === text;
          }),
          s = btn(
            "Save",
            async () => {
              const v = ed.value;
              if (await saved(v, name)) {
                text = v;
                s.disabled = true;
              }
            },
            { kind: "primary", disabled: true, title: "Save  ⌘S" },
          );
        w.keys!["cmd+s"] = () => s.click();
        w.guard = async () =>
          ed.value === text || !!(await sure("Leave without saving?", "Your changes to " + name + " will be lost.", "Leave"));
        fill(
          pane,
          h(
            "div",
            { class: "bari" },
            h("span", { class: "mono mut" }, name),
            h("span", { class: "sp" }),
            a.other && h("span", { class: "mut" }, "Read only here"),
            s,
          ),
          ed.el,
        );
      }
      function secrets(text: string) {
        const rows = text.split("\n").map((l) => {
            const m = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(l);
            return (m ? { pre: m[1], k: m[2], v: m[3] } : { raw: l }) as SecretLine;
          }),
          body = h("div", { class: "pad" });
        const out = () => rows.map((r) => (r.raw != null ? r.raw : r.pre! + r.k! + "=" + r.v)).join("\n"),
          s = btn(
            "Save",
            async () => {
              const v = out();
              if (await saved(v, ".env")) {
                text = v;
                s.disabled = true;
              }
            },
            { kind: "primary", disabled: true, title: "Save  ⌘S" },
          ),
          ch = () => {
            s.disabled = out() === text;
          };
        const line = (r: SecretLine) => {
          const i = h("input", {
              class: "in mono",
              type: "password",
              value: r.v,
              spellcheck: "false",
              autocomplete: "off",
              "aria-label": r.k,
              oninput: () => {
                r.v = i.value;
                ch();
              },
            }),
            e = h(
              "div",
              { class: "set", style: { gap: "7px" } },
              h("span", { class: "mono", style: { flex: "0 0 38%", overflow: "hidden", "text-overflow": "ellipsis" } }, r.k),
              i,
              h(
                "button",
                {
                  class: "ib",
                  title: "Show",
                  "aria-label": "Show " + r.k,
                  onclick: () => {
                    i.type = i.type === "password" ? "text" : "password";
                  },
                },
                icon("eye"),
              ),
              h(
                "button",
                {
                  class: "ib",
                  title: "Copy",
                  "aria-label": "Copy " + r.k,
                  onclick: () => navigator.clipboard.writeText(r.v!).then(() => toast("Copied", "ok")),
                },
                icon("copy"),
              ),
              h(
                "button",
                {
                  class: "ib",
                  title: "Remove",
                  "aria-label": "Remove " + r.k,
                  onclick: () => {
                    rows.splice(rows.indexOf(r), 1);
                    e.remove();
                    ch();
                  },
                },
                icon("trash"),
              ),
            );
          return e;
        };
        fill(body, rows.filter((r) => r.k).map(line));
        w.keys!["cmd+s"] = () => s.click();
        w.guard = async () => out() === text || !!(await sure("Leave without saving?", "Your changes will be lost.", "Leave"));
        fill(
          pane,
          h(
            "div",
            { class: "bari" },
            btn(
              "Add",
              async () => {
                const r = await ask(
                  "New setting",
                  [
                    { key: "k", label: "Name", mono: true, hint: "API_KEY" },
                    { key: "v", label: "Value", type: "password", mono: true, optional: true },
                  ],
                  "Add",
                );
                if (!r) return;
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(r.k)) return toast("Use letters, numbers and _ in the name.", "bad");
                if (rows.some((x) => x.k === r.k)) return toast(r.k + " is already there.", "bad");
                const n = { pre: "", k: r.k, v: r.v };
                while (rows.length && rows.at(-1)!.raw === "") rows.pop();
                rows.push(n, { raw: "" });
                body.append(line(n));
                ch();
              },
              { icon: "plus" },
            ),
            h("span", { class: "sp" }),
            s,
          ),
          body,
        );
      }
      seg.set(Math.max(0, T.indexOf(tab)));
      upd();
    }
    async function back() {
      if (w.guard && !(await w.guard())) return;
      off.forEach((f) => f());
      off = [];
      cur = null;
      w.guard = null;
      delete w.keys!["cmd+s"];
      home();
    }
    async function go({ name, tab, view: v }: WinArgs) {
      if (v) {
        if (cur) await back();
        if (!cur) vs.set(v === "Map" ? 1 : 0);
      }
      if (!name) return;
      await first;
      const get = () => apps.find((a) => a.name === name) || apps.find((a) => a.dir.split("/").pop() === name);
      if (!get() || get()!.other) await load();
      const a = get();
      if (!a) return toast(`There's no app called ${name}.`, "bad");
      if (cur && w.guard && !(await w.guard())) return;
      w.guard = null;
      detail(a, tab || "Overview");
    }
    w.onClose(() => off.forEach((f) => f()));
    w.on("ctr", () => {
      merge();
      draw();
    });
    w.on("conn", (c) => {
      drawn = 0;
      if (c.state === "on" && (err || !got)) load();
      else draw();
    });
    w.on("settings", () => !cur && draw());
    let n = 0;
    w.on("tick", () => {
      if (++n % 3 === 0) draw();
    });
    merge();
    home();
    const first = load();
    w.reuse = go;
    go(args);
  },
} satisfies DesktopApp;
