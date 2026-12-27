const { contextBridge, ipcRenderer } = require("electron");
const call = async (ch, ...a) => { const r = await ipcRenderer.invoke(ch, ...a); if (r && r.error) throw new Error(r.error); return r?.data; };
contextBridge.exposeInMainWorld("gc", {
  op: (name, args) => call("op", name, args || {}),
  job: (name, args, title) => call("job", name, args || {}, title),
  follow: (name, args) => call("follow", name, args || {}), unfollow: (id) => call("unfollow", id),
  term: (o) => call("term", o || {}), termWrite: (id, d) => ipcRenderer.send("term:write", id, d), termSize: (id, c, r) => ipcRenderer.send("term:size", id, c, r), termKill: (id) => ipcRenderer.send("term:kill", id),
  upload: (dir, root, files) => call("upload", dir, root, files), download: (kind, args, name) => call("download", kind, args, name),
  settings: () => call("settings"), save: (s) => call("save", s), connect: (id) => call("connect", id), retry: () => call("retry"),
  watch: (o) => ipcRenderer.send("watch", o), replay: () => call("replay"), activity: () => call("activity"), open: (url) => call("open", url), hosts: () => call("hosts"), chrome: (c) => call("chrome", c), full: () => call("full"), quit: () => call("quit"),
  setup: { test: (s) => call("setup.test", s), trust: (s, p) => call("setup.trust", s, p), look: (s) => call("setup.look", s), again: () => call("setup.again"), letIn: (s, c, r) => call("setup.letin", s, c, r), key: () => call("setup.key") },
  range: (a, b) => call("range", a, b), frame: (t) => call("frame", t), events: (a, b) => call("events", a, b), forecast: () => call("forecast"), sync: () => call("sync"),
  ask: (id, q, past, snap) => call("ask", id, q, past, snap), askStop: (id) => call("ask.stop", id), have: () => call("have"), go: (g) => call("go", g),
  backups: () => call("backups"), backupNow: (k) => call("backup.now", k), backupTest: (k, f) => call("backup.test", k, f), backupRestore: (k, f, to) => call("backup.restore", k, f, to), backupFolder: (pick) => call("backup.folder", pick),
  shot: (r) => call("shot", r),
  pathOf: (f) => require("electron").webUtils.getPathForFile(f),
  on: (fn) => ipcRenderer.on("ev", (_, k, m) => fn(k, m)),
});
