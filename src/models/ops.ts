/** Everything the window may ask of the backend, with what goes in and what comes out. Both sides are checked against this list. */
import type { ProxyInfo } from "./server.js";
import type { PastEvent } from "./record.js";
import type { DatabaseKind } from "./settings.js";

/** PostgreSQL answers in text; the made-up server now and then in numbers. */
type Count = string | number;

/** `docker inspect`, the parts this app reads. */
export interface ContainerDetails {
  Config: { Image: string; Env: string[] | null; Healthcheck?: { Test?: string[] } };
  State: {
    StartedAt: string;
    FinishedAt: string;
    ExitCode: number;
    OOMKilled: boolean;
    Error: string;
    Health?: { Status?: string; FailingStreak: number; Log: { ExitCode: number; Output: string }[] | null } | null;
  };
  RestartCount: number;
  HostConfig: { RestartPolicy: { Name: string }; Memory: number };
  Path: string;
  Args: string[];
  NetworkSettings: { Networks: Record<string, { IPAddress: string }> };
  Mounts: { Destination: string; Name?: string; Source?: string; RW: boolean }[];
}
export interface AppFolder {
  name: string;
  dir: string;
  image: string;
  prev?: string;
  paused?: boolean;
  last?: [when: string, what: string] | null;
  /** Found by its containers, not among the apps this app deploys. */
  other?: boolean;
}
export interface NewApp {
  name: string;
  image: string;
  host?: string;
  port?: number | string;
  out?: number | string;
  mem?: number | string;
  env?: string;
  proxy?: ProxyInfo | null;
}
export interface FileEntry {
  n: string;
  k: "link" | "dir" | "file" | "other";
  s: number;
  m: number;
  p: string;
  o: string;
  u: string;
  g: string;
  to?: string;
  d?: boolean;
}
export interface FileText {
  text?: string;
  image?: string;
  big?: boolean;
  binary?: boolean;
}
export interface QueryResult {
  rows: string[][];
  more: boolean;
  ms: number;
}
export interface Unit {
  unit: string;
  load: string;
  active: string;
  sub: string;
  description: string;
  boot: string;
  locked: boolean;
  next?: number;
  last?: number;
}
export interface DockerImage {
  id: string;
  name: string;
  size: string;
  age: string;
  used: { name: string; running: boolean }[];
}
export interface DockerStorage {
  images: DockerImage[];
  volumes: { name: string; used: string[] }[];
  cache: string;
}
export interface SecurityState {
  on: boolean;
  rules: { n: number; to: string; act: string; from: string }[];
  jails: { name: string; now: number; total: number; ips: string[] }[];
  ports: { proto: string; at: string; by: string }[];
  logins: string[];
  failed: number;
  sshd: Record<string, string>;
  /** Read later than the rest, since it takes a while. */
  updates?: Update[];
}
export interface Update {
  name: string;
  from: string;
  to: string;
  safe?: boolean;
}
export interface SiteCheck {
  host: string;
  ms: number;
  code?: number;
  to?: string;
  error?: string;
  trusted?: boolean;
  until?: number;
  issuer?: string;
}
export type BuildState = "" | "run" | "ok" | "bad";
export interface Commit {
  sha: string;
  msg: string;
  by: string;
  at: number;
  build: BuildState;
  url: string;
}
export interface Comparison {
  ahead: number;
  behind: number;
  url: string;
  commits: [sha: string, message: string][];
  files: { n: string; a: number; d: number; s: string; p: string }[];
}
export interface Repo {
  nameWithOwner: string;
  description: string;
  pushedAt: string;
}
export interface RepoLook {
  branch: string;
  dockerfile: string;
  port: number;
  builds: boolean;
  private: boolean;
}

interface OnFile {
  path: string;
  root?: boolean;
}
interface InDatabase {
  c: string;
  db: string;
}
type Nothing = Record<string, never>;

/** name: [what goes in, what comes out] */
export interface Operations {
  "container.act": [{ id: string; act: string }, string];
  "container.inspect": [{ id: string }, ContainerDetails];
  "app.list": [Nothing, { apps: AppFolder[]; deploy: string }];
  "app.pause": [{ name?: string; dir: string; on: boolean }, string];
  "app.history": [{ name: string }, string[]];
  "app.versions": [{ image: string }, string[][]];
  "app.save": [{ dir: string; file: string; text: string }, string];
  "app.preview": [NewApp, string];
  "app.create": [NewApp, string];
  "app.errors": [{ dir: string; since: number }, number];
  "map.read": [Nothing, [user: string, used: string, setting: string][]];
  "past.read": [{ log?: string }, PastEvent[]];
  "ctr.tail": [{ id: string; n?: number }, string];
  "store.kinds": [Nothing, Record<string, number>];
  "rec.status": [Nothing, string[]];
  "rec.on": [Nothing, string];
  "rec.off": [Nothing, string];
  "rec.since": [{ since: number }, string];
  "files.list": [OnFile, { path: string; total: number; list: FileEntry[] }];
  "files.read": [OnFile, FileText];
  "files.write": [OnFile & { text: string }, string];
  "files.mkdir": [OnFile, string];
  "files.create": [OnFile, string];
  "files.move": [{ from: string; to: string; root?: boolean }, string];
  "files.copy": [{ from: string; to: string; root?: boolean }, string];
  "files.chmod": [OnFile & { mode: string }, string];
  "files.trash": [{ paths: string[]; root?: boolean }, string];
  "files.trashInfo": [Nothing, number];
  "files.emptyTrash": [Nothing, string];
  "files.size": [OnFile, number];
  "pg.dbs": [{ c: string }, [name: string, size: Count][]];
  "pg.tables": [InDatabase, [schema: string, name: string, size: Count, rows: Count, kind: string][]];
  "pg.columns": [InDatabase & { schema: string; table: string }, string[][]];
  "pg.rows": [InDatabase & { schema: string; table: string; offset?: number }, string[][]];
  "pg.query": [InDatabase & { sql: string }, QueryResult];
  "pg.write": [InDatabase & { sql: string }, QueryResult];
  "mongo.dbs": [{ c: string }, [name: string, size: number][]];
  "mongo.tables": [InDatabase, [name: string, count: number][]];
  "mongo.rows": [InDatabase & { table: string; offset?: number; filter?: string }, Record<string, unknown>[]];
  "redis.info": [{ c: string }, string];
  "redis.keys": [{ c: string; match?: string }, string[]];
  "redis.get": [{ c: string; key: string }, { type: string; ttl: string | number; value: string }];
  "units.list": [{ type?: string }, Unit[]];
  "units.act": [{ unit: string; act: string }, string];
  "units.status": [{ unit: string }, string];
  "cron.read": [Nothing, { mine: string; system: string }];
  "cron.write": [{ text: string }, string];
  "store.docker": [Nothing, DockerStorage];
  "store.sizes": [Nothing, string[][]];
  "store.df": [Nothing, [disk: string, type: string, size: Count, used: Count, avail: Count, folder: string][]];
  "store.du": [{ path: string }, [size: number, path: string][]];
  "store.junk": [Nothing, number[]];
  "image.rm": [{ image: string }, string];
  "volume.rm": [{ name: string }, string];
  "sec.read": [Nothing, SecurityState];
  "sec.updates": [Nothing, Update[]];
  "fw.unban": [{ jail: string; ip: string }, string];
  "fw.ban": [{ jail: string; ip: string }, string];
  "fw.add": [{ act: string; port: number; proto: string; from?: string }, string];
  "fw.del": [{ n: number; to: string }, string];
  "proc.kill": [{ pid: number; name: string; force?: boolean }, string];
  "power.reboot": [Nothing, string];
  "sites.check": [{ host: string }, SiteCheck];
  "gh.repos": [Nothing, Repo[]];
  "gh.commits": [{ repo: string }, Commit[]];
  "gh.compare": [{ repo: string; base: string; head: string }, Comparison];
  "gh.look": [{ repo: string }, RepoLook];
  "gh.addBuild": [{ repo: string; name: string; dockerfile: string }, { had?: boolean; sha?: string }];
  "gh.head": [{ repo: string }, string];
}
export type OpName = keyof Operations;
export type OpArgs<K extends OpName> = Operations[K][0];
export type OpResult<K extends OpName> = Operations[K][1];

/** Longer work, shown as it runs. */
export interface Jobs {
  "app.compose": { dir: string; act: string };
  "app.deploy": { name: string; sha: string; dir: string };
  clean: { what: string[] };
}
export type JobName = keyof Jobs;

/** Output that keeps coming until the window closes. */
export interface Follows {
  container: { id: string; tail?: number };
  unit: { unit: string; tail?: number };
  system: { tail?: number };
  file: { path: string; tail?: number; root?: boolean };
}
export type FollowName = keyof Follows;

/** What can be saved to this computer. */
export interface Downloads {
  file: OnFile;
  folder: OnFile;
  pg: InDatabase;
  mongo: InDatabase;
}
export type DownloadKind = keyof Downloads;
export type DatabaseDownload = Extract<DownloadKind, DatabaseKind>;
