/** The live readings, as agent.py on the server sends them: one JSON object a line, told apart by `t`. */

/** "gone" is this app's own word: Docker lists the container as up, but nothing of it runs. */
export type ContainerState = "running" | "exited" | "restarting" | "paused" | "created" | "dead" | "removing" | "gone";

export interface Container {
  id: string;
  name: string;
  image: string;
  state: ContainerState;
  status: string;
  project: string;
  service: string;
  dir: string;
  rules: string[];
  ports: string[];
  /** The whole id, when it was made, and how many volumes it has. Missing while looking back in time. */
  full?: string;
  created?: number;
  vols?: number;
}

export interface ServerInfo {
  t: "info";
  host: string;
  os: string;
  kernel: string;
  arch: string;
  cpu: string;
  cores: number;
  user: string;
  home: string;
}
export interface ContainerList {
  t: "ctr";
  list: Container[];
}
/** zombies: finished processes nobody cleaned up, as [container id, how many]. */
export interface SystemState {
  t?: "sys";
  failed: string[];
  reboot: boolean;
  zombies?: [string, number][];
  tz?: string;
  now?: number;
}
export interface Memory {
  total: number;
  avail: number;
  cache?: number;
  swapTotal: number;
  swapFree: number;
}
export interface Disk {
  total: number;
  used: number;
  avail: number;
}
/** Processor % and memory in bytes. */
export type Usage = [cpu: number, memory: number];

export interface Tick {
  t?: "tick";
  at: number;
  cpu: number;
  cores?: number[];
  io: number;
  steal: number;
  load: number[];
  mem: Memory;
  disk: Disk;
  net: [number, number];
  rw: [number, number];
  up: number | null;
  ctr: Record<string, Usage>;
}
export interface Process {
  pid: number;
  name: string;
  cmd: string;
  cpu: number;
  mem: number;
  user: string;
  state: string;
  ctr: string;
}
export interface ProcessList {
  t?: "procs";
  n: number;
  zombies: number;
  zby: [string, number][];
  list: Process[];
}
export interface NoDocker {
  t: "nodocker";
}
export interface Connection {
  t?: "conn";
  state: "connecting" | "on" | "off" | "none";
  error?: string;
}

export type AgentMessage =
  ServerInfo | ContainerList | (SystemState & { t: "sys" }) | (Tick & { t: "tick" }) | (ProcessList & { t: "procs" }) | NoDocker;
export type LiveMessage = AgentMessage | (Connection & { t: "conn" });

/** What the window may ask the monitoring script for. */
export interface WatchOptions {
  rate?: number;
  procs?: boolean;
  now?: boolean;
}
