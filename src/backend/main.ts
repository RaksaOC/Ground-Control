import { app, BrowserWindow, ipcMain, Notification, Tray, Menu, screen, nativeImage, dialog, shell, session } from "electron";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import * as pty from "node-pty";
import { Server, target, SSH, q } from "./core/ssh.js";
import * as setup from "./services/setup.js";
import { DATA, FRESH, persist, settings } from "./app/settings.js";
import { applyMenu } from "./app/menu.js";
import { claimScheme, servePages } from "./app/protocol.js";
import { atLogin } from "./app/login.js";
import { Watch } from "./services/watch.js";
import { ops, jobs, follows, fetches, upload, download } from "./services/operations/index.js";
import { V } from "./core/checks.js";
import { Recorder } from "./services/record.js";
import { Backups } from "./services/backup.js";
import { ask } from "./services/ask.js";
import { find } from "./core/tools.js";

import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import type { AnyOperation, AppContext, ServerArgs } from "./services/operations/index.js";
import type { Alert, Bridge, GoTo, Listener, Turn } from "../models/bridge.js";
import type { DownloadKind, Downloads, FollowName, Follows, JobName, Jobs, OpName } from "../models/ops.js";
import type { Tick, WatchOptions } from "../models/live.js";
import type { PastEvent } from "../models/record.js";
import type { ServerAddress } from "../models/server.js";
import type { Settings } from "../models/settings.js";

if (!app.requestSingleInstanceLock()) app.quit();
const UI = path.join(__dirname, "..", "frontend");
const LOG = path.join(DATA, "activity.jsonl");
const MAC = process.platform === "darwin",
  WIN = process.platform === "win32";
let win: BrowserWindow | null = null,
  panel: BrowserWindow | null = null,
  tray: Tray | null = null,
  srv: Server | null = null,
  watch: Watch | null = null,
  quitting = false,
  n = 0;
const emit: Listener = (k, m) => {
  for (const w of [win, panel])
    if (w && !w.isDestroyed() && (w === win || w.isVisible() || k === "settings")) w.webContents.send("ev", k, m);
};
const rec = new Recorder(path.join(DATA, "record"));
let past: { at: number; server: string; list: PastEvent[]; err?: string } = { at: 0, server: "", list: [] };
const backups = new Backups(
  path.join(DATA, "backups.json"),
  () => settings.backups,
  () => settings.current,
  (k: "alert" | "backups", m: Alert | object) => (k === "alert" ? alertUser(m as Alert) : emit(k, m)),
);
const terms = new Map<string, pty.IPty>(),
  streams = new Map<string, () => void>();
let running = 0;
const here = () => settings.servers.find((s) => s.id === settings.current) || settings.servers[0],
  paths = (): AppContext => ({ ...settings.paths, ...here()?.paths, proxy: here()?.proxy || null });

/* What was done from here, kept on this computer only. File contents, database rows and secrets are never written down. */
function note(op: string, args: object | undefined, ok: boolean, err?: string) {
  const { text, sql, env, ...rest } = (args || {}) as Record<string, unknown>,
    what = Object.entries(rest)
      .filter(([k, v]) => v !== undefined && v !== false && k !== "script")
      .map(([k, v]) => k + ": " + (Array.isArray(v) ? v.join(", ") : v))
      .join("  ")
      .slice(0, 400);
  const e = {
    t: Date.now(),
    server: settings.current,
    op,
    what:
      what +
      (sql
        ? "  " +
          String(sql)
            .replace(/\s+/g, " ")
            .replace(/'[^']*'/g, "'…'")
            .slice(0, 160)
        : ""),
    ok,
    err: err ? String(err).slice(0, 300) : undefined,
  };
  fs.mkdirSync(DATA, { recursive: true });
  fs.appendFileSync(LOG, JSON.stringify(e) + "\n", { mode: 0o600 });
  emit("activity", e);
}
function alertUser(a: Alert) {
  a.at = Date.now();
  emit("alert", a);
  if (!settings.notify || !Notification.isSupported() || (win?.isFocused() && !win.isMinimized())) return;
  const x = new Notification({ title: a.title, body: a.body, silent: a.level === "ok" });
  x.on("click", () => {
    show();
    if (a.go) emit("go", a.go);
  });
  x.show();
}
function connect() {
  watch?.close();
  for (const s of streams.values()) s();
  streams.clear();
  for (const t of terms.values()) t.kill();
  terms.clear();
  const c = here();
  srv?.close();
  srv = watch = null;
  if (c?.demo) return;
  if (!c) return emit("live", { t: "conn", state: "none" });
  try {
    srv = new Server(c);
  } catch (e) {
    return emit("live", { t: "conn", state: "off", error: (e as Error).message });
  }
  watch = new Watch(
    srv,
    (k, m) => {
      emit(k, m);
      if (m.t === "tick") {
        tick(m);
        if (watch?.last.ctr) rec.add(settings.current, m, watch.last.ctr.list);
      }
      if (m.t === "conn" && m.state !== "on") tick(null);
      if (m.t === "info") {
        setTimeout(sync, 4000);
        learn(srv!, c.id);
      }
    },
    alertUser,
  );
  pace();
}
/* Now and then: which programs the server has, so apps that can't work there say so. */
async function learn(v: Server, id: string, force?: boolean) {
  const get = () => settings.servers.find((s) => s.id === id);
  if (!get() || (!force && get()!.can?.at! > Date.now() - 86400e3)) return;
  const can = await setup.look(v).catch(() => null),
    s = get();
  if (!can || !s) return null;
  settings.servers = settings.servers.map((x) => (x === s ? { ...s, can, proxy: s.proxy?.own ? s.proxy : can.proxy } : x));
  persist();
  emit("settings", { servers: settings.servers });
  return can;
}
/* Readings the server kept while this app was closed, if its recorder is on. */
async function sync() {
  const s = settings.current,
    v = srv;
  try {
    const t = await v!.need('test -f "$HOME/.ground-control/rec.py" && echo yes || true');
    if (t.trim() !== "yes" || v !== srv) return;
    const n = rec.merge(s, await ops["rec.since"].run(v!, { since: Math.floor(rec.last(s) || Date.now() / 1000 - 31 * 86400) }));
    if (n) emit("record", {});
  } catch {}
}
async function events(from = 0, to = 1e11) {
  const s = settings.current;
  if (srv && (past.server !== s || Date.now() - past.at > 60000)) {
    past = { at: Date.now(), server: s, list: past.server === s ? past.list : [] };
    try {
      past.list = await ops["past.read"].run(srv, paths());
    } catch (e) {
      past.at = 0;
      past.err = (e as Error).message;
    }
  }
  const seen = rec.events(s, from, to),
    l: PastEvent[] = [...seen];
  for (const e of past.server === s ? past.list : [])
    if (e.t >= from && e.t <= to) {
      const same = seen.find((x) => x.who === e.who && x.kind === e.kind && Math.abs(x.t - e.t) < 400);
      if (same) {
        if (e.why) same.why = e.why;
      } else if (!(e.kind === "ok" && past.list.some((d) => d.kind === "deploy" && d.who === e.who && Math.abs(d.t - e.t) < 400)))
        l.push(e);
    }
  try {
    for (const x of fs.readFileSync(LOG, "utf8").trim().split("\n")) {
      const o = JSON.parse(x),
        t = o.t / 1000;
      if (o.server === s && t >= from && t <= to && !(o.op === "app.deploy" && o.ok))
        l.push({ t, kind: "you", op: o.op, what: o.what, ok: o.ok, why: o.err });
    }
  } catch {}
  return l.sort((a, b) => a.t - b.t);
}
/* After a deploy, trouble in the logs is counted for five minutes and compared with the ten minutes before. */
async function guard(name: string, dir: string, before: number) {
  const s = srv,
    t0 = Math.floor(Date.now() / 1000);
  emit("guard", { name, until: Date.now() + 300e3 });
  for (const wait of [120e3, 180e3]) {
    await new Promise((r) => setTimeout(r, wait));
    if (srv !== s) return;
    try {
      const n = await ops["app.errors"].run(s!, { dir, since: t0 } as ServerArgs<"app.errors">),
        mins = (Date.now() / 1000 - t0) / 60;
      if (n >= 5 && n / mins > 3 * Math.max(0.2, before / 10)) {
        emit("guard", { name, bad: true });
        return alertUser({
          level: "bad",
          title: `${name} logs more errors since the deploy`,
          body: `${n} in ${Math.round(mins)} minutes. You can go back to the version before.`,
          go: ["apps", { name, tab: "Deploys" }],
        });
      }
    } catch {}
  }
  emit("guard", { name, ok: true });
}
/* Once a day, when things are calm. */
async function sizes() {
  const s = settings.current,
    v = srv,
    t = watch?.last.tick;
  if (
    watch?.conn?.state !== "on" ||
    !t ||
    t.load[0] > (watch.last.info?.cores || 2) * 2 ||
    Date.now() / 1000 - (rec.kinds(s).at(-1)?.t || 0) < 22 * 3600
  )
    return;
  const k = await ops["store.kinds"].run(v!);
  if (v === srv) rec.kinds(s, k);
}
const pace = () => watch?.send({ rate: (win && win.isVisible() && !win.isMinimized()) || panel?.isVisible() ? settings.rate : 30 });
function tick(m: Tick | null) {
  if (!tray) return;
  tray.setTitle(m ? " " + Math.round(m.cpu) + "%" : " –", { fontType: "monospacedDigit" });
  tray.setToolTip(
    m
      ? `Processor ${Math.round(m.cpu)}%  ·  Memory ${Math.round(100 * (1 - m.mem.avail / m.mem.total))}%  ·  Disk ${Math.round((100 * m.disk.used) / (m.disk.used + m.disk.avail))}%`
      : "Not connected",
  );
}
function makeTray() {
  if (!settings.tray) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (tray) return;
  const i = nativeImage.createFromPath(path.join(UI, MAC ? "tray.png" : "icon-256.png"));
  if (MAC) i.setTemplateImage(true); // the Mac takes tray@2x.png by itself
  try {
    tray = new Tray(MAC ? i : i.resize({ height: 32 }));
  } catch {
    return;
  }
  tick(null);
  const m = Menu.buildFromTemplate([
    { label: "Open Ground Control", click: show },
    {
      label: "Terminal",
      click: () => {
        show();
        emit("go", ["terminal"]);
      },
    },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]);
  if (process.platform === "linux") tray.setContextMenu(m);
  else tray.on("right-click", () => tray!.popUpContextMenu(m));
  tray.on("click", drop);
}
/* The small panel under the menu bar icon. */
let hidden: number | undefined; // when the panel last closed by itself
function drop() {
  if (panel?.isVisible()) return panel.hide();
  if (Date.now() - hidden! < 250) return; // the click that closed it
  const open = () => {
    const b = tray!.getBounds(),
      a = screen.getDisplayMatching(b).workArea,
      [w] = panel!.getSize();
    panel!.setPosition(
      Math.round(Math.min(a.x + a.width - w - 8, Math.max(a.x + 8, b.x + b.width / 2 - w / 2))),
      Math.round(b.y > a.y + a.height / 2 ? Math.min(b.y, a.y + a.height) - panel!.getSize()[1] - 5 : b.y + b.height + 5),
    );
    panel!.show();
    panel!.focus();
    pace();
    emit("shown", {});
    for (const m of watch?.replay() || []) if (m) panel!.webContents.send("ev", "live", m);
  };
  if (panel) return open();
  panel = new BrowserWindow({
    width: 348,
    height: 620,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    transparent: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (MAC) panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panel.setAlwaysOnTop(true, "pop-up-menu");
  panel.webContents.on("will-navigate", (e) => e.preventDefault());
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.on("blur", () => {
    hidden = Date.now();
    panel!.hide();
    pace();
  });
  panel.loadURL("app://gc/panel.html");
  panel.webContents.once("did-finish-load", open);
}
function show() {
  if (!win) make();
  else {
    win.show();
    win.focus();
  }
  pace();
}

function make() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    titleBarStyle: "hidden",
    ...(MAC
      ? { trafficLightPosition: { x: 14, y: 12 } }
      : { titleBarOverlay: { color: "#00000000", symbolColor: "#ffffff", height: 37 }, icon: path.join(UI, "icon-256.png") }),
    backgroundColor: "#0b0c0d",
    title: "Ground Control",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  if (settings.bounds) win.setBounds(settings.bounds);
  win.loadURL("app://gc/index.html");
  win.once("ready-to-show", () => {
    win!.show();
    pace();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("close", (e) => {
    settings.bounds = win!.getNormalBounds();
    persist();
    if (!quitting && !MAC && !tray) return app.quit();
    if (!quitting) {
      e.preventDefault();
      win!.hide();
      pace();
    }
  });
  for (const e of ["show", "hide", "minimize", "restore"] as const) win.on(e as "show", pace);
  win.on("enter-full-screen", () => emit("full", true));
  win.on("leave-full-screen", () => emit("full", false));
}
const outside = (url: string) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
};

/* Only our own page may call these. Errors go back as plain text. */
const ours = (e: IpcMainEvent | IpcMainInvokeEvent) => e.senderFrame && e.senderFrame.url.startsWith("app://gc/");
const on = <A extends any[]>(ch: string, fn: (...args: A) => unknown) =>
  ipcMain.handle(ch, async (e, ...a) => {
    try {
      if (!ours(e)) throw new Error("Not allowed.");
      return { data: await fn(...(a as A)) };
    } catch (x) {
      return { error: String((x as Error)?.message || x) };
    }
  });
const need = () =>
  srv ||
  (() => {
    throw new Error("No server is connected.");
  })();

on("op", async (name: OpName, args: object) => {
  const o = Object.hasOwn(ops, name) && (ops as unknown as Record<string, AnyOperation>)[name];
  if (!o) throw new Error("Unknown action.");
  try {
    const r = await o.run(o.local ? null : need(), { ...args, ...(name.startsWith("app.") ? paths() : {}) });
    if (o.change) {
      note(name, args, true);
      watch?.send({ now: true });
    }
    return r;
  } catch (e) {
    if (o.change) note(name, args, false, (e as Error).message);
    throw e;
  }
});
on("job", async (name: JobName, args: Jobs["app.deploy"], title?: string) => {
  if (!Object.hasOwn(jobs, name)) throw new Error("Unknown action.");
  const dir = name === "app.deploy" && args.dir,
    before = dir
      ? await ops["app.errors"].run(need(), { dir, since: Math.floor(Date.now() / 1000) - 600 } as ServerArgs<"app.errors">).catch(() => 0)
      : 0;
  const script = (jobs[name] as (args: object) => string)({ ...args, ...(({ script, log }) => ({ script, log }))(paths()) }),
    id = "j" + ++n;
  setImmediate(() => {
    running++;
    need().job(
      script,
      (d) => emit("job", { id, d }),
      (code, err) => {
        running--;
        note(name, args, code === 0, err || (code ? "code " + code : ""));
        emit("job", { id, end: true, code, err });
        watch?.send({ now: true });
        if (dir && code === 0) guard(args.name, dir, before);
        if (!win?.isFocused())
          alertUser({ level: code ? "bad" : "ok", title: (title || name) + (code ? " failed" : " finished"), body: "" });
      },
    );
  });
  return id;
});
on("follow", <K extends FollowName>(name: K, args: Follows[K]) => {
  if (!Object.hasOwn(follows, name)) throw new Error("Unknown log.");
  if (streams.size >= 4) throw new Error("Four live logs are already open. Close one first.");
  const id = "f" + ++n;
  let buf = "",
    t: NodeJS.Timeout | null = null;
  const flush = () => {
    t = null;
    if (buf) emit("follow", { id, d: buf });
    buf = "";
  };
  streams.set(
    id,
    need().follow(
      follows[name](args),
      (d) => {
        buf += d;
        if (buf.length > 2e6) buf = buf.slice(-1e6);
        t ||= setTimeout(flush, 80);
      },
      (code, err) => {
        flush();
        streams.delete(id);
        emit("follow", { id, end: true, code, err });
      },
    ),
  );
  return id;
});
on("unfollow", (id: string) => {
  streams.get(id)?.();
  streams.delete(id);
});
on("term", ({ container, cwd, cols = 100, rows = 30 }: Parameters<Bridge["term"]>[0]) => {
  const id = "t" + ++n,
    s = need();
  const cmd = container
    ? `docker exec -it ${V.id(container)} sh -c ${q("command -v bash >/dev/null && exec bash || exec sh")}`
    : cwd
      ? `cd ${q(V.path(cwd))}; exec bash -l`
      : "";
  const p = pty.spawn(SSH, [...s.way, "-o", "ServerAliveInterval=20", "-tt", s.host, ...(cmd ? [cmd] : [])], {
    name: "xterm-256color",
    cols: V.int(cols, 2, 1000),
    rows: V.int(rows, 2, 500),
    cwd: os.homedir(),
    env: { ...process.env, TERM: "xterm-256color", LANG: process.env.LANG || "en_US.UTF-8" },
  });
  return term(id, p);
});
const term = (id: string, p: pty.IPty) => {
  terms.set(id, p);
  p.onData((d) => emit("term", { id, d }));
  p.onExit(({ exitCode }) => {
    terms.delete(id);
    emit("term", { id, end: true, code: exitCode });
  });
  return id;
};
ipcMain.on("term:write", (e, id: string, d: unknown) => {
  if (ours(e) && typeof d === "string") terms.get(id)?.write(d);
});
ipcMain.on("term:size", (e, id: string, c: number, r: number) => {
  if (ours(e) && c > 1 && r > 1)
    try {
      terms.get(id)?.resize(c | 0, r | 0);
    } catch {}
});
ipcMain.on("term:kill", (e, id: string) => {
  if (ours(e)) {
    terms.get(id)?.kill();
    terms.delete(id);
  }
});
ipcMain.on("watch", (e, o: WatchOptions) => {
  if (ours(e)) watch?.send({ ...(typeof o.procs === "boolean" ? { procs: o.procs } : {}), ...(o.now ? { now: true } : {}) });
});

on("upload", async (dir: string, root?: boolean, files?: string[] | null) => {
  let l = files;
  if (!l) {
    const r = await dialog.showOpenDialog(win!, { properties: ["openFile", "multiSelections"], buttonLabel: "Upload" });
    l = r.filePaths;
  }
  let ok = 0;
  for (const f of l) {
    if (!path.isAbsolute(f) || !fs.statSync(f).isFile()) throw new Error("Only files can be uploaded, not folders.");
    const name = path.basename(f);
    let last = 0;
    try {
      await upload(need(), f, dir, root, (p) => {
        if (Date.now() - last > 150 || p === 1) {
          last = Date.now();
          emit("move", { name, up: true, p });
        }
      });
      note("files.upload", { name, dir }, true);
      ok++;
    } catch (e) {
      note("files.upload", { name, dir }, false, (e as Error).message);
      throw e;
    } finally {
      emit("move", { name, end: true });
    }
  }
  return ok;
});
on("download", async <K extends DownloadKind>(kind: K, args: Downloads[K], name: string) => {
  if (!Object.hasOwn(fetches, kind)) throw new Error("Unknown download.");
  const script = fetches[kind](args),
    r = await dialog.showSaveDialog(win!, { defaultPath: path.join(app.getPath("downloads"), path.basename(String(name))) });
  if (r.canceled) return null;
  let last = 0;
  const label = path.basename(r.filePath);
  try {
    const b = await download(need(), script, r.filePath, (bytes) => {
      if (Date.now() - last > 200) {
        last = Date.now();
        emit("move", { name: label, bytes });
      }
    });
    return { path: r.filePath, bytes: b };
  } finally {
    emit("move", { name: label, end: true });
  }
});
on("settings", () => ({
  ...settings,
  paths: { ...settings.paths, ...here()?.paths },
  home: os.homedir(),
  version: app.getVersion(),
  platform: process.platform,
}));
on("save", (s: Partial<Settings>) => {
  const ways = () => JSON.stringify([settings.servers.map((x) => [x.id, x.host, x.port, x.key]), settings.current]),
    was = ways();
  for (const x of s.servers || []) if (!x.demo) target(x);
  if (s.paths) {
    const id = here()?.id,
      p = s.paths;
    settings.servers = settings.servers.map((x) => (x.id === id ? { ...x, paths: { ...x.paths, ...p } } : x));
    if (id) delete (s = { ...s }).paths;
  }
  for (const k of Object.keys(FRESH)) if (k in s) (settings as unknown as Record<string, unknown>)[k] = s[k as keyof Settings];
  persist();
  makeTray();
  pace();
  emit("settings", {});
  if (app.isPackaged && "login" in s) atLogin(!!settings.login);
  if (ways() !== was) connect();
});
on("range", (from: number, to: number) => rec.range(settings.current, +from, +to));
on("frame", (t: number) => rec.frame(settings.current, +t));
on("events", (from: number, to: number) => events(+from, +to));
on("forecast", () => rec.forecast(settings.current));
on("sync", sync);
const asks = new Map<string, AbortController>();
on("ask", async (id: string, question: string, before: Turn[], snap: string) => {
  const c = new AbortController(),
    s = need();
  asks.set(id, c);
  try {
    const l = watch?.last.ctr?.list || [];
    return await ask({
      srv: s,
      dir: path.join(DATA, "ask"),
      question: V.text(question, 8000),
      past: (before || []).map((p) => ({ q: V.text(p.q, 8000), a: V.text(p.a, 20000) })),
      snap: V.text(snap, 60000),
      names: l.map((x) => x.name),
      apps: [...new Set(l.map((x) => x.dir).filter(Boolean))].map((d) => ({ dir: d, name: path.posix.basename(d) })),
      events: () => events(),
      say: (m) => emit("ask", { id, ...m }),
      signal: c.signal,
    });
  } finally {
    asks.delete(id);
  }
});
on("ask.stop", (id: string) => asks.get(id)?.abort());
on("shot", async (r: Electron.Rectangle) => {
  const [w, h] = win!.getContentSize(),
    x = Math.max(0, Math.floor(r.x)),
    y = Math.max(0, Math.floor(r.y)),
    i = await win!.webContents.capturePage({
      x,
      y,
      width: Math.min(w - x, Math.round(r.width)),
      height: Math.min(h - y, Math.round(r.height)),
    });
  return i.isEmpty() ? null : i.toJPEG(88);
});
on("have", () => ({ claude: !!find("claude"), gh: !!find("gh") }));
on("go", (g?: GoTo) => {
  show();
  panel?.hide();
  if (g) emit("go", g);
});
on("backups", () => backups.list());
on("backup.now", async (k: string) => {
  const i = backups.item(k);
  if (i.server !== settings.current) throw new Error("Switch to that server first.");
  let last = 0;
  try {
    return await backups.make(need(), i, (bytes) => {
      if (Date.now() - last > 200) {
        last = Date.now();
        emit("move", { name: "Backup of " + i.db, bytes });
      }
    });
  } finally {
    emit("move", { name: "Backup of " + i.db, end: true });
  }
});
on("backup.test", (k: string, f: string) => backups.test(need(), backups.item(k), f));
on("backup.restore", async (k: string, f: string, to?: string) => {
  const i = backups.item(k),
    a = { db: i.db, from: f, to: to || i.db };
  if (i.server !== settings.current) throw new Error("Switch to that server first.");
  try {
    let safe;
    if (!to) safe = await backups.make(need(), i);
    await backups.restore(need(), i, f, to || i.db, !!to);
    note("backup.restore", a, true);
    return safe;
  } catch (e) {
    note("backup.restore", a, false, (e as Error).message);
    throw e;
  }
});
on("backup.folder", async (pick?: boolean) => {
  if (!pick) {
    fs.mkdirSync(backups.root(), { recursive: true, mode: 0o700 });
    await shell.openPath(backups.root());
    return;
  }
  const r = await dialog.showOpenDialog(win!, { properties: ["openDirectory", "createDirectory"], buttonLabel: "Keep backups here" });
  return r.filePaths[0] || null;
});
on("connect", (id: string) => {
  if (!settings.servers.some((s) => s.id === id)) throw new Error("Unknown server.");
  settings.current = id;
  persist();
  connect();
});
on("retry", () => watch?.retry());
on("replay", () => watch?.replay() || [{ t: "conn", state: "none" }]);
on("activity", () => {
  try {
    return fs
      .readFileSync(LOG, "utf8")
      .trim()
      .split("\n")
      .slice(-500)
      .map((l) => JSON.parse(l))
      .reverse();
  } catch {
    return [];
  }
});
on("open", (url: string) => outside(url));
on("full", () => win!.setFullScreen(!win!.isFullScreen()));
on("quit", () => app.quit());
on("chrome", (c: string) => {
  if (!MAC && /^#[0-9a-f]{6}$/i.test(c))
    try {
      win!.setTitleBarOverlay({ color: "#00000000", symbolColor: c, height: 37 });
    } catch {}
});
on("hosts", () => setup.saved());
/* Adding a server. `s` is { host, port, key }; nothing is saved until the window saves it. */
const only = (s?: Partial<ServerAddress>) => ({ host: s?.host!, port: s?.port || undefined, key: s?.key || undefined });
on("setup.test", (s: ServerAddress) => setup.test(only(s)));
on("setup.trust", (s: ServerAddress, print: string) => setup.trust(only(s), print));
on("setup.look", (s: ServerAddress) => setup.look(only(s)));
on("setup.again", () => learn(need(), here().id, true));
on("setup.letin", async (s: ServerAddress, cols = 90, rows = 12) =>
  term(
    "t" + ++n,
    pty.spawn(SSH, await setup.letIn(only(s)), {
      name: "xterm-256color",
      cols: V.int(cols, 2, 1000),
      rows: V.int(rows, 2, 500),
      cwd: os.homedir(),
      env: { ...process.env, TERM: "xterm-256color" },
    }),
  ),
);
on("setup.key", async () => {
  const r = await dialog.showOpenDialog(win!, {
    defaultPath: path.join(os.homedir(), ".ssh"),
    properties: ["openFile", "showHiddenFiles"],
    buttonLabel: "Use this key",
  });
  return r.filePaths[0] || null;
});

claimScheme();
app.on("second-instance", show);
app.on("activate", show);
app.on("window-all-closed", () => {});
app.on("before-quit", (e) => {
  if (running && !quitting) {
    const r = dialog.showMessageBoxSync(win!, {
      message: "Something is still running",
      detail: "It will carry on by itself on the server if you quit.",
      buttons: ["Quit", "Stay"],
      cancelId: 1,
    });
    if (r) return e.preventDefault();
  }
  quitting = true;
  rec.flush();
  watch?.close();
  for (const s of streams.values()) s();
  for (const t of terms.values()) t.kill();
  srv?.close();
});
app.whenReady().then(() => {
  servePages(UI);
  applyMenu({ mac: MAC, windows: WIN, emit, outside });
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === "clipboard-sanitized-write"));
  if (MAC && !app.isPackaged) app.dock!.setIcon(path.join(__dirname, "../../build/icon.png"));
  setInterval(() => backups.tick(watch?.conn?.state === "on" ? srv : null).catch(() => {}), 60000);
  setInterval(sync, 1800e3);
  setInterval(() => sizes().catch(() => {}), 600e3);
  make();
  makeTray();
  connect();
});
