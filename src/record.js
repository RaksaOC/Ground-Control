/* The memory of the app: one short line a minute, kept on this computer for 31 days. Timeline, the time machine and the disk forecast read it.
   The optional recorder on the server (rec.py) writes the same lines, and they are merged in here.
   v = [cpu %, memory %, disk used, disk free, load, swap %, net in, net out, disk read, disk write, memory size, swap size]
   c = per container [state, cpu, memory in MB], in the order of the last list of names.
   States: r running, s starting, u unhealthy, R keeps restarting, p paused, x stopped, g gone (Docker lists it, but nothing runs). */
const fs = require("node:fs"), path = require("node:path");
const DAY = 86400, BAD = "guRx", KEEP = 31;
const code = (c) => (c.state === "gone" ? "g" : c.state === "running" ? (/\(unhealthy\)/.test(c.status) ? "u" : /health: starting/.test(c.status) ? "s" : "r") : c.state === "restarting" ? "R" : c.state === "paused" ? "p" : "x");
const dayOf = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const SAY = { g: "isn't running", u: "became unhealthy", R: "keeps restarting", x: "stopped" };

class Recorder {
  constructor(dir) { this.root = dir; this.sum = new Map(); this.full = new Map(); this.acc = null; this.names = ""; }
  dir(s) { return path.join(this.root, String(s).replace(/[^\w-]/g, "_")); }
  add(server, t, list) {
    const m = Math.floor(t.at / 60); if (this.acc && (this.acc.m !== m || this.acc.server !== server)) this.flush();
    const a = (this.acc ||= { m, server, n: 0, s: Array(10).fill(0), c: {} }); a.n++; a.t = t; a.list = list;
    [t.cpu, 100 * (1 - t.mem.avail / t.mem.total), 0, 0, t.load[0], 0, t.net[0], t.net[1], t.rw[0], t.rw[1]].forEach((v, i) => (a.s[i] += v));
    for (const [id, [cpu]] of Object.entries(t.ctr)) a.c[id] = (a.c[id] || 0) + cpu;
  }
  flush() {
    const a = this.acc; this.acc = null; if (!a?.list?.length) return;
    const t = a.t, r1 = (x) => Math.round(x * 10) / 10, v = a.s.map((x, i) => (i > 5 ? Math.round(x / a.n) : r1(x / a.n))); v[2] = t.disk.used; v[3] = t.disk.avail; v[5] = t.mem.swapTotal ? r1(100 * (1 - t.mem.swapFree / t.mem.swapTotal)) : 0; v.push(t.mem.total, t.mem.swapTotal);
    const l = [...a.list].sort((x, y) => (x.name < y.name ? -1 : 1)), names = JSON.stringify({ n: l.map((c) => c.name) }), at = a.m * 60, d = this.dir(a.server), f = path.join(d, dayOf(at) + ".jsonl");
    fs.mkdirSync(d, { recursive: true, mode: 0o700 }); const fresh = this.names !== a.server + names || !fs.existsSync(f); this.names = a.server + names;
    fs.appendFileSync(f, (fresh ? names + "\n" : "") + JSON.stringify({ a: at, v, c: l.map((c) => [code(c), r1((a.c[c.id] || 0) / a.n), Math.round((t.ctr[c.id]?.[1] || 0) / 1048576)]) }) + "\n", { mode: 0o600 });
    this.drop(a.server, dayOf(at)); const old = this.days(a.server).slice(0, -KEEP); for (const o of old) for (const e of [".jsonl", ".s.jsonl"]) fs.rmSync(path.join(d, o + e), { force: true });
  }
  drop(s, day) { this.sum.delete(s + day); this.full.delete(s + day); }
  days(s) { try { return [...new Set(fs.readdirSync(this.dir(s)).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, 10)))].sort(); } catch { return []; } }
  /* Lines from the server's own recorder. */
  last(s) { for (const d of this.days(s).reverse()) try { const l = fs.readFileSync(path.join(this.dir(s), d + ".s.jsonl"), "utf8").trimEnd().split("\n"); return JSON.parse(l.at(-1)).a; } catch {} return 0; }
  merge(s, text) {
    const by = {}; let names = null; for (const l of text.split("\n")) { if (!l) continue; let o; try { o = JSON.parse(l); } catch { continue; } if (o.n) { names = l; continue; } const d = dayOf(o.a); if (!by[d] || by[d].names !== names) { (by[d] ||= { l: [] }).l.push(names); by[d].names = names; } by[d].l.push(l); }
    fs.mkdirSync(this.dir(s), { recursive: true, mode: 0o700 }); for (const [d, o] of Object.entries(by)) { fs.appendFileSync(path.join(this.dir(s), d + ".s.jsonl"), o.l.join("\n") + "\n", { mode: 0o600 }); this.drop(s, d); }
    return Object.keys(by).length;
  }
  load(s, day) {
    const k = s + day; if (this.full.has(k)) return this.full.get(k); const m = new Map();
    for (const e of [".s.jsonl", ".jsonl"]) { let t; try { t = fs.readFileSync(path.join(this.dir(s), day + e), "utf8"); } catch { continue; } let n = []; for (const l of t.split("\n")) { if (!l) continue; let o; try { o = JSON.parse(l); } catch { continue; } if (o.n) n = o.n; else if (o.v && o.c) m.set(Math.floor(o.a / 60), { a: o.a, v: o.v, c: o.c, n }); } }
    const l = [...m.values()].sort((a, b) => a.a - b.a); this.full.set(k, l); if (this.full.size > 3) this.full.delete(this.full.keys().next().value); return l;
  }
  /* A day in short: its numbers, and what changed state when. */
  day(s, day, prev) {
    const k = s + day; if (this.sum.has(k)) return this.sum.get(k); const l = this.load(s, day), ev = []; let was = prev?.end, pa = prev?.at;
    for (const r of l) {
      const now = {}; r.n.forEach((n, i) => (now[n] = r.c[i]?.[0]));
      if (was) for (const [n, c] of Object.entries(now)) { const o = was[n], about = r.a - pa > 600; if (o === c || !o) continue; if (BAD.includes(c) && !BAD.includes(o)) ev.push({ t: r.a, kind: "bad", who: n, state: c, title: `${n} ${SAY[c]}`, about }); else if (BAD.includes(o) && !BAD.includes(c)) ev.push({ t: r.a, kind: "ok", who: n, title: `${n} is running again`, about }); else if (c === "g" || (c === "x" && o === "u")) ev.push({ t: r.a, kind: "bad", who: n, state: c, title: `${n} ${SAY[c]}`, about }); }
      was = now; pa = r.a;
    }
    const o = { pts: l.map((r) => [r.a, ...r.v]), ev, end: was, at: pa }; this.sum.set(k, o); return o;
  }
  all(s, from, to) { let p = null; const out = []; for (const d of this.days(s)) { const t = Date.parse(d) / 1000; if (t + DAY < from - DAY || t > to) continue; p = this.day(s, d, p); out.push(p); } return out; }
  range(s, from, to, n = 360) {
    const step = Math.max(60, (to - from) / n), b = new Map(); for (const d of this.all(s, from, to)) for (const p of d.pts) { if (p[0] < from || p[0] > to) continue; const i = Math.floor((p[0] - from) / step), o = b.get(i) || b.set(i, { n: 0, s: Array(p.length - 1).fill(0) }).get(i); o.n++; for (let j = 1; j < p.length; j++) o.s[j - 1] += p[j]; }
    return { step, first: this.first(s), pts: [...b].sort((x, y) => x[0] - y[0]).map(([i, o]) => [Math.round(from + (i + .5) * step), ...o.s.map((x) => Math.round((x / o.n) * 10) / 10)]) };
  }
  first(s) { const d = this.days(s)[0]; return d ? this.load(s, d)[0]?.a || 0 : 0; }
  events(s, from, to) { return this.all(s, from, to).flatMap((d) => d.ev).filter((e) => e.t >= from && e.t <= to); }
  /* Everything as it was at one moment, with the hour before it. */
  frame(s, t) {
    let l = this.load(s, dayOf(t)); let i = l.findLastIndex((r) => r.a <= t); if (i < 0) { l = this.load(s, dayOf(t - DAY)); i = l.length - 1; } if (i < 0 || t - l[i].a > 600) return null;
    const f = (r) => ({ at: r.a, v: r.v, c: Object.fromEntries(r.n.map((n, j) => [n, r.c[j]])) }); return { ...f(l[i]), hist: l.slice(Math.max(0, i - 60), i + 1).map(f) };
  }
  /* When the disk is full if it goes on like this: the middle slope between every pair of readings, so one clean-up doesn't fool it. */
  forecast(s, now = Date.now() / 1000) {
    const p = this.all(s, now - 7 * DAY, now).flatMap((d) => d.pts.filter((_, i) => i % 60 === 0)).filter((x) => x[0] > now - 7 * DAY); const last = p.at(-1), hrs = p.length ? (last[0] - p[0][0]) / 3600 : 0;
    if (hrs < 24) return { need: Math.ceil(24 - hrs) }; const sl = []; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j][0] - p[i][0] > 6 * 3600) sl.push((p[j][3] - p[i][3]) / (p[j][0] - p[i][0])); sl.sort((a, b) => a - b);
    const day = (sl[sl.length >> 1] || 0) * DAY; const k = this.kinds(s), a = k[0], b = k.at(-1); let by = ""; if (day > 5e6 && b && b.t - a.t > 1.5 * DAY) { const g = Object.keys(b.v).map((n) => [b.v[n] - (a.v[n] || 0), n]).sort((x, y) => y[0] - x[0])[0]; if (g && g[0] > .4 * day * ((b.t - a.t) / DAY)) by = g[1]; }
    return { day, left: day > 5e6 ? last[4] / day : null, by };
  }
  /* Once a day: how much of the disk each part of Docker takes, to name what grows. */
  kinds(s, v, t = Date.now() / 1000) { const f = path.join(this.dir(s), "kinds.json"); let l = []; try { l = JSON.parse(fs.readFileSync(f, "utf8")); } catch {} if (v) { l = [...l, { t, v }].slice(-8); fs.mkdirSync(this.dir(s), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, JSON.stringify(l), { mode: 0o600 }); } return l; }
}
module.exports = { Recorder, code, dayOf };
