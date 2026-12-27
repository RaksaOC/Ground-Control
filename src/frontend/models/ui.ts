/** The shapes the window's own parts are made of: page elements, menus, dialogs, tables, charts and windows. */
import type { Alert, BridgeEvents, StreamEvent } from "../../models/bridge.js";
import type { Connection, Container, ContainerList, ProcessList, ServerInfo, SystemState, Tick } from "../../models/live.js";
import type { Forecast } from "../../models/record.js";
import type { Box, WindowSettings, Zone, ZoneName } from "../../models/settings.js";

/* ---------- page elements ---------- */
/** Anything that can go inside an element. Nothing, false and "" are left out; text is only ever added as text. */
export type Child = Node | string | number | boolean | null | undefined | readonly Child[];
type EventProps<E extends HTMLElement> = {
  [K in keyof HTMLElementEventMap as `on${K}`]?:
    ((event: HTMLElementEventMap[K] & { readonly currentTarget: E }) => unknown) | null | false;
};
export type Style = string | Record<string, string | number | null | undefined> | null | undefined;
export type Props<E extends HTMLElement = HTMLElement> = EventProps<E> & {
  class?: string | null | false;
  style?: Style;
  [attribute: string]: unknown;
};

/** What is said when there is nothing to show, with one button at most. */
export type Go = [label: string, run: (() => unknown) | undefined];
export interface ViewOptions {
  text?: string;
  go?: Go | null | false;
  small?: boolean;
  art?: "empty" | "offline";
  alert?: boolean;
  title?: string;
}
export type EmptyText = string | [title: string, options?: ViewOptions];

/* ---------- menus and dialogs ---------- */
export interface MenuItem {
  label?: string;
  icon?: string;
  k?: string;
  on?: boolean;
  bad?: boolean;
  disabled?: boolean;
  head?: string;
  run?: () => unknown;
}
/** "-" is a line between two groups. */
export type MenuEntry = MenuItem | "-" | false | null | undefined | "" | 0;
export interface ButtonOptions {
  kind?: string;
  icon?: string;
  name?: string;
  title?: string;
  disabled?: boolean;
}
/** `value` gives what the dialog answers; undefined keeps it open. */
export interface DialogButton {
  label: string;
  kind?: string;
  value?: () => unknown;
  el?: HTMLButtonElement;
}
export interface Field {
  key: string;
  label: string;
  value?: string;
  type?: string;
  hint?: string;
  mono?: boolean;
  optional?: boolean;
  options?: (string | [value: string, label: string])[];
}
export type ToastAction = [label: string, run: () => unknown];

/* ---------- tables and charts ---------- */
export type Cell = string | number | null | undefined;
export interface Column<T> {
  name: string;
  /** What it sorts and searches by; also what is shown, unless `show` says otherwise. */
  val?: (row: T) => Cell;
  show?: (row: T) => Child;
  /** Redraw the cell only when this changes. */
  sig?: (row: T) => unknown;
  find?: (row: T) => string;
  /** To the right, its width, its class. */
  r?: boolean;
  w?: string;
  cls?: string;
}
export interface TableOptions<T> {
  cols: Column<T>[];
  key: (row: T) => string | number;
  open?: (row: T) => unknown;
  select?: (row: T, event: MouseEvent | KeyboardEvent) => unknown;
  menu?: (row: T) => MenuEntry[];
  sort?: [column: number, direction: number];
  empty?: EmptyText | (() => [title: string, options?: ViewOptions]);
  rowClass?: (row: T) => string;
  src?: string;
  w?: Pick<Win, "on">;
}
export interface Table<T> {
  el: HTMLElement;
  set(rows: T[]): void;
  wait(): void;
  fail(error: unknown, again?: (() => unknown) | null): void;
  find(text: string): void;
  readonly rows: T[];
  readonly shown: T[];
  focus(row: T): void;
  draw(): void;
}
export interface Series<T> {
  name: string;
  get: (reading: T) => number;
}
export interface ChartOptions<T> {
  title: string;
  series: Series<T>[];
  max?: number;
  fmt: (value: number) => string;
  height?: number;
}
/** A line over time. Draws the server's readings, unless told of another kind. */
export interface Chart<T extends { at: number } = Tick> {
  el: HTMLElement;
  set(readings: T[]): void;
}

/* ---------- live data ---------- */
/** What the parts of the window tell each other, on top of what the backend sends. */
export interface LiveEvents extends Omit<BridgeEvents, "live"> {
  conn: Connection;
  info: ServerInfo;
  ctr: ContainerList | Container[];
  sys: SystemState;
  tick: Tick;
  nodocker: unknown;
  procs: ProcessList;
  past: number | null | undefined;
  theme: void;
  wins: void;
  map: void;
  leave: void;
  editboard: void;
  welcome: string | void;
  job: StreamEvent;
}
export interface Readings {
  ctr: Container[];
  sys: SystemState | null;
  tick: Tick | null;
  hist: Tick[];
}
export type MapLink = [user: string, used: string, setting: string];
export interface Live extends Readings {
  conn: Connection;
  info: ServerInfo | null;
  alerts: Alert[];
  hooks: Record<string, Set<(message: never) => unknown>>;
  settings: WindowSettings;
  /** Which readings have come in from this server. */
  got: Set<string>;
  /** The moment the desktop shows while looking back, and the real readings meanwhile. */
  past?: number | null;
  now?: Readings;
  map: MapLink[];
  forecast?: Forecast;
  clear(): void;
  on<K extends keyof LiveEvents>(kind: K, run: (message: LiveEvents[K]) => unknown): () => void;
  fire<K extends keyof LiveEvents>(kind: K, message?: LiveEvents[K]): void;
}

/* ---------- windows ---------- */
/** What a window can be opened with. Each app reads its own few. */
export interface WinArgs {
  id?: string;
  name?: string;
  tab?: string;
  path?: string;
  root?: boolean;
  q?: string;
  by?: string;
  who?: string;
  container?: string;
  unit?: string;
  cwd?: string;
  run?: string;
  type?: string;
  send?: boolean;
  [other: string]: unknown;
}
export interface DesktopApp {
  id: string;
  name: string;
  icon: string;
  hue: number;
  w?: number;
  h?: number;
  minw?: number;
  /** What the server must have for it to work. */
  needs?: string;
  /** More than one window at a time, and when an open one will do. */
  multi?: boolean;
  same?: (open: WinArgs, wanted: WinArgs) => boolean;
  keep?: boolean;
  open(window: Win, args: WinArgs): unknown;
}
export interface SnapOptions {
  f?: Zone;
  layout?: ZoneName[];
  quiet?: boolean;
}
export interface Win {
  id: string;
  args: WinArgs;
  app: DesktopApp;
  z: number;
  min: boolean;
  max: boolean;
  busy?: boolean;
  name?: string;
  el: HTMLElement;
  title: HTMLElement;
  tools: HTMLElement;
  body: HTMLElement;
  /** Where it is, where it was before it snapped, and the zone it is in. */
  r: Box;
  old?: Box | null;
  k?: ZoneName | null;
  f?: Zone | null;
  off: (() => unknown)[];
  /** Out of the way while the user looks at the desktop. */ peek?: boolean;
  gl?: ReturnType<typeof setTimeout>;
  place(box: Box): void;
  setTitle(text: string): void;
  on<K extends keyof LiveEvents>(kind: K, run: (message: LiveEvents[K]) => unknown): unknown;
  onClose(run: () => unknown): void;
  front(): void;
  show(quick?: boolean): void;
  hide(quick?: boolean): Promise<void>;
  close(): Promise<void>;
  snap(zone: ZoneName, place?: Zone): void;
  free(): void;
  unsnap(): void;
  zoom(): void;
  /** Filled in by the app inside: what to do when it's resized, reused, about to close, or gets a shortcut. */
  onsize?: () => void;
  reuse?: (args: WinArgs) => unknown;
  guard?: (() => unknown) | null;
  keys?: Record<string, (event?: KeyboardEvent) => unknown>;
  raf?: number;
}
