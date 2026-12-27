/* Programs already on this computer that a few features borrow: gh (signed in to GitHub) and claude (signed in to Claude). No keys are stored here. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
/* An app started from the Dock or the Start menu gets a short PATH, so the usual places are looked in too. */
const WIN = process.platform === "win32",
  P = process.env,
  had = (P.PATH || P.Path || "").split(path.delimiter).filter(Boolean);
const DIRS = [
  ...new Set([
    ...(WIN
      ? [
          path.join(P.ProgramFiles || "C:\\Program Files", "GitHub CLI"),
          path.join(P.APPDATA || "", "npm"),
          path.join(os.homedir(), ".local", "bin"),
        ]
      : [
          path.join(os.homedir(), ".local/bin"),
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/snap/bin",
          "/bin",
          "/usr/sbin",
          "/sbin",
        ]),
    ...had,
  ]),
];
export interface ToolOptions {
  input?: string;
  timeout?: number;
  onData?: (text: string) => void;
  cwd?: string;
  signal?: AbortSignal;
}
const find = (n: string) => DIRS.map((d) => path.join(d, WIN ? n + ".exe" : n)).find((f) => fs.existsSync(f));
const PATH = DIRS.join(path.delimiter);
function run(name: string, args: string[], { input, timeout = 30000, onData, cwd, signal }: ToolOptions = {}): Promise<string> {
  const f = find(name);
  if (!f)
    return Promise.reject(
      new Error(
        name === "gh"
          ? "GitHub's command line tool isn't on this computer. Install gh, then run: gh auth login"
          : "Claude Code isn't on this computer, and Ask needs it.",
      ),
    );
  return new Promise((ok, no) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k))),
      p = spawn(f, args, { windowsHide: true, cwd: cwd || os.tmpdir(), env: { ...env, PATH, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } });
    let out = "",
      err = "",
      dead: string | undefined;
    const t = setTimeout(() => {
      dead = "That took too long.";
      p.kill();
    }, timeout);
    signal?.addEventListener("abort", () => {
      dead = "Stopped.";
      p.kill();
    });
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (d) => {
      if (out.length < 3e7) out += d;
      onData?.(d);
    });
    p.stderr.on("data", (d) => {
      if (err.length < 9000) err += d;
    });
    p.on("error", no);
    p.stdin.on("error", () => {});
    p.on("close", (c) => {
      clearTimeout(t);
      dead ? no(new Error(dead)) : c ? no(new Error((err || out).trim().slice(-600) || name + " failed.")) : ok(out);
    });
    p.stdin.end(input ?? "");
  });
}
export { run, find };
