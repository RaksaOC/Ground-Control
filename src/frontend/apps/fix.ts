import { h, live, act, fill, icon, btn, ctr, sure, when } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { troubles, diagnose, nice, list, get, up } from "../services/brain.js";
import { skel, away, waits } from "../lib/states.js";
import type { DesktopApp } from "../models/ui.js";
import type { Container } from "../../models/live.js";
import type { Diagnosis, Fix, Trouble } from "../services/brain.js";
/* One problem: what it is, what to do, and proof that it worked. */
const WAIT = 150e3,
  HOLD = 10e3; // how long apps get to recover, and how long it must stay well to count
const good = (c: Container | undefined) => up(c) && !ctr.sick(c!) && !/health: starting/.test(c!.status);
const say = (c: Container | undefined) =>
  !c
    ? "Gone"
    : good(c)
      ? /\(healthy\)/.test(c.status)
        ? "Healthy"
        : "Running"
      : up(c)
        ? ctr.sick(c)
          ? "Not healthy yet"
          : "Checking its health"
        : c.state === "restarting"
          ? "Restarting"
          : "Waiting to start";

/** A fix that was tried, and how it is going. */
interface Attempt {
  busy?: boolean;
  of?: Diagnosis | null;
  was?: Trouble | null;
  names?: string[];
  first?: string;
  t0?: number;
  well?: number;
  late?: boolean;
  sig?: string;
  done?: boolean;
}

export default {
  id: "fix",
  name: "Problem",
  icon: "wrench",
  hue: 25,
  w: 560,
  h: 560,
  same: () => true,
  open(w, args) {
    let id = args.id || "",
      cur: Trouble | null | undefined = null,
      d: Diagnosis | null = null,
      run: Attempt | null = null,
      seq = 0,
      sig = "";
    const body = h("div", { class: "pad fx" }),
      foot = h("div", { class: "fx-foot" });
    w.body.append(body, foot);
    /* An app that's only broken because of something else shows that something else. */
    const find = (): Trouble | "" | false | undefined => {
      const l = troubles(),
        n = id.startsWith("ctr:") && id.slice(4);
      return !id ? l[0] : l.find((x) => x.id === id) || (n && l.find((x) => x.hit?.includes(n)));
    };
    const head = (k: string, t: string, s?: string | false) =>
      h(
        "header",
        { class: "fx-h" },
        k === "spin" ? h("i", { class: "spin" }) : h("i", { class: "dot " + k }),
        h("div", h("h3", t), s && h("small", { class: "mut" }, s)),
      );
    const chips = (names: string[]) =>
      h(
        "div",
        { class: "chips" },
        names.map((n) => {
          const c = get(n),
            [k, t] = c ? ctr.state(c) : ["off", "Gone"];
          return h(
            "button",
            { class: "chip", title: n, onclick: () => open("containers", { name: n }) },
            h("i", { class: "dot " + k }),
            nice(n),
            h("small", t),
          );
        }),
      );
    const ends = (...b: (HTMLSpanElement | string | undefined)[]) => {
      fill(foot, b);
      foot.hidden = !b.flat().some(Boolean);
    };
    const askIt = () =>
        btn(
          "Ask about this",
          () =>
            open("ask", {
              q: `${cur!.text}${id.startsWith("ctr:") ? ` (container ${id.slice(4)})` : ""}. Why did this happen, and how do I keep it from happening again?`,
              send: true,
            }),
          { icon: "spark" },
        ),
      logs = () =>
        (d?.logs || d?.unit) && btn("Logs", () => open("logs", d!.logs ? { container: d!.logs } : { unit: d!.unit }), { icon: "logs" });
    let hits: { names: string[]; el: HTMLElement } | null = null;
    const live_ = () => {
      if (hits) {
        const n = chips(hits.names);
        hits.el.replaceWith(n);
        hits.el = n;
      }
    };

    async function load() {
      const n = ++seq;
      run = d = hits = null;
      cur = find() as Trouble | undefined;
      if (cur) id = cur.id;
      sig = key(cur);
      w.args = id ? { id } : {};
      if (!live.ctr.length) {
        sig = "?";
        const st = waits("ctr");
        fill(
          body,
          st === "away"
            ? away()
            : st === "wait"
              ? [skel.bar("56%", 18), h("div", { style: { height: "14px" } }), skel.rows(3)]
              : head("ok", "Nothing needs attention"),
        );
        return ends();
      }
      if (!cur) {
        fill(
          body,
          head("ok", id ? "This isn't a problem anymore" : "Nothing needs attention"),
          live.past && h("p", `At ${when(live.past * 1000)} it was fine.`),
        );
        return ends(
          h("span", { class: "sp" }),
          btn("Done", () => w.close(), { kind: "primary" }),
        );
      }
      const breaks = (l: string[] | undefined) =>
        l?.length! > 0 && [h("h4", { class: "sec" }, "What it breaks"), (hits = { names: l!, el: chips(l!) }).el];
      if (live.past) {
        fill(
          body,
          head(cur.level, cur.text, cur.sub && !cur.hit?.length ? cur.sub : ""),
          h("p", `This is how it was at ${when(live.past * 1000)}. Go back to now to see if it still needs fixing.`),
          breaks(cur.hit),
        );
        return ends(
          h("span", { class: "sp" }),
          btn("Back to now", () => live.fire("leave"), { kind: "primary" }),
        );
      }
      fill(
        body,
        head(cur.level, cur.text),
        h("div", { class: "row mut" }, h("i", { class: "spin" }), "Looking into it…"),
        skel.rows(2, 16),
        breaks(cur.hit),
      );
      ends(askIt());
      let r;
      try {
        r = await diagnose(id);
      } catch (e) {
        if (n === seq) {
          fill(body, head(cur.level, cur.text), h("p", "Couldn't look into it. " + (e as Error).message));
          ends(askIt(), h("span", { class: "sp" }), btn("Try again", load, { kind: "primary" }));
        }
        return;
      }
      if (n !== seq) return;
      d = r;
      const rows = h(
        "div",
        { class: "fx-l" },
        d.fixes.map((f, i) =>
          h(
            "button",
            { class: "fx-r" + (i ? "" : " first"), onclick: (e) => go(f, e.currentTarget) },
            h("span", h("b", f.label), f.note && h("small", f.note)),
            icon(f.open ? "right" : "play", 16),
          ),
        ),
      );
      fill(
        body,
        head(cur.level, cur.text, d.at ? "Since " + when(d.at) : !cur.hit?.length && cur.sub),
        h("p", { class: "sel" }, d.what),
        rows,
        d.rows && [
          h("h4", { class: "sec" }, d.rows[0]),
          d.rows[1].map(([a, v, c]) =>
            h("button", { class: "nav", onclick: () => open("containers", { name: c }) }, h("span", a), h("small", v), icon("right", 13)),
          ),
        ],
        breaks(cur.hit),
        d.said && h("details", { class: "fx-said" }, h("summary", "What it said last"), h("pre", { class: "out" }, d.said)),
      );
      ends(askIt(), logs());
    }
    const key = (t: Trouble | "" | false | null | undefined) =>
      t ? t.id + t.text + (t.hit || []).join() + !!live.past : "none" + !!live.past;
    async function go(f: Fix, el: EventTarget & HTMLButtonElement) {
      if (f.open) return f.run();
      const all = [...body.querySelectorAll<HTMLInputElement>(".fx-r")],
        n = seq,
        of = d,
        was = cur;
      all.forEach((b) => (b.disabled = true));
      el.classList.add("busy");
      run = { busy: true };
      const ok = await f.run();
      if (n !== seq) return;
      all.forEach((b) => (b.disabled = false));
      el.classList.remove("busy");
      run = null;
      if (ok) watch(of, was);
      else look();
    }

    /* Watches until everything that was broken is well, and stays well. */
    function watch(of: Diagnosis | null, was: Trouble | null | undefined) {
      const first = id.startsWith("ctr:") ? id.slice(4) : of!.names?.[0];
      run = { of, was, names: of!.names || [], first, t0: Date.now(), well: 0, late: false };
      ends(askIt(), logs());
      check(true);
    }
    const well = () => (run!.names!.length ? run!.names!.every((n) => good(get(n))) : !(live.sys?.failed || []).includes(run!.of!.unit!));
    function check(force?: boolean) {
      if (!run || run.busy || run.done) return;
      const now = Date.now(),
        ok = well();
      run.well = ok ? run.well || now : 0;
      const done = ok && now - run.well >= HOLD,
        late = !ok && now - run.t0! > WAIT,
        bad = run.names!.filter((n) => !good(get(n)));
      const s = JSON.stringify([run.names!.map((n) => say(get(n))), ok, done, late]);
      if (s === run.sig && !force) return;
      run.sig = s;
      hits = null;
      const rows = h(
        "div",
        { class: "fx-c" },
        run.names!.map((n) => {
          const c = get(n),
            g = good(c);
          return h(
            "div",
            { class: g ? "ok" : "" },
            g ? icon("check", 15) : late ? icon("warn", 15) : h("i", { class: "spin" }),
            h("span", { title: n }, nice(n)),
            h("small", say(c)),
          );
        }),
      );
      if (done) {
        run.done = true;
        fill(
          body,
          head(
            "ok",
            "Fixed",
            run.names!.length > 1
              ? `${list(run.names!.map(nice))} work again.`
              : run.first
                ? `${nice(run.first)} works again.`
                : "It's running again.",
          ),
          rows,
        );
        return ends(
          h("span", { class: "sp" }),
          btn("Done", () => w.close(), { kind: "primary" }),
        );
      }
      if (!late)
        return fill(
          body,
          head(
            "spin",
            ok ? "Making sure it stays up" : "Waiting for it to recover",
            run.names!.length > 1 ? "Apps check their own health now and then, so this can take a minute or two." : "",
          ),
          rows,
        );
      const self = !run.names!.length || bad.includes(run.first!),
        rest = bad.filter((n) => n !== run!.first && get(n));
      if (self || !rest.length) {
        fill(body, head("bad", "That didn't fix it", "It still has the same problem. What it said last may tell why."), rows);
        return ends(askIt(), logs(), h("span", { class: "sp" }), btn("Look again", load, { kind: "primary" }));
      }
      fill(
        body,
        head("warn", `${nice(run.first!)} works, the rest don't yet`, `${list(rest.map(nice))} may need a restart to connect again.`),
        rows,
      );
      ends(
        askIt(),
        h("span", { class: "sp" }),
        btn("Look again", load),
        btn(rest.length > 1 ? "Restart them" : "Restart it", (e) => again(rest, e.currentTarget), { kind: "primary" }),
      );
    }
    async function again(l: string[], el: EventTarget & HTMLButtonElement) {
      const r = run,
        web = l.some((n) => get(n) && ctr.key(get(n)!));
      if (
        !(await sure(
          `Restart ${list(l.map(nice))}?`,
          web
            ? "This carries every website on the server. They all go offline for a moment."
            : l.length > 1
              ? "They're offline for a moment."
              : "It's offline for a moment.",
          "Restart",
          { kind: web ? "danger" : "primary" },
        )) ||
        run !== r
      )
        return;
      r!.busy = true;
      el.disabled = true;
      el.classList.add("busy");
      for (const n of l) if (run === r) await act("container.act", { id: n, act: "restart" });
      if (run !== r) return;
      r!.busy = false;
      r!.t0 = Date.now();
      r!.well = 0;
      ends(askIt(), logs());
      check(true);
    }
    /* While nothing is being fixed, follow the problem as it changes. */
    const look = () => {
      if (run) return run.busy ? null : check();
      if (key(find()) !== sig) load();
      else live_();
    };
    for (const k of ["ctr", "sys", "map"] as const) w.on(k, look);
    w.on("past", load);
    const beat = setInterval(() => check(), 1000);
    w.onClose(() => {
      seq++;
      run = null;
      clearInterval(beat);
    });
    w.reuse = (a) => {
      if (!a.id || (a.id === id && run && !run.done)) return;
      id = a.id;
      load();
    };
    w.keys = {
      "cmd+r": () => {
        if (!run || run.done) load();
      },
    };
    load();
  },
} satisfies DesktopApp;
