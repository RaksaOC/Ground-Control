/** The calls the desktop app answers for the window (`window.gc`), and what it tells the window by itself. */
import type { LiveMessage, ProcessList, WatchOptions } from "./live.js";
import type { ActivityEntry, Forecast, Frame, PastEvent, Range } from "./record.js";
import type { DownloadKind, Downloads, FollowName, Follows, JobName, Jobs, OpArgs, OpName, OpResult } from "./ops.js";
import type { ServerAbilities, ServerAddress, TestResult } from "./server.js";
import type { BackupOverview, WindowSettings } from "./settings.js";

/** Opens an app of the desktop: its id, then what to show in it. */
export type GoTo = [app: string, args?: Record<string, unknown>];
export interface Alert {
  level: "bad" | "ok" | "warn";
  title: string;
  body: string;
  go?: GoTo;
  at?: number;
  seen?: boolean;
}
/** Output of something that runs for a while. The last one has `end`. */
export interface StreamEvent {
  id: string;
  d?: string;
  end?: boolean;
  code?: number | null;
  err?: string;
}
/** A file on its way: a share done (`p`, going up) or bytes so far. */
export interface MoveEvent {
  name: string;
  up?: boolean;
  p?: number;
  bytes?: number;
  end?: boolean;
}
export interface GuardEvent {
  name: string;
  until?: number;
  bad?: boolean;
  ok?: boolean;
}

/** A step the helper suggests, as a button. */
export interface Suggestion {
  act?: string;
  open?: string;
  name?: string;
}
export interface Answer {
  text: string;
  do: Suggestion[];
  read?: string[];
}
export interface Turn {
  q: string;
  a: string;
}

/** kind: [what is sent with it] */
export interface BridgeEvents {
  live: LiveMessage;
  settings: Partial<WindowSettings>;
  activity: ActivityEntry;
  alert: Alert;
  go: GoTo;
  menu: string;
  full: boolean;
  job: StreamEvent;
  follow: StreamEvent;
  term: StreamEvent;
  move: MoveEvent;
  guard: GuardEvent;
  ask: { id: string; step?: string };
  record: object;
  backups: object;
  procs: ProcessList;
  shown: unknown;
}
export type Listener = <K extends keyof BridgeEvents>(kind: K, message: BridgeEvents[K]) => void;

export interface SetupBridge {
  test(server: ServerAddress): Promise<TestResult>;
  trust(server: ServerAddress, print: string): Promise<unknown>;
  look(server: ServerAddress): Promise<ServerAbilities>;
  again(): Promise<ServerAbilities | null | undefined>;
  letIn(server: ServerAddress, cols?: number, rows?: number): Promise<string>;
  key(): Promise<string | null>;
}

export interface Bridge {
  op<K extends OpName>(name: K, args?: OpArgs<K>): Promise<OpResult<K>>;
  job<K extends JobName>(name: K, args: Jobs[K], title?: string): Promise<string>;
  follow<K extends FollowName>(name: K, args: Follows[K]): Promise<string>;
  unfollow(id: string): Promise<unknown>;
  term(options: { container?: string; cwd?: string; cols?: number; rows?: number }): Promise<string>;
  termWrite(id: string, data: string): void;
  termSize(id: string, cols: number, rows: number): void;
  termKill(id: string): void;
  upload(dir: string, root?: boolean, files?: string[] | null): Promise<number>;
  download<K extends DownloadKind>(kind: K, args: Downloads[K], name: string): Promise<{ path: string; bytes: number } | null>;
  settings(): Promise<WindowSettings>;
  save(settings: Partial<WindowSettings>): Promise<unknown>;
  connect(id: string): Promise<unknown>;
  retry(): Promise<unknown>;
  watch(options: WatchOptions): void;
  replay(): Promise<LiveMessage[]>;
  activity(): Promise<ActivityEntry[]>;
  open(url: string): Promise<unknown>;
  hosts(): Promise<string[]>;
  chrome(color: string): Promise<unknown>;
  full(): Promise<unknown>;
  quit(): Promise<unknown>;
  setup: SetupBridge;
  range(from: number, to: number): Promise<Range>;
  frame(at: number): Promise<Frame | null>;
  events(from: number, to: number): Promise<PastEvent[]>;
  forecast(): Promise<Forecast>;
  sync(): Promise<unknown>;
  ask(id: string, question: string, past: Turn[], snapshot: string): Promise<Answer>;
  askStop(id: string): Promise<unknown>;
  have(): Promise<{ claude: boolean; gh: boolean }>;
  go(where?: GoTo): Promise<unknown>;
  backups(): Promise<BackupOverview>;
  backupNow(key: string): Promise<unknown>;
  backupTest(key: string, file: string): Promise<number>;
  backupRestore(key: string, file: string, to?: string): Promise<unknown>;
  backupFolder(pick?: boolean): Promise<string | null | undefined>;
  shot(area: { x: number; y: number; width: number; height: number }): Promise<Uint8Array | null>;
  pathOf(file: File): string;
  on(listener: Listener): unknown;
}
/** The made-up server answers only a part of it. */
export type DemoBridge = Partial<Omit<Bridge, "setup" | "connect">> & {
  setup: Partial<SetupBridge>;
  connect: null;
  stop(): void;
  procs?: boolean;
};
