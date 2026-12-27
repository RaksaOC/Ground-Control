// Copies the look from Spacebar (only the theme values, not its page styles) plus fonts and the terminal, so the app needs no internet.
//   node scripts/assets.mts [path to Spacebar's public folder]
import { copyFileSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
const from = process.argv[2] || "../spacebar/public",
  N = "node_modules/";
if (existsSync(from + "/themes.css")) {
  const rule = /^(:root\[data-look="[a-z-]+"\](\[data-theme="dark"\])?)\{(--[^{}]*)\}$/;
  const css = readFileSync(from + "/themes.css", "utf8")
    .split("\n")
    .filter(
      (l) =>
        rule.test(l) &&
        l
          .replace(rule, "$3")
          .split(/;(?![^(]*\))/)
          .every((d) => !d || /^(--|color-scheme)/.test(d)),
    );
  writeFileSync("public/themes.css", "/* Theme values from Spacebar. Made by scripts/assets.mts, don't edit. */\n" + css.join("\n") + "\n");
  const js = readFileSync(from + "/themes.js", "utf8"),
    a = js.indexOf("LOOKS=") + 6;
  let d = 0,
    i = a;
  do {
    if (js[i] === "[") d++;
    if (js[i] === "]") d--;
    i++;
  } while (d);
  writeFileSync(
    "src/frontend/lib/looks.ts",
    "// Theme names from Spacebar. Made by scripts/assets.mts, don't edit.\nexport default " +
      JSON.stringify(
        JSON.parse(js.slice(a, i)).map(({ id, name, sw }: { id: string; name: string; sw: unknown }) => ({ id, name, sw })),
        null,
        1,
      ) +
      ";\n",
  );
  console.log(css.length, "theme rules");
}
mkdirSync("public/vendor", { recursive: true });
for (const [a, b] of [
  ["xterm/lib/xterm.mjs"],
  ["xterm/css/xterm.css"],
  ["addon-fit/lib/addon-fit.mjs"],
  ["addon-search/lib/addon-search.mjs"],
  ["addon-web-links/lib/addon-web-links.mjs"],
])
  copyFileSync(N + "@xterm/" + a, "public/vendor/" + a.split("/").pop());
/** Its file, its name and its weights. */
type Font = [file: string, name: string, weight: string | number];
const V = (f: string /*§*/, n: string /*§*/): Font => [`@fontsource-variable/${f}/files/${f}-latin-wght-normal.woff2`, n, "100 900"],
  F = (f: string /*§*/, n: string /*§*/, w: number /*§*/): Font => [`@fontsource/${f}/files/${f}-latin-${w}-normal.woff2`, n, w];
writeFileSync(
  "public/fonts.css",
  [
    V("inter", "Inter"),
    V("jetbrains-mono", "JetBrains Mono"),
    V("space-grotesk", "Space Grotesk"),
    V("geist", "Geist"),
    V("figtree", "Figtree"),
    V("sofia-sans", "Sofia Sans"),
    F("ibm-plex-mono", "IBM Plex Mono", 400),
    F("ibm-plex-mono", "IBM Plex Mono", 600),
    F("im-fell-english", "IM Fell English", 400),
    F("cormorant-garamond", "Cormorant Garamond", 600),
    F("anton", "Anton", 400),
  ]
    .map(([p, n, w]) => {
      const f = p.split("/").pop();
      copyFileSync(N + p, "public/fonts/" + f);
      return `@font-face{font-family:"${n}";src:url(fonts/${f}) format("woff2");font-weight:${w};font-display:block}`;
    })
    .join("\n") + "\n",
);
