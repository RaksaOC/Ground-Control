/* The bridge to the desktop app (or the made-up server), and the live readings every screen draws from. */
import type { Bridge, DemoBridge } from "../../models/bridge.js";
import type { Container, LiveMessage, Tick } from "../../models/live.js";
import type { Frame, Moment, StateCode } from "../../models/record.js";
import type { WindowSettings } from "../../models/settings.js";
import type { Live } from "../models/ui.js";
import { browser, demo } from "../services/demo.js";
import { oops, toast } from "./dialogs.js";
import { h } from "./dom.js";

/* While the made-up server is chosen it answers in place of the real one; settings and links still go to the desktop app. */
const desk: Bridge = window.gc || browser();
let made: DemoBridge | null = null;
export const gc = new Proxy({} as Bridge, { get: (_, k) => (made && made[k as keyof DemoBridge]) || desk[k as keyof Bridge] });
export const live: Live = {
  conn: { state: "connecting" },
  map: [],
  info: null,
  ctr: [],
  sys: null,
  tick: null,
  hist: [],
  alerts: [],
  hooks: {},
  settings: {} as WindowSettings,
  got: new Set(), // got: which readings have come in from this server
  clear() {
    Object.assign(this, { info: null, ctr: [], sys: null, tick: null, hist: [] });
    this.got.clear();
  },
  on(k, fn) {
    (this.hooks[k] ||= new Set()).add(fn);
    return () => this.hooks[k].delete(fn);
  },
  fire(k, m) {
    for (const f of [...(this.hooks[k] || [])])
      try {
        f(m as never);
      } catch (e) {
        console.error(e);
      }
  },
};
/* Looking back in time swaps the live readings for old ones, so every screen shows that moment without knowing about it. */
export const apply = (m: LiveMessage) => {
  if (m.t === "conn") {
    live.conn = m;
    if (m.state === "none") live.clear();
  } else if (m.t === "info") {
    if (live.info && live.info.host !== m.host) live.clear();
    live.info = m;
  } else if (m.t === "ctr") live.ctr = m.list;
  else if (m.t === "sys") live.sys = m;
  else if (m.t === "tick") {
    live.tick = m;
    live.hist.push(m);
    if (live.hist.length > 1200) live.hist.shift();
  }
  live.got.add(m.t);
  (live.fire as Fire)(m.t, m);
};
type Fire = (kind: string, message?: unknown) => void;
const take = (k: string, message: unknown) => {
  const m = message as LiveMessage;
  if (k !== "live") return (live.fire as Fire)(k, m);
  if (live.past && m.t !== "conn") {
    if (m.t === "tick") live.now!.hist.push(m);
    (live.now as unknown as Record<string, unknown>)[m.t] = m.t === "ctr" ? m.list : m;
    return;
  }
  apply(m);
};
desk.on((k, message) => {
  const m = message as Partial<WindowSettings> | null;
  if (k === "settings" && m?.servers) live.settings.servers = m.servers;
  if (!(made && k === "live")) take(k, m);
});
/* Starts or stops the made-up server when the chosen one changes. */
export function pickDemo() {
  const s = live.settings.servers?.find((s) => s.id === live.settings.current),
    on = !!s && !!(s.demo || live.settings.browser);
  if (on === !!made) return;
  live.clear();
  if (on) made = demo(take);
  else {
    made!.stop();
    made = null;
  }
}
live.on("settings", pickDemo);
/* Changes to another server. Where its things are may differ, so those settings come along. */
export async function useServer(id: string) {
  live.fire("leave");
  live.settings.current = id;
  live.clear();
  live.conn = { t: "conn", state: "connecting" };
  for (const k of ["conn", "ctr"] as const) (live.fire as Fire)(k, live[k]);
  pickDemo();
  await desk.connect(id);
  live.settings.paths = (await desk.settings()).paths;
  live.fire("settings");
}
export function setPast(f: Frame | null) {
  if (!f) {
    if (!live.past) return;
    const n = live.now!;
    live.past = null;
    Object.assign(live, { ctr: n.ctr, sys: n.sys, tick: n.tick, hist: n.hist.slice(-1200) });
  } else {
    if (!live.past) live.now = { ctr: live.ctr, sys: live.sys, tick: live.tick, hist: live.hist };
    const by = new Map(live.now!.ctr.map((c) => [c.name, c])),
      id = (n: string) => by.get(n)?.id || n,
      ST: Record<StateCode, [Container["state"], string]> = {
        r: ["running", "Running"],
        s: ["running", "Up (health: starting)"],
        u: ["running", "Up (unhealthy)"],
        g: ["gone", "Not running, though Docker listed it as up"],
        R: ["restarting", "Restarting"],
        p: ["paused", "Paused"],
        x: ["exited", "Stopped"],
      };
    const t = (r: Moment): Tick => {
      const v = r.v,
        dt = v[2] + v[3];
      return {
        at: r.at,
        cpu: v[0],
        io: 0,
        steal: 0,
        load: [v[4], v[4], v[4]],
        mem: { total: v[10], avail: v[10] * (1 - v[1] / 100), swapTotal: v[11], swapFree: v[11] * (1 - v[5] / 100) },
        disk: { total: dt, used: v[2], avail: v[3] },
        net: [v[6], v[7]],
        rw: [v[8], v[9]],
        up: null,
        ctr: Object.fromEntries(
          Object.entries(r.c)
            .filter(([, c]) => "rsu".includes(c[0]))
            .map(([n, c]) => [id(n), [c[1], c[2] * 1048576]]),
        ),
      };
    };
    live.past = f.at;
    live.ctr = Object.entries(f.c).map(([n, c]) => ({
      image: "",
      rules: [],
      ports: [],
      project: "",
      dir: "",
      service: "",
      ...by.get(n),
      id: id(n),
      name: n,
      state: ST[c[0]][0],
      status: ST[c[0]][1],
    }));
    live.sys = { failed: [], reboot: false };
    live.hist = f.hist.map(t);
    live.tick = t(f);
  }
  for (const k of ["ctr", "sys", "tick"] as const) (live.fire as Fire)(k, live[k]);
  live.fire("past", live.past);
}
export const inPast = () =>
  live.past && (toast("You're looking at the past. Go back to now to change things.", "bad", ["Now", () => live.fire("leave")]), true);
export const ctr = {
  sick: (c: Container) => /\(unhealthy\)/.test(c.status),
  sites: (c: Container) => [
    ...new Set(
      c.rules.flatMap((r) => [...r.matchAll(/Host\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]))),
    ),
  ],
  state(c: Container): [kind: string, text: string] {
    return c.state !== "running"
      ? c.state === "gone"
        ? ["bad", "Not running"]
        : c.state === "restarting"
          ? ["bad", "Restarting"]
          : c.state === "paused"
            ? ["warn", "Paused"]
            : ["off", "Stopped"]
      : ctr.sick(c)
        ? ["bad", "Unhealthy"]
        : /health: starting/.test(c.status)
          ? ["warn", "Starting"]
          : ["ok", "Running"];
  },
  tag: (img: string) => {
    const i = img.lastIndexOf(":"),
      t = i > img.lastIndexOf("/") ? img.slice(i + 1) : "latest";
    return /^[0-9a-f]{40}$/.test(t) ? t.slice(0, 7) : t;
  },
  base: (img: string) => {
    const i = img.lastIndexOf(":");
    return i > img.lastIndexOf("/") ? img.slice(0, i) : img;
  },
  key: (c: Container) =>
    /(^|\/)(traefik|caddy|nginx-proxy|nginx-proxy-manager)(:|$)/.test(c.image) || /(^|-)(proxy|traefik|caddy)$/.test(c.name), // losing the reverse proxy takes every site down
};
export const pill = ([k, t]: readonly [kind: string, text: string]) => h("span", { class: "pill " + k }, h("i"), t);
export const saveSettings = (o: Partial<WindowSettings>) => {
  Object.assign(live.settings, o);
  pickDemo();
  return gc.save(o).catch(oops);
};
