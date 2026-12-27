// Writes every file that shows the logo, from src/frontend/lib/logo.ts.   node scripts/logo.mts
// The pictures (.png) are drawn by Chrome; it needs playwright-core (PLAYWRIGHT=its folder), like web/film.mts.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { LOGO, SMALL } from "../src/frontend/lib/logo.ts";
const at = (p: string /*§*/) => path.join(import.meta.dirname, "..", p!),
  save = (p: string /*§*/, s: string /*§*/) => writeFileSync(at(p), s + "\n");
const draw = (l: { dish: string; racks: string[]; pointer: string } /*§*/, c: string /*§*/, a: string /*§*/) =>
    `<path d="${l.dish}${l.racks.join("")}" fill="${c}"/><path d="${l.pointer}" fill="${a}"/>`,
  svg = (l: { dish: string; racks: string[]; pointer: string } /*§*/, c: string /*§*/, a: string /*§*/, box = "0 0 100 100") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${draw(l, c, a)}</svg>`;
const icon = (
  l: { dish: string; racks: string[]; pointer: string } /*§*/,
  x: number /*§*/,
  y: number /*§*/,
  k: number /*§*/,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><clipPath id="c"><rect x="100" y="100" width="824" height="824" rx="186"/></clipPath>
<radialGradient id="a" cx=".5" cy="1.12" r=".95"><stop offset=".18" stop-color="#fff3dc"/><stop offset=".34" stop-color="#ffb020"/><stop offset=".56" stop-color="#ff5a1f"/><stop offset=".78" stop-color="#a5220f"/><stop offset="1" stop-color="#0d0e13"/></radialGradient>
<radialGradient id="b" cx=".92" cy=".04" r=".62"><stop offset="0" stop-color="#2999f0" stop-opacity=".85"/><stop offset="1" stop-color="#2999f0" stop-opacity="0"/></radialGradient><linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/></linearGradient></defs>
<g clip-path="url(#c)"><rect x="100" y="100" width="824" height="824" fill="url(#a)"/><rect x="100" y="100" width="824" height="824" fill="url(#b)"/><circle cx="512" cy="1580" r="786" fill="#fff3dc"/><circle cx="512" cy="1586" r="782" fill="#0b0c0d"/></g>
<g transform="translate(${x} ${y}) scale(${k})">${draw(l, "#fffaf2", "#ffb020")}</g><rect x="103" y="103" width="818" height="818" rx="183" fill="none" stroke="url(#e)" stroke-width="6"/></svg>`;
const big = icon(LOGO, 252, 196, 5.2);
for (const p of ["build/icon.svg", "web/public/assets/icon.svg"]) save(p, big);
for (const p of ["docs/mark.svg", "public/mark.svg", "web/public/assets/mark.svg"]) save(p, svg(LOGO, "#0b0c0d", "#ff5a1f"));
save("docs/mark-light.svg", svg(LOGO, "#ffe7c4", "#ff5a1f"));
const tray = svg(SMALL, "#000", "#000", "-6.25 -6.25 112.5 112.5");
save("build/tray.svg", tray); // 18 by 18 in the Mac's menu bar, on whole pixels
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright-core"),
  b = await chromium.launch({ channel: "chrome" });
for (const [s, n, ...to] of [
  [big, 1024, "build/icon.png"],
  [big, 256, "public/icon-256.png", "web/public/assets/icon-256.png"],
  [tray, 18, "public/tray.png"],
  [tray, 36, "public/tray@2x.png"],
] as [string, number, string, string?][]) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${s}`);
  const png = await p.screenshot({ omitBackground: true });
  for (const f of to) writeFileSync(at(f!), png);
}
await b.close();
