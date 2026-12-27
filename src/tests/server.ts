/* Against a real server, from the first hello to a deploy. Only for a throwaway one: it makes files and containers in that user's home.
     GC_HOST=user@127.0.0.1 GC_PORT=2222 GC_PASSWORD=… node app/tests/server.js       (GC_MUX=1: over one shared connection, as on Windows) */
import { spawn as openTerminal } from "node-pty";
import assert from "node:assert";
import { Readable } from "node:stream";
import crypto from "node:crypto";
import type { AnyOperation } from "../backend/services/operations/index.js";
import type { LiveMessage } from "../models/live.js";
import type { AppFolder } from "../models/ops.js";
import type { ServerAbilities, ServerAddress } from "../models/server.js";
import * as setup from "../backend/services/setup.js";
import { Server, SSH } from "../backend/core/ssh.js";
import { Watch } from "../backend/services/watch.js";
import { ops, jobs, follows } from "../backend/services/operations/index.js";
type Got = { [K in LiveMessage["t"] & string]?: Extract<LiveMessage, { t: K }>[] };
const byName = ops as unknown as Record<string, AnyOperation>,
  work = jobs as Record<string, (args: any) => string>;
const s: ServerAddress = { host: process.env.GC_HOST!, port: +process.env.GC_PORT! || 22 },
  step = (n: string, v: unknown = "") => console.log("ok  " + n, typeof v === "string" ? v : JSON.stringify(v).slice(0, 300));
setTimeout(() => {
  console.error("too slow");
  process.exit(1);
}, 170000).unref();
if (process.env.GC_PASSWORD) {
  const a = await setup.test(s);
  assert.equal(a.state, "unknown", JSON.stringify(a));
  await assert.rejects(setup.trust(s, "SHA256:" + "A".repeat(43)), /different fingerprint/);
  await setup.trust(s, a.print!);
  step("the server's fingerprint is shown first", a.print);
  const b = await setup.test(s);
  assert.equal(b.state, "denied", JSON.stringify(b));
  assert.equal(b.password, true);
  step("it doesn't know this computer yet");
  const args = await setup.letIn(s),
    said = await new Promise<[number, string]>((ok) => {
      const p = openTerminal(SSH, args, { cols: 80, rows: 20 });
      let o = "",
        typed = false;
      p.onData((d) => {
        o += d;
        if (!typed && /password/i.test(o)) {
          typed = true;
          p.write(process.env.GC_PASSWORD + "\r");
        }
      });
      p.onExit(({ exitCode }) => ok([exitCode, o]));
    });
  assert.equal(said[0], 0, said[1]);
  step("a password, once");
}
assert.equal((await setup.test(s)).state, "ok");
step("signed in with the key");
assert.equal((await setup.test({ ...s, port: 1 })).state, "refused");
const can = await setup.look(s);
step("what it has", can);
for (const k of ["talk", "compose", "python", "sudo"])
  assert.ok(can[k as keyof ServerAbilities], k + " is missing: " + JSON.stringify(can));
const v = new Server(s),
  run = (n: string, a: object = {}): any =>
    byName[n].run(v, { ...a, stacks: "~/apps", script: "", log: "~/.ground-control/deploy.log", proxy: null }),
  got: Got = {},
  home = can.home;
const job = (n: string, a: object) =>
  new Promise<[number | null, string]>((ok) => {
    let o = "";
    v.job(
      work[n]({ ...a, script: "", log: "~/.ground-control/deploy.log" }),
      (d) => (o += d),
      (code) => ok([code, o]),
    );
  });
const w = new Watch(
  v,
  (k, m) => {
    if (k === "live") ((got as Record<string, LiveMessage[]>)[m.t] ||= []).push(m);
  },
  () => {},
);
const till = async (f: () => unknown, what: string) => {
  for (let i = 0; i < 150; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Never came: " + what + " " + JSON.stringify(got.conn));
};
await till(() => got.info && got.tick?.length! > 1 && got.ctr, "live numbers");
step("live numbers", { cpu: got.tick!.at(-1)!.cpu, os: got.info![0].os });
await run("app.create", { name: "hello", image: "traefik/whoami:v1.10.1", port: 80, out: 8099, mem: 64, env: "A=1" });
let [code, out] = await job("app.compose", { dir: home + "/apps/hello", act: "up" });
assert.equal(code, 0, out);
await till(() => got.ctr!.at(-1)!.list.some((c) => c.name === "hello" && c.state === "running"), "the new app");
assert.match(await (await fetch("http://127.0.0.1:8099")).text(), /Hostname/);
step("a new app runs");
const l = await run("app.list");
assert.deepEqual([l.deploy, l.apps.map((a: AppFolder) => a.name)], ["own", ["hello"]]);
[code, out] = await job("app.deploy", { name: "hello", sha: "v1.11.0", dir: home + "/apps/hello" });
assert.equal(code, 0, out);
assert.match((await run("app.list")).apps[0].image, /v1\.11\.0$/);
step("a deploy");
[code, out] = await job("app.deploy", { name: "hello", sha: "not-there", dir: home + "/apps/hello" });
assert.equal(code, 1);
assert.match((await run("app.list")).apps[0].image, /v1\.11\.0$/);
step("a bad deploy changes nothing");
const b = crypto.randomBytes(9e6);
await v.need("cat > ~/big", { input: Readable.from([b]) });
assert.ok(b.equals(await v.need("cat ~/big", { binary: true, max: 2e7 })));
step("a big file, both ways");
const seen = await new Promise<string>((ok) => {
  let o = "";
  const stop: () => void = v.follow(
    follows.container({ id: "hello" }),
    (d) => {
      o += d;
      stop();
      ok(o);
    },
    () => ok(o),
  );
});
step("live log", seen.trim().slice(0, 80));
for (const [n, a] of [
  ["files.list", { path: home }],
  ["files.read", { path: home + "/apps/hello/compose.yaml" }],
  ["store.docker"],
  ["store.df"],
  ["store.junk"],
  ["units.list", { type: "service" }],
  ["cron.read"],
  ["sec.read"],
  ["map.read"],
  ["past.read"],
  ["ctr.tail", { id: "hello" }],
  ["container.inspect", { id: "hello" }],
  ["container.act", { id: "hello", act: "restart" }],
  ["container.act", { id: "hello", act: "stop" }],
] as [string, object?][])
  step(n, (await run(n, a)) ?? "");
await till(() => got.ctr!.at(-1)!.list.find((c) => c.name === "hello")?.state === "exited", "stopped");
step("a stop is noticed");
await v.need("cd ~/apps/hello && docker compose down 2>&1 && rm -rf ~/apps/hello ~/big");
w.close();
v.close();
console.log("all good");
setTimeout(() => process.exit(0), 300);
