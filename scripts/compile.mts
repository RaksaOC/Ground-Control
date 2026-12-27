/* Turns the TypeScript in src/ into the program in app/, one file for one file:
     app/backend   the desktop app's own side (CommonJS, for Electron)     app/frontend   the window's pages (modules, with everything in public/)
     app/tests     the tests; they aren't packed
   With --watch it does so again after every change.   node scripts/compile.mts [--watch] */
import type * as Esbuild from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, watch, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
type Compiler = Pick<typeof Esbuild, "transformSync">;

/** Compiles every .ts below `from` into `to`, and brings the other files along. */
function folder(esbuild: Compiler, from: string, to: string, format: "cjs" | "esm") {
  for (const f of readdirSync(from, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || f.name.endsWith(".d.ts") || f.name.endsWith(".d.mts") || f.name === "tsconfig.json" || f.name.startsWith("."))
      continue;
    const src = path.join(f.parentPath, f.name),
      out = path.join(to, path.relative(from, src));
    mkdirSync(path.dirname(out), { recursive: true });
    if (!f.name.endsWith(".ts")) {
      cpSync(src, out);
      continue;
    }
    const { code } = esbuild.transformSync(readFileSync(src, "utf8"), {
      loader: "ts",
      format,
      target: "es2024",
      platform: format === "cjs" ? "node" : "browser",
      sourcefile: path.relative(ROOT, src),
      tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true, useDefineForClassFields: false } },
    });
    if (code.trim()) writeFileSync(out.replace(/\.ts$/, ".js"), code);
  }
}
/** The window by itself: what the app shows, and the live demo of the website. */
export function frontend(esbuild: Compiler, to: string) {
  cpSync(path.join(ROOT, "public"), to, { recursive: true });
  folder(esbuild, path.join(ROOT, "src/frontend"), to, "esm");
}
export function everything(esbuild: Compiler) {
  const app = path.join(ROOT, "app");
  rmSync(app, { recursive: true, force: true });
  folder(esbuild, path.join(ROOT, "src/backend"), path.join(app, "backend"), "cjs");
  frontend(esbuild, path.join(app, "frontend"));
  folder(esbuild, path.join(ROOT, "src/tests"), path.join(app, "tests"), "esm");
  for (const [d, type] of [
    ["backend", "commonjs"],
    ["frontend", "module"],
    ["tests", "module"],
  ])
    writeFileSync(path.join(app, d, "package.json"), JSON.stringify({ type }) + "\n");
}

if (process.argv[1] === import.meta.filename) {
  const esbuild = await import("esbuild");
  everything(esbuild);
  if (process.argv.includes("--watch")) {
    let late: NodeJS.Timeout | undefined;
    for (const d of ["src", "public"])
      watch(path.join(ROOT, d), { recursive: true }, () => {
        clearTimeout(late);
        late = setTimeout(() => {
          try {
            everything(esbuild);
            console.log("compiled");
          } catch (e) {
            console.error((e as Error).message);
          }
        }, 120);
      });
  }
}
