/* What's wrong, what it breaks, and what to do about it. Problems that come from one cause are shown as that one cause. */
import { gc, live, ctr, bytes, act, sure } from "../lib/core.js";
import { open } from "../shell/wm.js";
import type { Container } from "../../models/live.js";
import type { WinArgs } from "../models/ui.js";
/** One thing that's wrong. hit: what it breaks. */
export interface Trouble {
  id: string;
  level: "bad" | "warn";
  text: string;
  sub?: string;
  hit?: string[];
}
export interface Fix {
  label: string;
  note?: string;
  open?: boolean;
  run: () => unknown;
}
export interface Diagnosis {
  what: string;
  rows?: [title: string, rows: [label: string, value: string, id: string][]];
  at?: number;
  names?: string[];
  hit?: string[];
  fixes: Fix[];
  said?: string;
  logs?: string;
  unit?: string;
  why?: string;
}
export const kind = (c: Pick<Container, "image" | "name">) =>
  /postgres|postgis|timescale/i.test(c.image)
    ? "PostgreSQL"
    : /mongo/i.test(c.image)
      ? "MongoDB"
      : /redis|valkey|dragonfly/i.test(c.image)
        ? "Redis"
        : /mysql|mariadb/i.test(c.image)
          ? "MySQL"
          : /minio/i.test(c.image + c.name)
            ? "MinIO"
            : "";
/* A name for people: without the random letters and the trailing number that tools add. */
export const nice = (n: string): string => {
  const c = live.ctr.find((x) => x.name === n),
    s = n.replace(/-?[a-z0-9]{24}$/, "").replace(/-1$/, "");
  return s && s !== "mongo" && s !== "minio" ? s : c && kind(c) ? kind(c) + (s ? "" : " " + n.slice(0, 5)) : s || n;
};
export const list = (l: string[], max = 3) =>
  l.length > max
    ? l.slice(0, max - 1).join(", ") + ` and ${l.length - max + 1} more`
    : l.length > 1
      ? l.slice(0, -1).join(", ") + " and " + l.at(-1)
      : l[0] || "";
live.map = [];
let sig = "",
  wait: ReturnType<typeof setTimeout> | undefined,
  err: Error | null = null;
export const mapReady = () => sig !== "",
  mapError = () => err;
const loadMap = () => {
  if (live.past || live.conn.state !== "on" || !live.ctr.length) return;
  const s =
    live.settings.current +
    live.ctr
      .map((c) => c.id)
      .sort()
      .join();
  if (s === sig) return;
  clearTimeout(wait);
  wait = setTimeout(
    async () => {
      try {
        live.map = await gc.op("map.read");
        sig = s;
        err = null;
      } catch (e) {
        err = e as Error;
      }
      live.fire("map");
    },
    sig ? 6000 : err ? 60 : 600,
  );
};
export const mapAgain = () => {
  err = null;
  live.fire("map");
  loadMap();
};
live.on("ctr", loadMap);
const look = async () => {
  try {
    live.forecast = await gc.forecast();
    live.fire("map");
  } catch {}
};
live.on("info", look);
setInterval(look, 1800e3);
live.on("record", look);
const walk = (from: string, a: 0 | 1, b: 0 | 1) => {
  const seen = new Set<string>(),
    q = [from];
  while (q.length) {
    const x = q.pop();
    for (const e of live.map)
      if (e[a] === x && !seen.has(e[b]) && e[b] !== from) {
        seen.add(e[b]);
        q.push(e[b]);
      }
  }
  return [...seen];
};
export const needs = (n: string) => walk(n, 0, 1),
  users = (n: string) => walk(n, 1, 0);
const get = (n: string) => live.ctr.find((c) => c.name === n),
  up = (c?: Container): boolean | undefined => c && c.state === "running",
  down = (c?: Container): boolean | undefined =>
    c &&
    (["gone", "restarting"].includes(c.state) ||
      (["exited", "dead"].includes(c.state) && live.map.some((e) => e[1] === c.name && up(get(e[0])))));
export const broken = (c: Container) => down(c) || ctr.sick(c);
const SAY = (c: Container) => (c.state === "restarting" ? "keeps restarting" : down(c) ? "isn't running" : "is unhealthy");

/* [{id, level, text, sub, hit}] worst first. */
export function troubles(): Trouble[] {
  const l: Trouble[] = [],
    t = live.tick,
    bad = live.ctr.filter(broken),
    dead = bad.filter(down),
    under = new Map<string, string>();
  for (const c of bad) {
    const d = needs(c.name)
      .map(get)
      .filter((x) => down(x) && !needs(x!.name).some((y) => down(get(y)))) as Container[];
    if (!d.length || (dead.includes(c) && !d.some((x) => x !== c))) continue;
    if (d[0] !== c) under.set(c.name, d[0].name);
  }
  for (const c of bad)
    if (!under.has(c.name)) {
      const hit = [...under].filter(([, d]) => d === c.name).map(([n]) => n);
      l.push({
        id: "ctr:" + c.name,
        level: "bad",
        text: `${nice(c.name)} ${SAY(c)}`,
        sub: hit.length ? "Breaks " + list(hit.map(nice)) : "",
        hit,
      });
    }
  l.sort((a, b) => b.hit!.length - a.hit!.length);
  for (const u of live.sys?.failed || []) l.push({ id: "unit:" + u, level: "bad", text: u.replace(/\.service$/, "") + " failed" });
  if (t) {
    const d = (100 * t.disk.used) / (t.disk.used + t.disk.avail),
      s = t.mem.swapTotal && 100 * (1 - t.mem.swapFree / t.mem.swapTotal),
      f = !live.past && live.forecast?.left;
    if (d > 85 || (f && f < 14))
      l.push({
        id: "disk",
        level: d > 92 || (f && f < 3) ? "bad" : "warn",
        text: `Disk is ${Math.round(d)}% full`,
        sub: f && f < 30 ? `Full in ${days(f)}` : "",
      });
    if (s > 75) l.push({ id: "swap", level: "warn", text: "Memory is tight", sub: `Swap is ${Math.round(s)}% full` });
    if (live.info && t.load[1] > live.info.cores * 3)
      l.push({
        id: "load",
        level: "warn",
        text: "The server is overloaded",
        sub: `${t.load[1]} waiting for ${live.info.cores} processors`,
      });
  }
  for (const [c, n] of live.sys?.zombies || [])
    if (n > 300) {
      const x = live.ctr.find((y) => y.id === c);
      l.push({
        id: "zombies:" + (x?.name || ""),
        level: "warn",
        text: `${x ? nice(x.name) : "The system"} leaves dead processes`,
        sub: n.toLocaleString("en") + " so far",
      });
    }
  if (live.sys?.reboot) l.push({ id: "reboot", level: "warn", text: "Updates are waiting for a restart" });
  return l;
}
export const days = (n: number) => (n < 1 ? "less than a day" : n < 1.5 ? "about a day" : `about ${Math.round(n)} days`);

/* The same problem, looked into. what: one plain sentence. why: how it's known. fixes: smallest first. */
export async function diagnose(id: string): Promise<Diagnosis> {
  const i = id.indexOf(":"),
    k = i < 0 ? id : id.slice(0, i),
    n = i < 0 ? "" : id.slice(i + 1),
    t = live.tick,
    free = t?.disk.avail || 0,
    go = (label: string, note: string, ...g: [id: string, args?: WinArgs, fresh?: boolean]): Fix => ({
      label,
      note,
      open: true,
      run: () => open(...g),
    });
  const run = (label: string, note: string, name: string, a: string, ask?: Parameters<typeof sure> | false): Fix => ({
    label,
    note,
    run: async () => (!ask || (await sure(...ask))) && (await act("container.act", { id: name, act: a })) !== false,
  });
  if (k === "ctr") {
    const c = get(n);
    if (!c) return { what: "That container isn't there anymore.", fixes: [] };
    const s = await gc.op("container.inspect", { id: n }),
      S = s.State,
      hit = troubles().find((x) => x.id === id)?.hit || [],
      tail = (await gc.op("ctr.tail", { id: n, n: 40 }).catch(() => "")).trim(),
      when_ = Date.parse(S.FinishedAt),
      key =
        ctr.key(c) &&
        (["Restart " + nice(n) + "?", "Every website on the server goes offline for a moment.", "Restart"] as [string, string, string]);
    if (!up(c)) {
      const full = /no space left/i.test(S.Error + tail),
        oom = S.OOMKilled,
        what = full
          ? "The disk was full, so it crashed and couldn't start again."
          : oom
            ? "It ran out of memory, so the server stopped it."
            : c.state === "restarting"
              ? "It starts, crashes, and starts again."
              : S.ExitCode === 0
                ? "It ended normally and nobody started it again."
                : S.ExitCode === 137 || S.ExitCode === 143
                  ? "Something told it to stop."
                  : `It crashed (code ${S.ExitCode}).`;
      const f = [],
        room = `There is room now: ${bytes(free)} free.`;
      if (full && free < 1.5e9) f.push(go("Make room first", `Only ${bytes(free)} is free.`, "storage", { tab: "Clean up" }));
      f.push(
        run(
          c.state === "restarting" ? "Restart it" : "Start it",
          full
            ? free < 1.5e9
              ? "It may crash again until there is more room."
              : room
            : oom
              ? s.HostConfig.Memory
                ? `Its limit is ${bytes(s.HostConfig.Memory)}. If it happens again, raise it in its compose file.`
                : "It has no memory limit, so the whole server was short."
              : hit.length
                ? `Then ${list(hit.map(nice))} can reach it again.`
                : "",
          n,
          c.state === "restarting" ? "restart" : "start",
        ),
      );
      return {
        what: what + (c.state === "gone" ? " Docker still lists it as running, which is why nothing warned you." : ""),
        at: when_ > 0 ? when_ : 0,
        names: [n, ...hit],
        hit,
        fixes: f,
        said: full && S.Error ? S.Error : tail.split("\n").slice(-12).join("\n"),
        logs: n,
      };
    }
    const lh = S.Health?.Log?.at(-1),
      out = lh?.Output?.trim() || "",
      dep = needs(n)
        .map(get)
        .filter((x) => x && broken(x) && x.name !== n),
      low = /timed? ?out|deadline/i.test(out);
    return {
      what:
        `It's running, but its own health check fails${S.Health ? ` (${S.Health.FailingStreak.toLocaleString("en")} times in a row)` : ""}.` +
        (low ? " The check gets no answer in time, which often means the server is too busy." : "") +
        (dep.length ? ` It also uses ${list(dep.map((x) => nice(x!.name)))}, which has a problem too.` : ""),
      names: [n],
      hit: [],
      fixes: [run("Restart it", "Helps when it got stuck. If the check still fails after that, its log says why.", n, "restart", key)],
      said: [
        out,
        tail
          .split("\n")
          .filter((x) => /error|fail|refused|exception|fatal/i.test(x))
          .slice(-8)
          .join("\n"),
      ]
        .filter(Boolean)
        .join("\n\n"),
      logs: n,
    };
  }
  if (k === "unit")
    return {
      what: "This system service stopped with an error.",
      fixes: [{ label: "Restart it", run: async () => (await act("units.act", { unit: n, act: "restart" })) !== false }],
      said: (await gc.op("units.status", { unit: n }).catch(() => "")).split("\n").slice(0, 12).join("\n"),
      unit: n,
    };
  if (k === "disk") {
    const f = live.forecast;
    return {
      what: f?.left
        ? `It grows by ${bytes(f.day)} a day. At this pace it's full in ${days(f.left)}. A full disk is what crashes databases.`
        : `${bytes(free)} is left. A full disk is what crashes databases.`,
      fixes: [
        go("Clean up", "Old images, caches and logs that can go.", "storage", { tab: "Clean up" }),
        go("See what's big", "Folder by folder.", "storage", { tab: "Folders" }),
      ],
    };
  }
  if (k === "swap" || k === "load") {
    const m = k === "swap" ? 1 : 0,
      l = live.ctr
        .filter((c) => t!.ctr[c.id])
        .sort((a, b) => t!.ctr[b.id][m] - t!.ctr[a.id][m])
        .slice(0, 5);
    return {
      what:
        k === "swap"
          ? "The server ran short of memory and moved some to the disk, which is much slower. Everything on it feels slower."
          : "More work is waiting than the processors can do, so everything takes longer.",
      rows: [
        k === "swap" ? "Uses the most memory" : "Busiest right now",
        l.map((c) => [nice(c.name), k === "swap" ? bytes(t!.ctr[c.id][1]) : Math.round(t!.ctr[c.id][0]) + "%", c.name]),
      ],
      fixes: [
        go(
          "See every process",
          k === "swap" ? "Stop what you don't need, or give the server more memory." : "Find what's busy.",
          "activity",
          { by: k === "swap" ? "mem" : "cpu" },
        ),
      ],
    };
  }
  if (k === "zombies")
    return {
      what: "Its small helper programs end, but it never clears them away. They use no memory, but the server can only hold so many processes.",
      names: n ? [n] : [],
      hit: [],
      fixes: n
        ? [
            run("Restart it", "Clears them now. They build up again until its cause is fixed.", n, "restart", [
              "Restart " + nice(n) + "?",
              "It's offline for a moment.",
              "Restart",
            ]),
            ...(get(n)?.dir
              ? [
                  go("Stop it for good", "Add the line  init: true  under the service in its compose file.", "apps", {
                    name: get(n)!.dir.split("/").pop(),
                    tab: "Compose",
                  }),
                ]
              : []),
          ]
        : [],
    };
  if (k === "reboot")
    return {
      what: "Some updates are installed but only start working after the server restarts. Nothing is broken, so pick a quiet moment.",
      fixes: [go("Restart the server…", "Every website is offline for a few minutes.", "settings", { tab: "Server" })],
    };
  return { what: "This isn't a problem anymore.", fixes: [] };
}
export { get, up, down };
