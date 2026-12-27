/* Database backups: a copy on this computer every night, checked, with the old ones cleared away. */
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), zlib = require("node:zlib");
const { ops, fetches, download, V, PG, MG } = require("./ops"), { q } = require("./ssh");
const key = (i) => [i.server, i.c, i.db].join("/"), EXT = { pg: "dump", mongo: "archive.gz" };
class Backups {
  constructor(file, get, server, say) { Object.assign(this, { file, get, server, say, busy: null }); try { this.st = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.st = {}; } }
  save() { fs.writeFileSync(this.file, JSON.stringify(this.st), { mode: 0o600 }); this.say("backups", {}); }
  root() { return this.get().dir.replace(/^~/, os.homedir()); }
  dir(i) { return path.join(this.root(), ...[i.server, i.c, i.db].map((x) => V.fname(String(x)))); }
  files(i) { try { return fs.readdirSync(this.dir(i)).filter((f) => f.endsWith("." + EXT[i.kind])).map((f) => { const s = fs.statSync(path.join(this.dir(i), f)); return { f, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at); } catch { return []; } }
  list() { return { ...this.get(), busy: this.busy, items: this.get().list.map((i) => ({ ...i, ...this.st[key(i)], files: this.files(i) })) }; }
  /* The last time it should have run. Asleep at 2 in the morning? Then it runs when this computer wakes up. */
  static due(at, now = new Date()) { const [h, m] = at.split(":").map(Number), d = new Date(now); d.setHours(h, m, 0, 0); if (d > now) d.setDate(d.getDate() - 1); return +d; }
  async tick(srv, now = Date.now()) {
    if (this.busy || !srv) return; const due = Backups.due(this.get().at, new Date(now));
    for (const i of this.get().list) { if (i.server !== this.server()) continue; const s = this.st[key(i)] || {}; if ((s.at || i.since || 0) >= due || (s.tried > due && (s.tries >= 3 || now - s.tried < 20 * 60e3))) continue; try { await this.make(srv, i); } catch (e) { if (this.st[key(i)].tries >= 3) this.say("alert", { level: "bad", title: `The backup of ${i.db} failed`, body: e.message.slice(0, 160), go: ["databases", { tab: "Backups" }] }); } }
  }
  async make(srv, i, onBytes = () => {}) {
    if (this.busy) throw new Error("Another backup is running."); this.busy = key(i); const s = (this.st[key(i)] ||= {}), due = Backups.due(this.get().at); s.tries = s.tried > due ? s.tries + 1 : 1; s.tried = Date.now(); this.save();
    try {
      const d = this.dir(i); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); const t = new Date(), p = (n) => String(n).padStart(2, "0"), f = path.join(d, `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}.${EXT[i.kind]}`);
      await download(srv, fetches[i.kind](i), f, onBytes); fs.chmodSync(f, 0o600); let n; try { n = await this.check(srv, i, f); } catch (e) { fs.renameSync(f, f + ".broken"); throw new Error("The copy can't be read back: " + e.message); }
      Object.assign(s, { at: Date.now(), err: "", tables: n, tries: 0 }); for (const o of this.files(i).slice(this.get().keep)) fs.rmSync(path.join(d, o.f), { force: true }); return path.basename(f);
    } catch (e) { s.err = e.message.slice(0, 300); throw e; } finally { this.busy = null; this.save(); }
  }
  /* Can it be read back? Postgres lists what's inside; Mongo's file is unpacked here to the end. */
  async check(srv, i, f) {
    if (i.kind === "pg") { const n = +(await srv.need(`docker exec -i ${V.id(i.c)} pg_restore -l | grep -c 'TABLE DATA' || true`, { input: fs.createReadStream(f), timeout: 1800e3 })).trim(); if (!n) throw new Error("no tables in it"); return n; }
    await new Promise((ok, no) => { let n = 0, head = null; fs.createReadStream(f).on("error", no).pipe(zlib.createGunzip()).on("data", (d) => { head ||= d.subarray(0, 4); n += d.length; }).on("error", no).on("end", () => (n > 4 && head.readUInt32LE(0) === 0x8199e26d ? ok() : no(new Error("it isn't a Mongo backup")))); }); return null;
  }
  file_(i, f) { const p = path.join(this.dir(i), V.fname(f)); if (!fs.existsSync(p)) throw new Error("That backup isn't on this computer anymore."); return p; }
  item(k) { const i = this.get().list.find((x) => key(x) === k); if (!i) throw new Error("That database isn't being backed up."); return i; }
  /* Puts a backup into a database called `to`. `fresh` makes it first; otherwise what's there is replaced. */
  async restore(srv, i, f, to, fresh) {
    V.db(to); if (!/^[A-Za-z0-9_][A-Za-z0-9_-]{0,59}$/.test(to)) throw new Error("Use letters, numbers, - and _ in the name."); const input = fs.createReadStream(this.file_(i, f)), o = { input, timeout: 3600e3 };
    if (i.kind === "pg") { if (fresh) await srv.need(PG(i.c, `createdb -U "\${POSTGRES_USER:-postgres}" -- ${q(to)}`)); await srv.need(PG(i.c, `pg_restore -U "\${POSTGRES_USER:-postgres}" -d ${q(to)} ${fresh ? "--no-owner --no-acl --exit-on-error" : "--clean --if-exists --single-transaction"}`), o); }
    else { if (fresh && (await ops["mongo.dbs"].run(srv, { c: i.c })).some((d) => d[0] === to)) throw new Error("There is already a database with that name."); await srv.need(MG(i.c, "mongorestore", `--quiet --archive --gzip --stopOnError ${fresh ? `--nsFrom ${q(i.db + ".*")} --nsTo ${q(to + ".*")}` : `--drop --nsInclude ${q(i.db + ".*")}`}`), o); }
  }
  /* The full test: put it into a throwaway database on the server, count, and throw that away. */
  async test(srv, i, f) {
    const size = fs.statSync(this.file_(i, f)).size, free = +(await srv.need("df -B1 --output=avail / | tail -1")); if (free < size * 12 + 1e9) throw new Error("There isn't enough free space on the server to test this one safely.");
    const to = "gc_test_" + Date.now().toString(36); let n;
    try { await this.restore(srv, i, f, to, true); n = i.kind === "pg" ? (await ops["pg.tables"].run(srv, { c: i.c, db: to })).filter((t) => "rp".includes(t[4])).length : (await ops["mongo.tables"].run(srv, { c: i.c, db: to })).length; }
    finally { await srv.need(i.kind === "pg" ? PG(i.c, `dropdb -U "\${POSTGRES_USER:-postgres}" --if-exists -- ${q(to)}`) : MG(i.c, "mongosh", `--quiet --norc ${q(to)} --eval 'db.dropDatabase()'`)).catch((e) => { throw new Error(`The test database ${to} couldn't be removed: ${e.message}`); }); }
    Object.assign((this.st[key(i)] ||= {}), { tested: Date.now() }); this.save(); return n;
  }
}
module.exports = { Backups, key };
