/* Keeps the monitoring script (agent.py) running over ssh, reconnects when the line drops, and notices trouble. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { q } from "../core/ssh.js";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { Server } from "../core/ssh.js";
import type { AgentMessage, Connection, Container, LiveMessage, Tick, WatchOptions } from "../../models/live.js";
import type { Alert, GoTo } from "../../models/bridge.js";
/** The last message of each kind. */
type Latest = { [K in AgentMessage["t"]]?: Extract<AgentMessage, { t: K }> };
const AGENT = readFileSync(path.join(__dirname, "agent.py"), "utf8");

/* ssh's last words, in plain ones where they're known. */
const plain = (err: string) => {
  const l = err.trim().split("\n").pop() || "The connection dropped.";
  return /python3: (command )?not found|python3: No such/.test(err)
    ? "This server has no Python 3, and the live numbers need it. Install it with your package manager, for example: sudo apt install python3"
    : /Permission denied/.test(l)
      ? "The server doesn't accept this computer's SSH key."
      : /Host key verification failed/.test(err)
        ? "The server isn't trusted yet, or its fingerprint changed. Check it in Settings, Servers."
        : l.slice(0, 300);
};

class Watch {
  private server!: Server;
  private emit!: (kind: "live", message: LiveMessage) => void;
  private alert!: (alert: Alert) => void;
  last!: Latest;
  conn!: Connection & { t: "conn" };
  private p!: ChildProcessWithoutNullStreams | null;
  private rate!: number;
  private procs!: boolean;
  private dead!: boolean;
  private tries!: number;
  private hot!: number;
  /** The containers of the reading before, by name. */
  private prev!: Record<string, Container> | null;
  /** The troubles already told, and how often a container had no processes. */
  private told!: Record<string, boolean>;
  private miss!: Record<string, number>;
  private timer?: NodeJS.Timeout;
  constructor(server: Server, emit: (kind: "live", message: LiveMessage) => void, alert: (alert: Alert) => void) {
    Object.assign(this, {
      server,
      emit,
      alert,
      rate: 3,
      procs: false,
      dead: false,
      tries: 0,
      last: {},
      prev: null,
      told: {},
      miss: {},
      hot: 0,
    });
    this.open();
  }
  open() {
    if (this.dead) return;
    this.state("connecting");
    const p = (this.p = this.server.direct("exec python3 -u -c " + q(AGENT)));
    let buf = "",
      err = "";
    p.stdin.on("error", () => {});
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m: AgentMessage;
        try {
          m = JSON.parse(l);
        } catch {
          continue;
        }
        if (m.t === "info") {
          this.tries = 0;
          this.state("on");
          this.send({ rate: this.rate, procs: this.procs });
        }
        if (m.t === "ctr") this.ghosts(m.list);
        (this.last as Record<string, AgentMessage>)[m.t] = m;
        this.emit("live", m);
        this.check(m);
        if (m.t === "tick") this.missing(m);
      }
    });
    p.stderr.on("data", (d) => {
      if (err.length < 4000) err += d;
    });
    p.on("error", (e) => {
      err = String(e);
    });
    p.on("close", () => {
      if (this.dead || p !== this.p) return;
      this.tries++;
      this.prev = null;
      this.state("off", plain(err));
      this.timer = setTimeout(() => this.open(), Math.min(30000, 1500 * 2 ** Math.min(this.tries, 5)));
    });
  }
  state(s: Connection["state"], error = "") {
    this.conn = { t: "conn", state: s, error };
    this.emit("live", this.conn);
  }
  send(o: WatchOptions) {
    if ("rate" in o) this.rate = o.rate!;
    if ("procs" in o) this.procs = o.procs!;
    if (this.p?.stdin.writable) this.p.stdin.write(JSON.stringify(o) + "\n");
  }
  retry() {
    clearTimeout(this.timer);
    this.tries = 0;
    const p = this.p;
    this.p = null;
    p?.kill();
    this.open();
  }
  close() {
    this.dead = true;
    clearTimeout(this.timer);
    this.p?.stdin.end();
    this.p?.kill();
  }
  replay(): LiveMessage[] {
    return [this.conn, ...((["info", "ctr", "sys", "tick"] as const).map((k) => this.last[k]).filter(Boolean) as LiveMessage[])];
  }

  /* Docker can go on listing a container as "Up (healthy)" after it died, for example when the disk filled up.
     Its processes are the truth: a container with none for 3 readings in a row isn't running. */
  ghosts(list: Container[]) {
    for (const c of list)
      if (c.state === "running" && this.miss[c.id] >= 3) {
        c.state = "gone";
        c.status = "Not running, though Docker lists it as up";
      }
  }
  missing(t: Tick) {
    const l = this.last.ctr?.list;
    if (!l || !Object.keys(t.ctr).length) return;
    let changed = false;
    for (const c of l) {
      if (t.ctr[c.id]) {
        if (c.state === "gone") {
          c.state = "running";
          c.status = "Up";
          changed = true;
        }
        delete this.miss[c.id];
      } else if (c.state === "running") {
        this.miss[c.id] = (this.miss[c.id] || 0) + 1;
        if (this.miss[c.id] >= 3) {
          this.ghosts([c]);
          changed = true;
          this.alert({
            level: "bad",
            title: c.name + " isn't running",
            body: "Docker still lists it as up.",
            go: ["containers", { name: c.name }],
          });
        }
      }
    }
    if (changed) {
      this.emit("live", this.last.ctr!);
    }
  }

  /* Trouble worth a notification. Each is told once, and again only after it went away. */
  check(m: AgentMessage) {
    const once = (key: string, bad: boolean, title: string, body: string, go: GoTo) => {
      if (bad && !this.told[key]) {
        this.told[key] = true;
        this.alert({ level: "bad", title, body, go });
      } else if (!bad) delete this.told[key];
    };
    if (m.t === "ctr") {
      const now = Object.fromEntries(m.list.map((c) => [c.name, c]));
      if (this.prev)
        for (const [n, c] of Object.entries(now)) {
          const o = this.prev[n];
          if (!o) continue;
          const sick = (x: Container) => /\(unhealthy\)/.test(x.status);
          if (sick(c) && !sick(o))
            this.alert({ level: "bad", title: n + " is unhealthy", body: "Its health check is failing.", go: ["containers", { name: n }] });
          if (!sick(c) && sick(o) && c.state === "running")
            this.alert({ level: "ok", title: n + " is healthy again", body: "", go: ["containers", { name: n }] });
          if (o.state === "running" && c.state === "exited")
            this.alert({ level: "bad", title: n + " stopped", body: c.status, go: ["containers", { name: n }] });
          if (c.state === "restarting" && o.state !== "restarting")
            this.alert({ level: "bad", title: n + " keeps restarting", body: "", go: ["containers", { name: n }] });
        }
      this.prev = now;
    }
    if (m.t === "tick") {
      const used = m.disk.used / (m.disk.used + m.disk.avail),
        free = m.mem.avail / m.mem.total,
        cores = this.last.info?.cores || 1;
      once("disk", used > (this.told.disk ? 0.88 : 0.9), "Disk almost full", Math.round(used * 100) + "% used.", ["storage"]);
      once("mem", free < (this.told.mem ? 0.1 : 0.06), "Memory almost full", Math.round(free * 100) + "% left.", ["activity"]);
      this.hot = m.load[1] > cores * 4 ? this.hot + 1 : 0;
      once("load", this.hot > 20, "The server is overloaded", "Load " + m.load[1] + " on " + cores + " processors.", ["activity"]);
    }
    if (m.t === "sys")
      for (const u of m.failed) once("unit:" + u, true, u + " failed", "A system service stopped with an error.", ["services", { q: u }]);
  }
}
export { Watch };
