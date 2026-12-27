import type { ServerConfig, ServerPaths } from "./server.js";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A part of the desktop: left, top, width and height as shares of the whole. */
export type Zone = [x: number, y: number, w: number, h: number];
export type ZoneName = "full" | "l" | "r" | "tl" | "tr" | "bl" | "br" | "l3" | "m3" | "r3" | "l23" | "r23";
/** A window as a saved layout remembers it. */
export interface PlacedWindow {
  id: string;
  args?: Record<string, unknown>;
  k: ZoneName | null;
  f?: Zone;
  r: number[];
}
/** The mode the user picked: always dark, always light, or as the computer has it. */
export type ColorMode = "dark" | "light" | "auto";
export interface SavedLayout {
  name: string;
  wins: PlacedWindow[];
}
export interface SavedCommand {
  id: string;
  name: string;
  cmd: string;
}
/** Apps the user put together, by their folders. */
export interface AppGroup {
  id: string;
  server: string;
  name: string;
  dirs: string[];
}
export type WidgetSize = "s" | "m" | "l";
/** A widget: its kind, its size, and its square counted from the top right. */
export interface Widget {
  k: string;
  s: WidgetSize;
  at: [column: number, row: number];
}
/** The dock holds app ids, "|" for a gap, and folders. */
export interface DockFolder {
  name: string;
  apps: string[];
}
export type DockItem = string | DockFolder;
export interface DockSettings {
  hide?: boolean;
  grow?: boolean;
  size?: WidgetSize;
  items?: DockItem[] | null;
}

export type DatabaseKind = "pg" | "mongo";
export interface BackupItem {
  server: string;
  c: string;
  db: string;
  kind: DatabaseKind;
  since?: number;
}
export interface BackupPlan {
  dir: string;
  at: string;
  keep: number;
  list: BackupItem[];
}
export interface BackupFile {
  f: string;
  size: number;
  at: number;
}
/** How the last backups of one database went. */
export interface BackupState {
  at?: number;
  tried?: number;
  tries?: number;
  err?: string;
  tables?: number | null;
  tested?: number;
}
export interface BackupOverview extends Omit<BackupPlan, "list"> {
  busy: string | null;
  items: (BackupItem & BackupState & { files: BackupFile[] })[];
}

export interface Settings {
  v?: number;
  servers: ServerConfig[];
  current: string;
  look: string;
  mode: ColorMode;
  wall: string;
  glass: boolean;
  rate: number;
  notify: boolean;
  tray: boolean;
  login: boolean;
  asked: boolean;
  toured: boolean;
  assist: boolean;
  dock: DockSettings | null;
  wins: Record<string, Box>;
  widgets: boolean;
  board: Widget[] | null;
  groups: AppGroup[];
  commands: SavedCommand[];
  layouts: SavedLayout[];
  backups: BackupPlan;
  paths: ServerPaths;
  bounds?: { x: number; y: number; width: number; height: number };
}
/** The settings as the window gets them, with what only this computer knows. */
export interface WindowSettings extends Settings {
  home?: string;
  version?: string;
  platform?: string;
  browser?: boolean;
}
