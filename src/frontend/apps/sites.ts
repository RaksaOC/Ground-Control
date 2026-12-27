import { h, live, gc, btn, table, finder, ctr, pill, copy } from "../lib/core.js";
import { open } from "../shell/wm.js";
import type { DesktopApp } from "../models/ui.js";
import type { SiteCheck } from "../../models/ops.js";
const seen = new Map();
/** A web address: its container and how the last check went. */
interface Site {
  host: string;
  c: string;
  s?: SiteCheck;
}
export default {
  id: "sites",
  needs: "docker",
  name: "Websites",
  icon: "globe",
  hue: 175,
  w: 940,
  h: 580,
  open(w) {
    const days = (s: Partial<SiteCheck>) => (s.until ? Math.floor((s.until - Date.now()) / 864e5) : null),
      st = (r: Site): [string, string] => {
        const s = r.s;
        return !s
          ? ["off", "Checking"]
          : s.error
            ? ["bad", "No answer"]
            : s.code! >= 500
              ? ["bad", "Error " + s.code]
              : s.code! >= 400
                ? ["warn", "Answers " + s.code]
                : s.code! >= 300
                  ? ["ok", "Forwards"]
                  : ["ok", "Online"];
      };
    const t = table<Site>({
      src: "ctr",
      w,
      key: (r) => r.host,
      sort: [0, 1],
      empty: [
        "No websites yet",
        { text: "An app with a web address in its compose file shows up here.", go: ["New app", () => open("newapp")] },
      ],
      open: (r) => gc.open("https://" + r.host),
      cols: [
        { name: "Address", val: (r) => r.host, find: (r) => r.host + r.c },
        {
          name: "State",
          val: (r) => st(r)[1],
          show: (r) => {
            const p = pill(st(r));
            if (r.s?.error || r.s?.to) p.title = r.s.error || "To " + r.s.to;
            return p;
          },
          sig: (r) => st(r)[1] + (r.s?.error || r.s?.to),
          w: "130px",
        },
        {
          name: "Speed",
          r: true,
          val: (r) => r.s?.ms ?? 1e9,
          show: (r) => (r.s && !r.s.error ? (r.s.ms / 1000).toFixed(1) + " s" : ""),
          sig: (r) => r.s?.ms,
          w: "80px",
        },
        {
          name: "Certificate",
          val: (r) => days(r.s || {}) ?? -1,
          sig: (r) => days(r.s || {}) + "" + r.s?.trusted,
          show: (r) => {
            const d = r.s && days(r.s);
            return d == null
              ? ""
              : h("span", { class: !r.s!.trusted ? "bad-t" : d < 14 ? "warn-t" : "" }, !r.s!.trusted ? "Not trusted" : d + " days left");
          },
          w: "130px",
        },
        { name: "Container", val: (r) => r.c },
      ],
      menu: (r) => [
        { label: "Open", icon: "globe", run: () => gc.open("https://" + r.host) },
        { label: "Check again", icon: "redo", run: () => check([r.host]) },
        { label: "Copy the address", icon: "copy", run: () => copy("https://" + r.host) },
        "-",
        { label: "Show its container", icon: "box", run: () => open("containers", { name: r.c }) },
        { label: "Logs", icon: "logs", run: () => open("logs", { container: r.c }) },
      ],
    });
    const hosts = () => {
        const m = new Map<string, string>();
        for (const c of live.ctr) for (const s of ctr.sites(c)) if (!m.has(s) && !s.includes("*")) m.set(s, c.name);
        return m;
      },
      draw = () => t.set([...hosts()].map(([host, c]) => ({ host, c, s: seen.get(host) })));
    let run = 0;
    async function check(l: string[]) {
      l.forEach((x) => seen.delete(x));
      draw();
      const q = [...l],
        n = async () => {
          let x;
          while ((x = q.shift()) && !gone) {
            try {
              seen.set(x, await gc.op("sites.check", { host: x }));
            } catch (e) {
              seen.set(x, { host: x, error: (e as Error).message });
            }
            draw();
          }
        };
      run++;
      await Promise.all([n(), n(), n()]);
      run--;
    }
    let gone = false;
    w.onClose(() => (gone = true));
    w.tools.append(
      finder((v) => t.find(v)),
      btn("Check all", () => check([...hosts().keys()]), { icon: "redo" }),
    );
    w.body.append(t.el);
    const first = () => {
      const n = [...hosts().keys()].filter((x) => !seen.has(x));
      draw();
      if (n.length && !run) check(n);
    };
    w.on("ctr", first);
    first();
  },
} satisfies DesktopApp;
