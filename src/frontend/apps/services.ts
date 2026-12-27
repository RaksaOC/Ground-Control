import { h, gc, fill, btn, table, finder, tabs, act, sure, pill, oops, dialog, toast } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { textarea } from "./files.js";
import { skel, load as loading } from "../lib/states.js";
import type { DesktopApp } from "../models/ui.js";
import type { Unit } from "../../models/ops.js";
export default {
  id: "services",
  needs: "systemd",
  name: "Services",
  icon: "gear",
  hue: 305,
  w: 960,
  h: 620,
  open(w, args) {
    const T = ["Services", "Timers", "Cron"];
    let kind = "service";
    const st = (u: Unit): [string, string] =>
      u.active === "failed"
        ? ["bad", "Failed"]
        : u.active === "active"
          ? ["ok", u.sub === "exited" ? "Done" : u.sub === "waiting" ? "Waiting" : "Running"]
          : u.active === "activating"
            ? ["warn", "Starting"]
            : ["off", "Stopped"];
    const A = async (u: Unit, a: string, ask1?: string) => {
      if (ask1 && !(await sure(ask1 + " " + u.unit + "?", u.description, ask1))) return;
      if (await act("units.act", { unit: u.unit, act: a }, "Done")) load();
    };
    const t = table<Unit>({
      key: (u) => u.unit,
      sort: [1, 1],
      empty: () => [kind === "timer" ? "No timers" : "No services"],
      open: (u) => {
        const b = h("div");
        dialog(u.unit, b, [{ label: "Close" }], { wide: true });
        loading(
          b,
          () => skel.text(10),
          () => gc.op("units.status", { unit: u.unit }),
          (x) => fill(b, h("pre", { class: "out" }, x)),
        );
      },
      cols: [
        { name: "Name", val: (u) => u.unit.replace(/\.(service|timer)$/, ""), find: (u) => u.unit + u.description },
        {
          name: "State",
          val: (u) => ({ Failed: 0, Starting: 1, Running: 2, Waiting: 3, Done: 4, Stopped: 5 })[st(u)[1]],
          show: (u) => pill(st(u)),
          w: "110px",
        },
        { name: "At startup", val: (u) => ({ enabled: "On", disabled: "Off", static: "When needed" })[u.boot] || u.boot || "", w: "110px" },
        { name: "What it does", val: (u) => u.description },
      ],
      menu: (u) => [
        { label: "Logs", icon: "logs", run: () => open("logs", { unit: u.unit }) },
        "-",
        u.active === "active"
          ? { label: "Restart", icon: "redo", disabled: u.locked, run: () => A(u, "restart", "Restart") }
          : { label: "Start", icon: "play", run: () => A(u, "start") },
        u.active === "active" && { label: "Stop", icon: "stop", disabled: u.locked, run: () => A(u, "stop", "Stop") },
        u.boot === "enabled"
          ? { label: "Don't run at startup", icon: "power", disabled: u.locked, run: () => A(u, "disable", "Turn off") }
          : u.boot === "disabled" && { label: "Run at startup", icon: "power", disabled: u.locked, run: () => A(u, "enable") },
        u.locked && { head: "Locked: stopping it could shut you out" },
      ],
    });
    let n = 0;
    const load = async () => {
        const k = ++n;
        if (!t.rows.length) t.wait();
        try {
          const l = await gc.op("units.list", { type: kind });
          if (k === n) t.set(l);
        } catch (e) {
          if (k !== n) return;
          if (t.rows.length) oops(e);
          else t.fail(e, load);
        }
      },
      f = finder((v) => t.find(v));
    const cron = () =>
      loading(
        w.body,
        () => skel.text(12),
        () => gc.op("cron.read"),
        (r) => {
          let text = r.mine;
          const ed = textarea(text, () => {
              s.disabled = ed.value === text;
            }),
            s = btn(
              "Save",
              async () => {
                const v = ed.value,
                  bad = v.split("\n").findIndex((l) => l.trim() && !/^\s*(#|[A-Za-z_]+\s*=|@\w+\s+\S|(\S+\s+){5}\S)/.test(l));
                if (bad >= 0) return toast(`Line ${bad + 1} doesn't look like a job.`, "bad");
                if (await act("cron.write", { text: v }, "Saved. The old one is kept in ~/.ground-control-backups", s)) {
                  text = v;
                  s.disabled = true;
                }
              },
              { kind: "primary", disabled: true },
            );
          w.guard = async () => ed.value === text || !!(await sure("Leave without saving?", "Your changes to cron will be lost.", "Leave"));
          ed.el.style.flex = "1 1 55%";
          fill(
            w.body,
            h(
              "div",
              { class: "bari" },
              h("b", "Your jobs"),
              h("span", { class: "mut mono" }, "minute hour day month weekday command"),
              h("span", { class: "sp" }),
              s,
            ),
            ed.el,
            r.system && [
              h(
                "div",
                { class: "bari", style: { "border-top": "1px solid var(--nb)" } },
                h("b", "The system's jobs"),
                h("span", { class: "mut" }, "Read only"),
              ),
              h("pre", { class: "pre code", style: { flex: "1 1 30%" } }, r.system),
            ],
          );
        },
        { stale: () => !f.hidden },
      );
    const show = async (i: number) => {
        if (w.guard && !(await w.guard())) return;
        w.guard = null;
        f.hidden = i === 2;
        if (i === 2) return cron();
        kind = i ? "timer" : "service";
        fill(w.body, t.el);
        t.wait();
        load();
      },
      seg = tabs(T, show, Math.max(0, T.indexOf(args.tab!)));
    w.tools.append(
      seg,
      f,
      btn("", () => (f.hidden ? cron() : load()), { icon: "redo", name: "Refresh" }),
    );
    w.reuse = (a) => {
      if (a.tab) seg.set(T.indexOf(a.tab));
      if (a.q) {
        seg.set(0);
        f.input.value = a.q;
        t.find(a.q);
      }
    };
    show(Math.max(0, T.indexOf(args.tab!)));
    if (args.q) w.reuse(args);
  },
} satisfies DesktopApp;
