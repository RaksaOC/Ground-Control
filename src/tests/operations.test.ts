/* Nothing here touches a real server: a stand-in records the command it would have sent, and bash only checks its grammar. */
import test from "node:test";
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import type { AnyOperation } from "../backend/services/operations/index.js";
import type { Container, LiveMessage, Tick } from "../models/live.js";
import type { NewApp } from "../models/ops.js";
import { csv } from "../backend/core/csv.js";
import { q, Server } from "../backend/core/ssh.js";
import { redact } from "../backend/core/redact.js";
import { actions, ask } from "../backend/services/ask.js";
import { Backups } from "../backend/services/backup.js";
import { compose } from "../backend/services/operations/apps.js";
import { Recorder } from "../backend/services/record.js";
import { Watch } from "../backend/services/watch.js";
import { fetches, follows, jobs, ops as typed } from "../backend/services/operations/index.js";

/* Only the names are known here, and many of the values are wrong on purpose. */
const ops = typed as unknown as Record<string, AnyOperation>;
const fake = () => {
  const sent: string[] = [];
  const f = async (c: string) => {
    sent.push(c);
    return "[]";
  };
  return { sent, need: f, run: async (c: string) => ({ code: 0, out: await f(c), err: "" }) };
};
const server = (o: object) => o as Server;
const grammar = (c: string) => {
  const r = spawnSync("bash", ["-n", "-c", c]);
  assert.equal(r.status, 0, c + "\n" + r.stderr);
};
const refused = async (n: string, a: object) => {
  const s = fake();
  await assert.rejects(async () => ops[n].run(server(s), a));
  assert.equal(s.sent.length, 0, n + " sent something");
};

test("dangerous or odd requests are refused before anything is sent", async () => {
  for (const [n, a] of [
    ["container.act", { id: "x; rm -rf /", act: "stop" }],
    ["container.act", { id: "web", act: "exec" }],
    ["container.act", { id: "-f", act: "rm" }],
    ["container.act", { id: ["a"], act: "stop" }],
    ["units.act", { unit: "ssh.service", act: "stop" }],
    ["units.act", { unit: "systemd-networkd.service", act: "disable" }],
    ["units.act", { unit: "a b.service", act: "start" }],
    ["files.trash", { paths: ["/etc/passwd"] }],
    ["files.trash", { paths: ["/home/../etc/x"] }],
    ["files.trash", { paths: ["/home"] }],
    ["files.trash", { paths: ["/"] }],
    ["files.trash", { paths: [] }],
    ["files.trash", { paths: ["//usr/bin/x"] }],
    ["files.read", { path: "etc/x" }],
    ["files.chmod", { path: "/a/b", mode: "777; id" }],
    ["fw.del", { n: 1, to: "OpenSSH" }],
    ["fw.del", { n: 1, to: "22/tcp" }],
    ["fw.add", { act: "deny", port: 22, proto: "tcp" }],
    ["fw.add", { act: "allow", port: 99999, proto: "tcp" }],
    ["fw.unban", { jail: "sshd", ip: "1.1.1.1; id" }],
    ["proc.kill", { pid: 1, name: "systemd" }],
    ["pg.query", { c: "db", db: "a", sql: "select 1;\n\\! id" }],
    ["pg.rows", { c: "db", db: "a", schema: "public", table: 'x"; drop table y' }],
    ["mongo.rows", { c: "db", db: "a", table: "t", filter: '{"$where":"sleep(1)"}' }],
    ["app.save", { dir: "/a/b", file: "../x", text: "" }],
    ["volume.rm", { name: "$(id)" }],
  ] as [string, object][])
    await refused(n, a);
  for (const h of ["-oProxyCommand=id", "a b", "a;b", ""]) assert.throws(() => new Server(h));
  assert.throws(() => jobs.clean({ what: ["everything"] }));
  assert.throws(() => jobs["app.deploy"]({ name: "a", sha: "zz", dir: "", script: "~/x" }));
  assert.throws(() => follows.unit({ unit: "x;y.service" }));
});
test("every command is valid shell, also with awkward names", async () => {
  const nasty = '/srv/it\'s a $(touch x) "dir" `id`/f;g',
    s = fake(),
    c = "db-1",
    p = nasty;
  const calls = {
    "container.act": { id: c, act: "restart" },
    "app.list": { stacks: "~/a b", script: "~/x", log: "~/y" },
    "app.pause": { dir: p, on: true },
    "app.history": { name: "a", log: "~/it's" },
    "app.save": { dir: p, file: ".env", text: "A=1" },
    "files.list": { path: p, root: true },
    "files.read": { path: p },
    "files.write": { path: p, root: true, text: "x" },
    "files.mkdir": { path: p },
    "files.create": { path: p },
    "files.move": { from: p, to: p + "2" },
    "files.copy": { from: p, to: p + "2", root: true },
    "files.chmod": { path: p, mode: "644" },
    "files.trash": { paths: [p], root: true },
    "files.emptyTrash": {},
    "files.size": { path: p },
    "pg.write": { c, db: "a", sql: "select 1" },
    "pg.tables": { c, db: "my db" },
    "mongo.rows": { c, db: "a", table: "it's", filter: '{"a":"\'x"}' },
    "redis.keys": { c, match: "it's*" },
    "units.act": { unit: "cron.service", act: "restart" },
    "cron.write": { text: "# x" },
    "store.docker": {},
    "store.du": { path: p },
    "store.junk": {},
    "image.rm": { image: "a/b:c" },
    "volume.rm": { name: "v" },
    "sec.read": {},
    "fw.del": { n: 3, to: "80/tcp" },
    "fw.add": { act: "allow", port: 81, proto: "tcp" },
    "proc.kill": { pid: 99, name: "it's" },
    "power.reboot": {},
  };
  for (const [n, a] of Object.entries(calls)) {
    const k = s.sent.length;
    try {
      await ops[n].run(server(s), a);
    } catch (e) {
      if (s.sent.length === k) throw e;
    }
  }
  s.sent.push(
    jobs["app.compose"]({ dir: p, act: "update" }),
    jobs["app.deploy"]({ name: "a", sha: "abcdef1", dir: "", script: "~/it's.sh" }),
    jobs.clean({ what: ["images", "cache", "apt", "journal", "packages", "dangling"] }),
    follows.file({ path: p }),
    follows.container({ id: c }),
    fetches.folder({ path: p }),
    fetches.pg({ c, db: "a b" }),
    fetches.mongo({ c, db: "a" }),
  );
  s.sent.forEach(grammar);
  assert.ok(s.sent.length > 38);
});
test("quoting survives a real shell", () => {
  for (const v of ["it's", "$(id)", "a\nb", "`x`", '"', "\\", "-n"])
    assert.equal(spawnSync("bash", ["-c", "printf %s " + q(v)]).stdout.toString(), v);
});
test("saving keeps a backup, and a failed check puts the old file back", { skip: process.platform === "win32" && "needs bash" }, () => {
  const d = fs.mkdtempSync(os.tmpdir() + "/gc-"),
    f = d + "/it's.txt";
  fs.writeFileSync(f, "old", { mode: 0o600 });
  let cmd = "";
  ops["files.write"].run(
    server({
      need: (c: string) => {
        cmd = c;
      },
    }),
    { path: f, text: "new" },
  );
  assert.equal(spawnSync("bash", ["-c", cmd], { input: "new" }).status, 0);
  assert.equal(fs.readFileSync(f, "utf8"), "new");
  assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(d).filter((x) => x.endsWith(".bak")).length, 1);
  fs.writeFileSync(d + "/.env", "A=1");
  ops["app.save"].run(
    server({
      need: (c: string) => {
        cmd = c;
      },
    }),
    { dir: d, file: ".env", text: "x" },
  );
  const r = spawnSync("bash", ["-c", "docker() { echo broken; return 1; }; " + cmd], { input: "bad" });
  assert.equal(r.status, 9, r.stderr.toString());
  assert.equal(fs.readFileSync(d + "/.env", "utf8"), "A=1");
  assert.match(r.stderr.toString(), /broken/);
  fs.rmSync(d, { recursive: true });
});
test("csv", () =>
  assert.deepEqual(csv('a,b\n"x,""y","l1\nl2"\n,\n'), [
    ["a", "b"],
    ['x,"y', "l1\nl2"],
    ["", ""],
  ]));

test("a container with no processes is shown as not running", () => {
  const out: unknown[] = [],
    w = Object.create(Watch.prototype);
  Object.assign(w, { miss: {}, last: {}, emit: (_: string, m: LiveMessage) => out.push(m), alert: (a: object) => out.push(a) });
  w.last.ctr = {
    t: "ctr",
    list: [
      { id: "a", name: "db", state: "running", status: "Up 2 weeks (healthy)" },
      { id: "b", name: "web", state: "running", status: "Up" },
    ],
  };
  const tick = (o: object) => w.missing({ ctr: o } as Tick);
  tick({ b: [0, 1] });
  tick({ b: [0, 1] });
  assert.equal(w.last.ctr.list[0].state, "running");
  tick({ b: [0, 1] });
  tick({ b: [0, 1] });
  assert.equal(w.last.ctr.list[0].state, "gone");
  assert.equal(w.last.ctr.list[1].state, "running");
  assert.equal(out.length, 2);
  tick({ a: [0, 1], b: [0, 1] });
  assert.equal(w.last.ctr.list[0].state, "running");
});

test("secrets are taken out before Ask sends anything", () => {
  for (const [t, bad] of [
    ["DATABASE_URL=postgres://bob:hunter2@db:5432/x", "hunter2"],
    ["password: s3cr3t!", "s3cr3t"],
    ['{"apiKey":"abc123","n":1}', "abc123"],
    ["Authorization: Bearer abcdefgh12345678", "abcdefgh12345678"],
    ["key sk-ant-REDACTED", "abcdefghij"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def", "eyJzdWI"],
    ["user me.name@mail.example.com in", "me.name"],
    ["JWT_SECRET='a b c'", "a b c"],
    ["-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----", "MIIabc"],
    ["REDIS_PASSWORD=pa,ss", "pa"],
    ["ghp_abcdefghijklmnopqrstuvwxyz0123456789", "ghp_abc"],
    ["mongodb+srv://u:p%40ss@c.example.net/d", "p%40ss"],
  ])
    assert.ok(!redact(t).includes(bad), t + " -> " + redact(t));
  assert.equal(redact("GET /health 503 in 12ms from 10.0.6.3"), "GET /health 503 in 12ms from 10.0.6.3");
});
test("Ask can only read what's listed and only suggest what exists", async () => {
  const names = new Set(["db"]),
    offered: object[] = [
      { act: "rm", name: "db" },
      { act: "restart", name: "nope" },
      { act: "start", name: "db", x: 1 },
    ];
  assert.deepEqual(actions(offered, names), [{ act: "start", name: "db" }]);
  const said: string[] = [],
    srv = { run: async () => ({ out: "password=hunter2 boom" }) },
    turns = [
      '{"read":[{"what":"logs","name":"db"},{"what":"shell","name":"x"},{"what":"logs","name":"other"}]}',
      'It broke.\n{"do":[{"act":"start","name":"db"}]}',
    ];
  const r = await ask({
    srv: srv as unknown as Server,
    dir: fs.mkdtempSync(os.tmpdir() + "/gc-"),
    question: "why",
    snap: "s",
    apps: [],
    names: ["db"],
    events: async () => [],
    say: () => {},
    claude: async (_, a, o) => {
      said.push(o!.input!);
      assert.equal(a[a.indexOf("--tools") + 1], "");
      return turns.shift()!;
    },
  });
  assert.ok(r);
  assert.equal(r.text, "It broke.");
  assert.deepEqual(r.do, [{ act: "start", name: "db" }]);
  assert.ok(said[1].includes("boom") && !said[1].includes("hunter2"));
  assert.ok(said[1].includes("That can't be read.") && said[1].includes("no container with that name"));
});
test("the record remembers, finds what changed, and can go back", () => {
  const dir = fs.mkdtempSync(os.tmpdir() + "/gc-"),
    r = new Recorder(dir),
    t0 = Date.parse("2026-12-20T23:50:00Z") / 1000;
  const tick = (at: number, used: number) =>
      ({
        at,
        cpu: 20,
        mem: { total: 100, avail: 40, swapTotal: 10, swapFree: 5 },
        disk: { used, avail: 1e10 - used },
        load: [1, 1, 1],
        net: [1, 2],
        rw: [3, 4],
        ctr: { a: [2, 5 * 1048576] },
      }) as unknown as Tick,
    web = (o: object) => ({ id: "a", name: "web", ...o }) as Container;
  for (let i = 0; i < 60; i++)
    r.add("s", tick(t0 + i * 60, 1e9), [
      web({ state: "running", status: i < 30 ? "Up" : "Up (unhealthy)" }),
      web({ id: "b", name: "db", state: i === 40 ? "exited" : "running", status: "Up" }),
    ]);
  r.flush();
  assert.equal(r.days("s").length, 2);
  const ev = r.events("s", 0, 1e11);
  assert.deepEqual(
    ev.map((e) => e.title),
    ["web became unhealthy", "db stopped", "db is running again"],
  );
  assert.equal(ev[0].t, t0 + 1800);
  assert.equal(r.frame("s", t0 + 40 * 60 + 20)!.c.db[0], "x");
  assert.equal(r.frame("s", t0 + 120)!.c.web[0], "r");
  assert.equal(r.frame("s", t0 - 7200), null);
  assert.ok(r.range("s", t0, t0 + 3600).pts.length > 50);
  r.merge("s", '{"n":["web"]}\n{"a":' + (t0 - 600) + ',"v":[1,2,3,4,5,6,7,8,9,10,11,12],"c":[["g",0,0]]}\n');
  assert.equal(r.frame("s", t0 - 590)!.c.web[0], "g");
  assert.ok(r.forecast("s", t0 + 3600).need! > 0);
  for (let i = 0; i < 24 * 3; i++)
    for (const m of [0, 1]) r.add("g", tick(t0 + i * 3600 + m * 60, 1e9 + i * 1e8), [web({ state: "running", status: "Up" })]);
  r.flush();
  r.all = () => [
    { pts: Array.from({ length: 72 * 60 }, (_, i) => [t0 + i * 60, 0, 0, 1e9 + (i / 60) * 1e8, 9e9 - (i / 60) * 1e8]), ev: [] },
  ];
  r.kinds("g", { "Docker images": 1e9, "build cache": 1e9 }, t0);
  r.kinds("g", { "Docker images": 6e9, "build cache": 1.1e9 }, t0 + 2 * 86400);
  assert.equal(r.forecast("g", t0 + 72 * 3600).by, "Docker images");
  const f = r.forecast("g", t0 + 72 * 3600);
  assert.ok(Math.abs(f.day! - 24e8) < 1e8 && f.left! > 0.5 && f.left! < 1.5, JSON.stringify(f));
});
test("a new app's file is safe, and backups know when they're due", async () => {
  const proxy = { name: "traefik", net: "coolify", web: "http", secure: "https", resolver: "letsencrypt" },
    y = compose({ name: "my-app", image: "ghcr.io/a/b:1", host: "x.example.com", port: 3000, env: "A=1", proxy });
  assert.match(y, /Host\(`x\.example\.com`\)/);
  for (const a of [{ name: "a b" }, { name: "x`id`" }, { host: "a.com`) || Host(`b" }, { image: "x; rm" }, { port: "3000" }])
    assert.throws(() => compose({ name: "my-app", image: "nginx", host: "x.example.com", port: 80, proxy, ...a } as NewApp));
  const s = fake();
  s.sent.length = 0;
  await ops["app.create"].run(server(s), {
    name: "my-app",
    image: "nginx",
    host: "x.example.com",
    port: 80,
    env: "A='1'",
    stacks: "~/apps",
    proxy,
  });
  grammar(s.sent[0]);
  for (const [n, a] of [["map.read"], ["rec.on"], ["rec.off"], ["app.errors", { dir: "/a b", since: 5 }], ["ctr.tail", { id: "a" }]] as [
    string,
    object?,
  ][]) {
    const f = {
      sent: [] as string[],
      need: async (c: string) => (f.sent.push(c), "[]"),
      run: async (c: string) => (f.sent.push(c), { out: "" }),
    };
    await ops[n].run(server(f), a || {});
    f.sent.forEach(grammar);
  }
  assert.equal(new Date(Backups.due("02:00", new Date(2026, 11, 24, 1, 0))).getDate(), 23);
  assert.equal(new Date(Backups.due("02:00", new Date(2026, 11, 24, 3, 0))).getDate(), 24);
});
