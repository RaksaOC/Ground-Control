/** What the app remembers of the last 31 days. */

/** r running, s starting, u unhealthy, R keeps restarting, p paused, x stopped, g gone. */
export type StateCode = "r" | "s" | "u" | "R" | "p" | "x" | "g";
/** A container at one moment: its state, processor % and memory in MB. */
export type RecordedContainer = [state: StateCode, cpu: number, memory: number];
/** One minute as it is written down. The order of `v` is explained in services/record.ts. */
export interface RecordLine {
  a: number;
  v: number[];
  c: RecordedContainer[];
  n: string[];
}

export interface PastEvent {
  t: number;
  kind: "bad" | "ok" | "deploy" | "info" | "you";
  who?: string;
  title?: string;
  why?: string;
  state?: StateCode;
  about?: boolean;
  /** Only for things done from this app (kind "you"). */
  op?: string;
  what?: string;
  ok?: boolean;
}
export interface Moment {
  at: number;
  v: number[];
  c: Record<string, RecordedContainer>;
}
export interface Frame extends Moment {
  hist: Moment[];
}
export interface Range {
  step: number;
  first: number;
  pts: number[][];
}
/** `need`: hours of readings still missing before it can tell. `left`: days until the disk is full. */
export interface Forecast {
  need?: number;
  day?: number;
  left?: number | null;
  by?: string;
}
/** How much of the disk each part of Docker took at a moment. */
export interface DiskKinds {
  t: number;
  v: Record<string, number>;
}

/** One line of the log of what was done from here. */
export interface ActivityEntry {
  t: number;
  server?: string;
  op: string;
  what: string;
  ok: boolean;
  err?: string;
}
