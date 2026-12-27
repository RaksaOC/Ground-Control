/* The settings, kept in one file in the app's own folder. */
import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { Settings } from "../../models/settings.js";

if (process.env.GC_DATA) app.setPath("userData", process.env.GC_DATA); // for tests
export const DATA = app.getPath("userData");
const SETTINGS = path.join(DATA, "settings.json");
/* What each installation starts with. A server is { id, name, host, port, key, paths, proxy, can }; the last three are filled in by looking at it. */
const PATHS = { stacks: "~/apps", script: "", log: "~/.ground-control/deploy.log" };
export const FRESH: Settings = { v: 2, servers: [], current: "", look: "launch", mode: "dark", wall: "launch", rate: 3, notify: true, tray: true, dock: null, wins: {}, widgets: true, board: null, groups: [], assist: true, commands: [], layouts: [], glass: true, login: false, asked: false, toured: false, backups: { dir: "~/Ground Control Backups", at: "02:00", keep: 7, list: [] }, paths: PATHS };
const read = (): Settings => { try { const o = JSON.parse(fs.readFileSync(SETTINGS, "utf8")); if (!o.v) Object.assign(o, { v: 2, look: FRESH.look, wall: FRESH.wall, toured: !!o.servers?.length }); return { ...FRESH, ...o }; } catch {} return { ...FRESH }; };
/** The one copy every part of the app reads and changes; `persist` writes it down. */
export const settings = read();
export const persist = () => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SETTINGS + ".tmp", JSON.stringify(settings, null, 1), { mode: 0o600 }); fs.renameSync(SETTINGS + ".tmp", SETTINGS); };
