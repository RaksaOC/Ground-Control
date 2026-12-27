/* Many commands over one ssh connection, for Windows, whose ssh can't share one by itself. mux.py runs on the other end.
   Each message is: number (4 bytes), kind (1 letter), length (4 bytes), data. A side sends at most 32 pieces ahead and then
   waits for "A" (got it), so a big download never fills the memory and never holds up the others. */
import { EventEmitter } from "node:events";
import { Readable, Writable } from "node:stream";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
/** What a message is about. To the server: R run, I input, E end of input, K kill, A got it. Back: O output, X errors, A got it, Q quit. */
type Kind = "R" | "I" | "E" | "K" | "A" | "O" | "X" | "Q";
/** Output that remembers how many pieces it still has to say "got it" for. */
interface Pipe extends Readable {
  owed: number;
}
/** One command on the shared line; it looks like a child process. */
interface MuxJob extends EventEmitter {
  id: number;
  room: number;
  wait: (() => void) | null;
  stdin: Writable;
  stdout: Pipe;
  stderr: Pipe;
  kill(): void;
}
const PY = readFileSync(path.join(__dirname, "mux.py"), "utf8"),
  PIECE = 65536,
  AHEAD = 32;
const frame = (id: number, kind: Kind, data?: Buffer | string) => {
  const b = Buffer.isBuffer(data) ? data : Buffer.from(data || ""),
    h = Buffer.alloc(9);
  h.writeUInt32BE(id, 0);
  h.write(kind, 4, "latin1");
  h.writeUInt32BE(b.length, 5);
  return Buffer.concat([h, b]);
};

class Mux {
  dead: boolean;
  private jobs: Map<number, MuxJob>;
  private n: number;
  private p: ChildProcessWithoutNullStreams;
  constructor(connect: (command: string) => ChildProcessWithoutNullStreams) {
    this.jobs = new Map();
    this.n = 0;
    this.dead = false;
    let buf: Buffer = Buffer.alloc(0),
      err = "";
    const p = (this.p = connect("exec python3 -u -c '" + PY.replace(/'/g, "'\\''") + "'"));
    p.stdin.on("error", () => {});
    p.stdout.on("data", (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      let at = 0;
      while (buf.length - at >= 9) {
        const len = buf.readUInt32BE(at + 5);
        if (buf.length - at < 9 + len) break;
        this.got(buf.readUInt32BE(at), String.fromCharCode(buf[at + 4]) as Kind, buf.subarray(at + 9, at + 9 + len));
        at += 9 + len;
      }
      buf = buf.subarray(at);
    });
    p.stderr.on("data", (d) => {
      if (err.length < 5000) err += d;
    });
    const end = (e: Error | number | null) => {
      if (this.dead) return;
      this.dead = true;
      for (const j of [...this.jobs.values()]) {
        j.stderr.push(err || String(e || ""));
        this.done(j, 255);
      }
    };
    p.on("error", end);
    p.on("close", end);
  }
  send(id: number, kind: Kind, data?: Buffer | string) {
    if (!this.dead) this.p.stdin.write(frame(id, kind, data));
  }
  spawn(script: string) {
    const id = ++this.n,
      j = new EventEmitter() as MuxJob,
      out = (kind: Kind) => {
        const r: Pipe = new Readable({
          highWaterMark: PIECE * 4,
          read: () => {
            const n = r.owed;
            r.owed = 0;
            for (let i = 0; i < n; i++) this.send(id, "A", kind);
          },
        }) as Pipe;
        r.owed = 0;
        return r;
      };
    Object.assign(j, { id, room: AHEAD, wait: null, stdout: out("O"), stderr: out("X"), kill: () => this.send(id, "K") });
    const push = (d: Buffer, cb: () => void) => {
      if (!this.jobs.has(id)) return cb();
      if (j.room > 0) {
        j.room--;
        this.send(id, "I", d);
        cb();
      } else j.wait = () => push(d, cb);
    };
    j.stdin = new Writable({
      highWaterMark: PIECE * 4,
      write(d: Buffer, _, cb) {
        let at = 0;
        const next = (): void => (at >= d.length ? cb() : push(d.subarray(at, (at += PIECE)), next));
        next();
      },
      final: (cb) => {
        this.send(id, "E");
        cb();
      },
    });
    this.jobs.set(id, j);
    this.send(id, "R", script);
    return j;
  }
  got(id: number, kind: Kind, data: Buffer) {
    const j = this.jobs.get(id);
    if (!j) return;
    if (kind === "O" || kind === "X") {
      const s = kind === "O" ? j.stdout : j.stderr;
      if (s.push(Buffer.from(data))) this.send(id, "A", kind);
      else s.owed++;
    } else if (kind === "A") {
      j.room++;
      const w = j.wait;
      j.wait = null;
      w?.();
    } else if (kind === "Q") this.done(j, +data.toString());
  }
  done(j: MuxJob, code: number) {
    this.jobs.delete(j.id);
    const w = j.wait;
    j.wait = null;
    w?.();
    j.stdout.push(null);
    j.stderr.push(null);
    let left = 2;
    const one = () => {
      if (!--left) j.emit("close", code);
    };
    for (const s of [j.stdout, j.stderr]) {
      s.once("end", one);
      if (!s.readableFlowing && !s.listenerCount("data") && !s.listenerCount("readable")) s.resume();
    }
  }
  close() {
    this.p.stdin.end();
    setTimeout(() => this.p.kill(), 1000).unref();
  }
}
export { Mux };
