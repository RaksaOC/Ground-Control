import { h, live, gc, fill, btn, pill, ctr, table, finder, act, sure, bytes, pct, tabs, menu, when, chart } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { skel, load } from "../lib/states.js";
import type { DesktopApp, Chart, MenuEntry } from "../models/ui.js";
import type { Container, Usage } from "../../models/live.js";
export const actions = (c: Container): MenuEntry[] => {
  const run = async (a: string, done: string) => {
    if (["stop", "restart", "kill", "rm", "pause"].includes(a) && ctr.key(c)) {
      if (
        !(await sure(
          `${a === "restart" ? "Restart" : "Stop"} ${c.name}?`,
          "This carries every website on the server. They all go offline" + (a === "restart" ? " for a moment." : "."),
          a === "restart" ? "Restart" : "Stop",
          { type: a === "restart" ? undefined : "stop" },
        ))
      )
        return;
    } else if (
      a === "stop" &&
      !(await sure("Stop " + c.name + "?", ctr.sites(c)[0] ? ctr.sites(c)[0] + " goes offline until you start it again." : "", "Stop"))
    )
      return;
    else if (a === "kill" && !(await sure("Force " + c.name + " to stop?", "It gets no chance to save its work.", "Force stop"))) return;
    else if (a === "rm" && !(await sure("Remove " + c.name + "?", "The container is deleted. Its volumes and image stay.", "Remove")))
      return;
    act("container.act", { id: c.name, act: a }, c.name + " " + done);
  };
  const on = c.state === "running";
  return [
    on || c.state === "paused"
      ? { label: "Restart", icon: "redo", run: () => run("restart", "restarted") }
      : { label: "Start", icon: "play", run: () => run("start", "started") },
    on && { label: "Stop", icon: "stop", run: () => run("stop", "stopped") },
    on && { label: "Pause", icon: "pause", run: () => run("pause", "paused") },
    c.state === "paused" && { label: "Continue", icon: "play", run: () => run("unpause", "continues") },
    "-",
    { label: "Logs", icon: "logs", run: () => open("logs", { container: c.name }) },
    on && { label: "Shell", icon: "term", run: () => open("terminal", { container: c.name }, true) },
    ...ctr
      .sites(c)
      .slice(0, 3)
      .map((s) => ({ label: s, icon: "globe", run: () => gc.open("https://" + s) })),
    c.dir && { label: "Open its folder", icon: "folder", run: () => open("files", { path: c.dir }) },
    "-",
    on
      ? { label: "Force stop", icon: "power", bad: true, run: () => run("kill", "was stopped") }
      : { label: "Remove", icon: "trash", bad: true, run: () => run("rm", "removed") },
  ];
};
/** What one container used at a moment. */
interface UsageAt {
  at: number;
  v: Usage;
}
export default {
  id: "containers",
  needs: "docker",
  name: "Containers",
  icon: "box",
  hue: 215,
  w: 1020,
  h: 640,
  open(w, args) {
    let only = 0,
      cur: string | null = null;
    const u = (c: Container, i: number) => live.tick?.ctr[c.id]?.[i] ?? -1;
    const t = table<Container>({
      src: "ctr",
      w,
      key: (c) => c.id,
      sort: [0, 1],
      open: (c) => show(c.name),
      menu: actions,
      empty: () =>
        only && live.ctr.length
          ? [only === 1 ? "Nothing is running" : "No problems", { small: true }]
          : ["No containers yet", { text: "They show up here as soon as Docker has one." }],
      cols: [
        { name: "Name", val: (c) => c.name, find: (c) => c.name + " " + c.image + " " + ctr.sites(c).join(" ") },
        { name: "State", val: (c) => ctr.state(c)[1], show: (c) => pill(ctr.state(c)), w: "120px" },
        { name: "Processor", r: true, val: (c) => u(c, 0), show: (c) => (u(c, 0) < 0 ? "" : pct(u(c, 0))), sig: (c) => u(c, 0), w: "92px" },
        { name: "Memory", r: true, val: (c) => u(c, 1), show: (c) => (u(c, 1) < 0 ? "" : bytes(u(c, 1))), sig: (c) => u(c, 1), w: "88px" },
        { name: "Version", val: (c) => ctr.tag(c.image), cls: "mono", w: "110px" },
        { name: "Status", val: (c) => c.status },
      ],
    });
    const f = finder((v) => t.find(v)),
      seg = tabs(["All", "Running", "Problems"], (i) => {
        only = i;
        upd();
      });
    w.tools.append(seg, f);
    const upd = () => {
      t.set(
        live.ctr.filter(
          (c) =>
            !only ||
            (only === 1 ? c.state === "running" : ctr.sick(c) || c.state === "gone" || c.state === "restarting" || c.state === "exited"),
        ),
      );
      if (cur) head();
    };
    const back = () => {
      cur = null;
      seg.hidden = f.hidden = false;
      w.setTitle("Containers");
      fill(w.body, t.el);
    };
    let hd: HTMLDivElement, ch: Chart<UsageAt>[];
    const head = () => {
      const c = live.ctr.find((x) => x.name === cur);
      if (!c) return back();
      fill(
        hd,
        btn("", back, { icon: "left", name: "All containers" }),
        pill(ctr.state(c)),
        h("span", { class: "mut" }, c.status),
        h("span", { class: "sp" }),
        btn("Logs", () => open("logs", { container: c.name }), { icon: "logs" }),
        c.state === "running" && btn("Shell", () => open("terminal", { container: c.name }), { icon: "term" }),
        btn("", (e) => menu(e.currentTarget, actions(c)), { icon: "dots", name: "More" }),
      );
      const d = live.hist.filter((x) => x.ctr[c.id]).map((x) => ({ at: x.at, v: x.ctr[c.id] }));
      ch.forEach((k) => k.set(d));
    };
    async function show(name: string) {
      cur = name;
      seg.hidden = f.hidden = true;
      w.setTitle(name);
      hd = h("div", { class: "bari" });
      ch = [
        chart<UsageAt>({ title: "Processor", series: [{ name: "Processor", get: (x) => x.v[0] }], fmt: pct, height: 80 }),
        chart<UsageAt>({ title: "Memory", series: [{ name: "Memory", get: (x) => x.v[1] }], fmt: bytes, height: 80 }),
      ];
      const info = h("div");
      fill(
        w.body,
        hd,
        h(
          "div",
          { class: "pad" },
          h(
            "div",
            { class: "grid", style: { "margin-bottom": "12px" } },
            ch.map((c) => c.el),
          ),
          info,
        ),
      );
      head();
      if (!cur) return;
      load(
        info,
        () => [skel.kv(6), h("div", { style: { height: "14px" } }), skel.kv(4)],
        () => gc.op("container.inspect", { id: name }),
        (i) => {
          const kv = (l: ((string | undefined)[] | (string | boolean)[])[] | (string | HTMLButtonElement)[][]) =>
              h(
                "dl",
                { class: "kv card" },
                l.filter((x) => x[1]).map(([a, b]) => [h("dt", a), h("dd", { class: "mono" }, b)]),
              ),
            c = live.ctr.find((x) => x.name === name),
            log = i.State.Health?.Log?.at(-1);
          fill(
            info,
            kv([
              ["Image", i.Config.Image],
              ["Started", i.State.StartedAt > "0002" && when(Date.parse(i.State.StartedAt))],
              ["Restarts", String(i.RestartCount) + "  (" + (i.HostConfig.RestartPolicy?.Name || "no") + ")"],
              ["Command", [i.Path, ...i.Args].join(" ").slice(0, 400)],
              ["Memory limit", i.HostConfig.Memory ? bytes(i.HostConfig.Memory) : "None"],
              [
                "Networks",
                Object.entries(i.NetworkSettings.Networks || {})
                  .map(([n, v]) => n + " " + v.IPAddress)
                  .join(", "),
              ],
              ["Ports", c?.ports.join(", ")],
            ]),
            log &&
              log.ExitCode !== 0 && [
                h("h4", { class: "sec bad-t" }, `Health check failing, ${i.State.Health!.FailingStreak} in a row`),
                h(
                  "pre",
                  { class: "out", style: { height: "auto", "max-height": "160px" } },
                  [(i.Config.Healthcheck?.Test || []).slice(1).join(" "), log.Output.trim()].join("\n"),
                ),
              ],
            i.Mounts.length > 0 && [
              h("h4", { class: "sec" }, "Folders and volumes"),
              kv(i.Mounts.map((m) => [m.Destination, (m.Name || m.Source) + (m.RW ? "" : "  (read only)")])),
            ],
            h("h4", { class: "sec" }, "Settings"),
            kv(
              (i.Config.Env || []).map((e) => {
                const n = e.indexOf("="),
                  k = e.slice(0, n),
                  v = e.slice(n + 1),
                  hide = /pass|secret|key|token|auth|dsn|cred|_url|_uri/i.test(k) || /:\/\/[^/]*:[^/]*@/.test(v);
                return [
                  k,
                  hide && v
                    ? h(
                        "button",
                        {
                          class: "lnk",
                          onclick: (x) => {
                            x.currentTarget.replaceWith(v);
                          },
                        },
                        "Show",
                      )
                    : v || " ",
                ];
              }),
            ),
          );
        },
        { stale: () => cur !== name },
      );
    }
    w.keys = { "cmd+[": () => (cur ? back() : "skip") };
    w.reuse = (a) => a.name && show(a.name);
    w.body.append(t.el);
    w.on("ctr", upd);
    w.on("tick", upd);
    upd();
    if (args.name) show(args.name);
  },
} satisfies DesktopApp;
