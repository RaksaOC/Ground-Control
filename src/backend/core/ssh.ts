/* Everything reaches the server through the ssh program already on this computer: same keys, same ~/.ssh/config, same known hosts.
   One connection is opened and shared, so each action doesn't have to sign in again. macOS and Linux do that with ssh's own
   ControlMaster. The ssh in Windows can't, so there mux.js does it. */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import type { Readable, Writable } from "node:stream";
import type { ServerAddress } from "../../models/server.js";
import { Mux } from "./mux.js";
import path from "node:path";
import os from "node:os";

const WIN = process.platform === "win32",
  MUX = WIN || !!process.env.GC_MUX;
const SOCKS = path.join(os.homedir(), ".ground-control"); // short on purpose: a socket's path may be 104 letters at most
/** A program running on the server, over a line of its own or a shared one. */
export interface RemoteProcess {
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  kill(): unknown;
  on(event: "error", run: (error: Error) => void): unknown;
  on(event: "close", run: (code: number | null) => void): unknown;
}
export interface RunOptions {
  input?: string | Buffer | Readable;
  timeout?: number;
  max?: number;
  binary?: boolean;
}
export interface RunResult<T = string> {
  code: number | null;
  out: T;
  err: string;
}
type OnData = (text: string) => void;
type OnEnd = (code: number | null, error: string) => void;

const q = (s: string) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const HOST = /^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,250}$/; // never starts with "-", or ssh would read it as an option
const bin = (n: string) => {
  const f = WIN && path.join(process.env.SystemRoot || "C:\\Windows", "System32", "OpenSSH", n + ".exe");
  return f && existsSync(f) ? f : n;
};
const SSH = bin("ssh");

/* A server as it is saved: { host, port, key }. The last two are only there when ~/.ssh/config doesn't say it already. */
function target(s: ServerAddress | string) {
  const o: Partial<ServerAddress> = typeof s === "string" ? { host: s } : s || {};
  if (typeof o.host !== "string" || !HOST.test(o.host)) throw new Error("That server address doesn't look right.");
  if (o.port && !(Number.isInteger(+o.port) && +o.port > 0 && +o.port < 65536)) throw new Error("That port doesn't look right.");
  if (o.key && !(typeof o.key === "string" && path.isAbsolute(o.key) && !/[\0\n]/.test(o.key)))
    throw new Error("That key file doesn't look right.");
  return { host: o.host, args: [...(o.port ? ["-p", String(+o.port)] : []), ...(o.key ? ["-i", o.key, "-o", "IdentitiesOnly=yes"] : [])] };
}

class Server {
  host: string;
  way: string[];
  mux?: Mux;
  private busy: number;
  private queue: (() => void)[];
  constructor(s: ServerAddress | string) {
    const t = target(s);
    this.host = t.host;
    this.way = t.args;
    mkdirSync(SOCKS, { recursive: true, mode: 0o700 });
    this.busy = 0;
    this.queue = [];
  }
  opts(shared = true) {
    const a = [
      ...this.way,
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=15",
      "-o",
      "ServerAliveInterval=15",
      "-o",
      "ServerAliveCountMax=3",
    ];
    return shared && !MUX
      ? [...a, "-o", "ControlMaster=auto", "-o", "ControlPath=" + path.join(SOCKS, "%C"), "-o", "ControlPersist=60"]
      : a;
  }
  /* A program of its own over ssh: the live numbers, and every action where ssh can share. */
  direct(cmd: string, shared = true) {
    return spawn(SSH, [...this.opts(shared), "-T", this.host, cmd], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  }
  spawn(script: string): RemoteProcess {
    if (!MUX) return this.direct("bash -c " + q(script));
    if (!this.mux || this.mux.dead) this.mux = new Mux((cmd) => this.direct(cmd, false));
    return this.mux.spawn(script);
  }
  close() {
    this.mux?.close();
    if (!MUX) spawnSync(SSH, [...this.opts(), "-O", "exit", this.host], { stdio: "ignore", timeout: 2000 });
  }

  /* The server allows 10 things at once on one connection. Live logs and monitoring use some, so actions take turns, 4 at a time. */
  run(script: string, options: RunOptions & { binary: true }): Promise<RunResult<Buffer>>;
  run(script: string, options?: RunOptions): Promise<RunResult>;
  async run(script: string, { input, timeout = 45000, max = 24e6, binary = false }: RunOptions = {}): Promise<RunResult<string | Buffer>> {
    if (this.busy >= 4) await new Promise<void>((ok) => this.queue.push(ok));
    else this.busy++;
    try {
      return await new Promise<RunResult<string | Buffer>>((ok, no) => {
        const p = this.spawn(script),
          out: Buffer[] = [];
        let err = "",
          size = 0,
          over = false;
        const t = setTimeout(() => {
          p.kill();
          no(new Error("The server took too long to answer."));
        }, timeout);
        p.stdout.on("data", (d) => {
          size += d.length;
          if (size > max) {
            over = true;
            p.kill();
          } else out.push(d);
        });
        p.stderr.on("data", (d) => {
          if (err.length < 20000) err += d;
        });
        p.on("error", (e) => {
          clearTimeout(t);
          no(e);
        });
        p.on("close", (code) => {
          clearTimeout(t);
          if (over) return no(new Error("That's too much to load at once."));
          const b = Buffer.concat(out);
          ok({ code, out: binary ? b : b.toString("utf8"), err: clean(err) });
        });
        p.stdin.on("error", () => {});
        if (input && typeof (input as Readable).pipe === "function") (input as Readable).pipe(p.stdin);
        else p.stdin.end(input ?? "");
      });
    } finally {
      const n = this.queue.shift();
      if (n) n();
      else this.busy--;
    }
  }
  need(script: string, options: RunOptions & { binary: true }): Promise<Buffer>;
  need(script: string, options?: RunOptions): Promise<string>;
  async need(script: string, o?: RunOptions): Promise<string | Buffer> {
    const r = await this.run(script, o);
    if (r.code !== 0) throw new Error((r.err || (o?.binary ? "" : r.out) || "It failed (code " + r.code + ").").trim().slice(-900));
    return r.out;
  }
  /* Output as it comes (logs). When this side lets go, the program on the server is stopped too, not left behind. */
  follow(cmd: string, onData: OnData, onEnd: OnEnd) {
    const p = this.spawn(
      `exec 3<&0; ${cmd} 2>&1 </dev/null & p=$!; (cat <&3 >/dev/null 2>&1; kill $p 2>/dev/null) >/dev/null 2>&1 & w=$!; wait $p; r=$?; kill $w 2>/dev/null; exit $r`,
    );
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", onData);
    let err = "";
    p.stderr.on("data", (d) => {
      if (err.length < 5000) err += d;
    });
    p.stdin.on("error", () => {});
    p.on("error", (e) => onEnd(1, String(e)));
    p.on("close", (c) => onEnd(c, clean(err)));
    return () => {
      p.stdin.end();
      setTimeout(() => p.kill(), 1500).unref?.();
    };
  }
  /* Longer work (deploys, clean-ups). It runs by itself on the server, so closing this app halfway doesn't break it. */
  job(script: string, onData: OnData, onEnd: OnEnd) {
    const p = this.spawn(
      `f=$(mktemp /tmp/gc-job.XXXXXX); setsid nohup bash -c ${q(`( ${script}\n) ; echo $? > "$0.rc"`)} "$f" >"$f" 2>&1 </dev/null & j=$!; tail -n +1 --pid=$j -f "$f"; r=$(cat "$f.rc" 2>/dev/null || echo 1); rm -f "$f" "$f.rc"; exit $r`,
    );
    p.stdin.end();
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", onData);
    let err = "";
    p.stderr.on("data", (d) => {
      if (err.length < 5000) err += d;
    });
    p.on("error", (e) => onEnd(1, String(e)));
    p.on("close", (c) => onEnd(c, c === 255 ? "The connection dropped. The job keeps running on the server." : clean(err)));
  }
}
const clean = (e: string) =>
  e
    .split("\n")
    .filter((l) => !/^(\*\* |Shared connection|mux_client|Warning: Permanently|Pseudo-terminal)/.test(l))
    .join("\n")
    .trim();
export { Server, target, q, HOST, SOCKS, SSH, bin, WIN };
