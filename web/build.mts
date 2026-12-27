/* Puts the page together in ../site: the bundle, the files in public/, the app's own fonts and pictures, and the app itself (compiled from ../src/frontend) as the live demo. */
import * as esbuild from 'esbuild';
import type { BuildOptions } from 'esbuild';
import { frontend } from '../scripts/compile.mts';
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)),
  at = (...p: string[]) => path.join(here, ...p),
  out = at('../site'),
  watch = process.argv.includes('--watch');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(at('public'), out, { recursive: true });
mkdirSync(path.join(out, 'assets/fonts'), { recursive: true });
for (const f of ['archivo.woff2', 'Archivo-OFL.txt', 'jetbrains-mono-latin-wght-normal.woff2', 'inter-latin-wght-normal.woff2'])
  cpSync(at('../public/fonts', f), path.join(out, 'assets/fonts', f));
cpSync(at('../docs/images'), path.join(out, 'assets/shots'), { recursive: true });
frontend(esbuild, path.join(out, 'demo'));
/* the name on the loading screen, as shapes: it is there before any font */
const G: Record<string, [width: number, outline: string]> = JSON.parse(readFileSync(at('src/content/glyphs.json'), 'utf8')).g;
let li = 0;
const name = ['GROUND', 'CONTROL']
  .map(
    (w) =>
      `<p aria-hidden="true">${[...w].map((c) => `<u style="--i:${li++};flex:${G[c][0]}"><svg viewBox="0 -.7 ${G[c][0]} .712"><path transform="scale(1 -1)" d="${G[c][1]}"/></svg></u>`).join('')}</p>`,
  )
  .join('');
writeFileSync(
  path.join(out, 'index.html'),
  readFileSync(at('public/index.html'), 'utf8')
    .replace('{{boot}}', () => name)
    .replaceAll('{{version}}', JSON.parse(readFileSync(at('../package.json'), 'utf8')).version),
);
await esbuild.build({ entryPoints: [at('src/boot.ts')], bundle: true, minify: true, format: 'iife', target: 'es2018', outdir: out });
const o: BuildOptions = {
  entryPoints: [at('src/main.ts'), at('src/style.css')],
  bundle: true,
  minify: !watch,
  format: 'esm',
  target: 'es2022',
  outdir: out,
  external: ['/assets/*'],
  loader: { '.json': 'json' },
  logLevel: 'info',
};
watch ? await (await esbuild.context(o)).watch() : await esbuild.build(o);
