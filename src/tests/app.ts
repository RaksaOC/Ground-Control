/* Starts a finished build with empty settings, walks through the first start with the demo server, and takes pictures.
     node app/tests/app.js <the program> [folder for pictures]
   With CI set it also opens ssh in a terminal, which proves that the terminal part works on this system. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const [exe, out = "shots"] = process.argv.slice(2),
  data = fs.mkdtempSync(path.join(os.tmpdir(), "gc-app-")),
  port = 9400 + (process.pid % 500),
  wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });
const p = spawn(path.resolve(exe), [`--remote-debugging-port=${port}`, ...(process.platform === "linux" ? ["--no-sandbox"] : [])], {
  env: { ...process.env, GC_DATA: data },
  stdio: ["ignore", "pipe", "pipe"],
});
let said = "";
for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (said += d));
const quit = (code: number, why?: string) => {
  if (why) console.error(why, "\n" + said.slice(-3000));
  p.kill();
  setTimeout(() => process.exit(code), 1500);
};
setTimeout(() => quit(1, "It took too long."), 200000);
try {
  interface Tab {
    type: string;
    url: string;
    webSocketDebuggerUrl: string;
  }
  let page: Tab | null | undefined;
  for (let i = 0; i < 200 && !page; i++) {
    await wait(500);
    page = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json() as Promise<Tab[]>)
      .then(
        (l) => l.find((t) => t.type === "page" && /index\.html/.test(t.url)),
        () => null,
      );
  }
  if (!page) throw new Error("No window opened.");
  const ws = new WebSocket(page.webSocketDebuggerUrl),
    open = new Map<number, [ok: (result: any) => void, no: (error: Error) => void]>(),
    bad: string[] = [];
  let n = 0;
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      const [ok, no] = open.get(d.id)!;
      open.delete(d.id);
      d.error ? no(new Error(d.error.message)) : ok(d.result);
    } else if (d.method === "Runtime.exceptionThrown")
      bad.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  };
  const send = (method: string, params = {}) =>
      new Promise<any>((ok, no) => {
        open.set(++n, [ok, no]);
        ws.send(JSON.stringify({ id: n, method, params }));
      }),
    js = async (e: string) => {
      const r = await send("Runtime.evaluate", { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
  const until = async (e: string, what: string) => {
      for (let i = 0; i < 50; i++) {
        if (await js(`return !!(${e})`)) return;
        await wait(200);
      }
      throw new Error("Never saw: " + what);
    },
    shot = async (name: string) => {
      const r = await Promise.race([send("Page.captureScreenshot", { format: "png" }), wait(8000)]);
      if (r) fs.writeFileSync(path.join(out, name + ".png"), Buffer.from(r.data, "base64"));
    };
  await send("Runtime.enable");
  await until('document.querySelector(".wel .wp.main")', "the welcome");
  await wait(1200);
  await shot("1-welcome");
  await js('document.querySelector(".wel footer button").click()');
  await until('document.querySelector(".wlook")', "the look step");
  await js('document.querySelector(".wp.main").click()');
  await wait(300);
  await js('document.querySelector(".wp.main").click()');
  await until('!document.querySelector(".wel")', "the desktop");
  await until('document.querySelector("#bar .stats").textContent.includes("%")', "live numbers");
  for (const id of ["monitor", "apps", "terminal"]) {
    await js(`(await import("./shell/wm.js")).open("${id}")`);
    await wait(1500);
    await shot("2-" + id);
  }
  const info = await js("const s = await gc.settings(); return [s.platform, s.version, s.current, s.toured]");
  console.log(info.join("  "));
  if (info[2] !== "demo" || !info[3]) throw new Error("The settings weren't kept.");
  if (process.env.CI) {
    const t = await js(
      'const got = []; gc.on((k, m) => { if (k === "term") got.push(m); }); const id = await gc.setup.letIn({ host: "nobody@127.0.0.1", port: 1 }, 80, 10); for (let i = 0; i < 60 && !got.some((m) => m.end); i++) await new Promise((r) => setTimeout(r, 200)); return [id, got.map((m) => m.d || "").join("")]',
    );
    console.log("terminal:", JSON.stringify(t[1]).slice(0, 200));
    if (!/refused|connect/i.test(t[1])) throw new Error("ssh didn't run in the terminal.");
  }
  if (bad.length) throw new Error("Errors in the window:\n" + bad.join("\n"));
  console.log("ok");
  quit(0);
} catch (e) {
  quit(1, (e as Error).stack);
}
