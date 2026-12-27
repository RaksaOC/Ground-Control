import { h, live, gc, table, finder, bytes, pct, sure, act, copy, num } from "../lib/core.js";
import { open } from "../shell/wm.js";
import type { DesktopApp } from "../models/ui.js";
import type { Process } from "../../models/live.js";
export default {
  id: "activity",
  name: "Activity",
  icon: "gauge",
  hue: 15,
  w: 900,
  h: 600,
  open(w, args) {
    const own = (p: { ctr: string } | Process) => live.ctr.find((c) => c.id === p.ctr)?.name || (p.ctr ? "container" : ""),
      kill = async (p: Process, force?: boolean) => {
        if (
          await sure(
            `${force ? "Force" : "Ask"} ${p.name} to stop?`,
            own(p) ? "It belongs to " + own(p) + ", which may restart it." : p.cmd.slice(0, 200),
            "Stop",
          )
        )
          act("proc.kill", { pid: p.pid, name: p.name, force }, "Sent");
      };
    const t = table<Process>({
      key: (p) => p.pid,
      sort: [args.by === "mem" ? 2 : 1, -1],
      empty: "Nothing is running",
      cols: [
        { name: "Process", val: (p) => p.name, find: (p) => p.name + p.cmd + own(p) },
        { name: "Processor", r: true, val: (p) => p.cpu, show: (p) => pct(p.cpu), sig: (p) => p.cpu, w: "95px" },
        { name: "Memory", r: true, val: (p) => p.mem, show: (p) => bytes(p.mem), sig: (p) => p.mem, w: "90px" },
        { name: "Part of", val: own, w: "190px" },
        { name: "User", val: (p) => p.user, w: "90px" },
        { name: "Number", r: true, val: (p) => p.pid, w: "80px" },
        { name: "Command", val: (p) => p.cmd, cls: "mono" },
      ],
      menu: (p) => [
        own(p) && { label: "Show its container", icon: "box", run: () => open("containers", { name: own(p) }) },
        { label: "Copy its command", icon: "copy", run: () => copy(p.cmd) },
        "-",
        { label: "Stop", icon: "stop", run: () => kill(p) },
        { label: "Force stop", icon: "power", bad: true, run: () => kill(p, true) },
      ],
    });
    const foot = h("div", { class: "bari mut", style: { "border-bottom": 0, "border-top": "1px solid var(--nb)" } });
    w.tools.append(finder((v) => t.find(v)));
    w.body.append(t.el, foot);
    w.on("procs", (m) => {
      t.set(m.list);
      const x = live.tick;
      foot.textContent =
        `${num(m.n)} processes${m.zombies ? `, ${num(m.zombies)} of them finished but never cleaned up` + (m.zby?.length ? " by " + m.zby.map(([n, c]) => `${own({ ctr: n }) || n} (${num(c)})`).join(", ") : "") : ""}` +
        (x ? `  ·  load ${x.load.join("  ")}  ·  ${pct(x.io)} waiting on disk` : "");
    });
    gc.watch({ procs: true });
    const conn = () => {
      if (["off", "none"].includes(live.conn.state) && !live.past) t.fail(live.conn.error, null);
      else if (!t.rows.length) t.wait();
      if (live.conn.state !== "on") foot.textContent = "";
    };
    conn();
    w.on("conn", (c) => {
      conn();
      if (c.state === "on") gc.watch({ procs: true });
    });
    w.onClose(() => gc.watch({ procs: false }));
  },
} satisfies DesktopApp;
