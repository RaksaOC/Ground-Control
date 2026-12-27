/* The connection and the scripts it carries, run for real on this computer with a stand-in for ssh and docker. */
import { after, test } from "node:test";
import assert from "node:assert";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import type { ServerAddress } from "../models/server.js";
import type { ServerArgs } from "../backend/services/operations/index.js";

const skip = process.platform === "win32" && "needs bash";
process.env.PATH = path.join(import.meta.dirname, "fake") + path.delimiter + process.env.PATH;
process.env.GC_MUX = "1";
/* Loaded after the two lines above, which they read. */
const { Server, target } = await import("../backend/core/ssh.js"),
  { ops, jobs } = await import("../backend/services/operations/index.js"),
  { read, fingerprint } = await import("../backend/services/setup.js"),
  { Mux } = await import("../backend/core/mux.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gc-test-")),
  s = skip ? null! : new Server({ host: "me@box" });
after(() => {
  s?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("one connection carries many commands at once", { skip }, async () => {
  const l = await Promise.all(Array.from({ length: 12 }, (_, i) => s.run(`sleep 0.0${i % 5}; echo out${i}; echo err${i} >&2; exit ${i}`)));
  l.forEach((r, i) => assert.deepEqual(r, { code: i, out: `out${i}\n`, err: "err" + i }));
});
test("a big file arrives whole both ways", { skip }, async () => {
  const b = crypto.randomBytes(12e6),
    sum = crypto.createHash("sha256").update(b).digest("hex");
  assert.equal(
    (await s.need("shasum -a 256 2>/dev/null || sha256sum", { input: Readable.from([b.subarray(0, 5e6), b.subarray(5e6)]) })).slice(0, 64),
    sum,
  );
  assert.equal(
    crypto
      .createHash("sha256")
      .update(await s.need("cat", { input: b, binary: true, max: 2e7 }))
      .digest("hex"),
    sum,
  );
});
test("a slow reader doesn't hold up the others, and stopping works", { skip }, async () => {
  const p = s.spawn("yes | head -c 40000000");
  p.stdin.end();
  const t = Date.now();
  assert.equal((await s.need("echo hi")).trim(), "hi");
  assert.ok(Date.now() - t < 3000);
  p.kill();
  await new Promise((ok) => {
    p.on("close", ok);
    p.stdout.resume();
  });
  let said = "";
  await new Promise((ok) => {
    const stop: () => void = s.follow(
      "while true; do echo tick; sleep 0.05; done",
      (d) => {
        said += d;
        if (said.length > 20) stop();
      },
      ok,
    );
  });
  assert.match(said, /^tick\ntick/);
});
test("when ssh can't sign in, everything waiting is told", { skip }, async () => {
  const m = new Mux(() => spawn("bash", ["-c", "echo 'me@box: Permission denied (publickey).' >&2; exit 255"])),
    p = m.spawn("echo hi");
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.stdout.resume();
  assert.equal(await new Promise((ok) => p.on("close", ok)), 255);
  assert.match(err, /Permission denied/);
});
test("server addresses", () => {
  assert.deepEqual(target({ host: "me@box", port: 2222, key: path.resolve("/k") }).args, [
    "-p",
    "2222",
    "-i",
    path.resolve("/k"),
    "-o",
    "IdentitiesOnly=yes",
  ]);
  assert.deepEqual(target("box").args, []);
  for (const bad of [{ host: "-oProxyCommand=x" }, { host: "a b" }, { host: "x", port: 99999 }, { host: "x", key: "relative" }, {}])
    assert.throws(() => target(bad as ServerAddress));
});
test("what ssh says becomes something to act on", () => {
  const say = (err: string, out = "") => read({ err, out, code: 255 }).state,
    key = "debug1: Server host key: ssh-ed25519 SHA256:abc\n";
  assert.equal(say("", "gc-ok\n"), "ok");
  assert.equal(say(key + "Host key verification failed."), "unknown");
  assert.equal(say("@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @"), "changed");
  assert.equal(say("ssh: Could not resolve hostname x"), "name");
  assert.equal(say("connect to host x port 22: Connection refused"), "refused");
  assert.equal(say("connect to host x port 22: Operation timed out"), "silent");
  assert.deepEqual(
    [true, false],
    ["publickey,password", "publickey"].map((m) => read({ err: `me@x: Permission denied (${m}).`, out: "" }).password),
  );
  assert.equal(
    fingerprint("github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl"),
    "SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU",
  );
});
test("deploying puts the version in, and goes back when it isn't healthy", { skip }, async () => {
  const d = path.join(tmp, "shop"),
    log = path.join(tmp, "deploy.log"),
    f = path.join(d, "compose.yaml"),
    go = (sha: string) => s.run(jobs["app.deploy"]({ name: "shop", sha, dir: d, log }));
  fs.mkdirSync(d);
  fs.writeFileSync(
    f,
    'services:\n  web:\n    image: "ghcr.io/me/shop:1"\n  worker:\n    image: ghcr.io/me/shop:1\n  db:\n    image: postgres:16\n',
  );
  assert.equal((await go("2.0")).code, 0);
  assert.match(fs.readFileSync(f, "utf8"), /"ghcr.io\/me\/shop:2.0"[^]*image: ghcr.io\/me\/shop:2.0\n[^]*postgres:16/);
  assert.match(fs.readFileSync(f + ".prev", "utf8"), /shop:1"/);
  assert.equal((await go("missing")).code, 1);
  const sick = await go("sick");
  assert.equal(sick.code, 1);
  assert.match(sick.out, /rolled back/);
  assert.match(fs.readFileSync(f, "utf8"), /shop:2.0/);
  assert.match(fs.readFileSync(log, "utf8"), /shop: deployed 2.0\n.*shop: pull of missing failed/);
});
test("apps are found in the apps folder", { skip }, async () => {
  const d = path.join(tmp, "apps", "blog");
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "docker-compose.yml"), "services:\n  a:\n    image: blog:3\n");
  const r = await ops["app.list"].run(s, { stacks: path.join(tmp, "apps"), script: "", log: "" } as ServerArgs<"app.list">);
  assert.equal(r.deploy, "own");
  assert.deepEqual(
    r.apps.map((a) => [a.name, a.image]),
    [["blog", "blog:3"]],
  );
});
