import { h, live, gc, fill, icon, btn, finder, strip } from "../lib/core.js";
import { skel, empty, fail } from "../lib/states.js";
import type { DesktopApp, Win } from "../models/ui.js";
import type { Follows, FollowName } from "../../models/ops.js";
import type { StreamEvent } from "../../models/bridge.js";
/* One live log in an element. Used by the Logs app and by Files. */
export function logView(w: Pick<Win, "onClose">, kind: keyof Follows, args: Follows[FollowName]) {
  const el = h("div", { class: "log" }, skel.log());
  let first = true,
    quiet: number;
  const begin = () => {
    if (first) {
      first = false;
      clearTimeout(quiet);
      fill(el);
    }
  };
  let id: string | null = null,
    dead = false,
    q = "",
    keep = [],
    rest: string | undefined = "",
    paused = false,
    held: string[] = [];
  const early: StreamEvent[] = [];
  const line = (s: string) => {
    const m = /^(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-][\d:]+)?)\s(.*)$/s.exec(s),
      t = m ? m[2] : s,
      d = h(
        "div",
        {
          class: /\b(error|fatal|panic|exception|critical)\b|"level":(50|60)|\s5\d\d\s/i.test(t)
            ? "e"
            : /\bwarn(ing)?\b|"level":40/i.test(t)
              ? "w"
              : null,
        },
        m && h("time", new Date(m[1]).toLocaleTimeString([], { hour12: false })),
      );
    paint(d, t);
    d.t = t;
    return d;
  };
  const paint = (d: Element, t: string) => {
    while (d.lastChild && d.lastChild.nodeName !== "TIME") d.lastChild.remove();
    if (!q) return d.append(t);
    const l = t.toLowerCase();
    let i = 0,
      n;
    while ((n = l.indexOf(q, i)) >= 0) {
      d.append(t.slice(i, n), h("mark", t.slice(n, n + q.length)));
      i = n + q.length;
    }
    d.append(t.slice(i));
  };
  const put = (ls: string[]) => {
    if (ls.length) begin();
    if (paused) {
      held.push(...ls);
      if (held.length > 5000) held = held.slice(-5000);
      return;
    }
    const low = el.scrollHeight - el.scrollTop - el.clientHeight < 60,
      f = document.createDocumentFragment();
    for (const s of ls.slice(-5000)) {
      const d = line(s);
      d.hidden = !!q && !d.t!.toLowerCase().includes(q);
      f.append(d);
    }
    el.append(f);
    while (el.childElementCount > 5000) el.firstChild!.remove();
    if (low) el.scrollTop = 1e9;
  };
  const got = (m: StreamEvent) => {
    if (!id) return early.push(m);
    if (m.id !== id) return;
    if (m.d) {
      const p = (rest + strip(m.d)).split("\n");
      rest = p.pop();
      put(p);
    }
    if (m.end && !dead) {
      if (rest) put([rest]);
      if (first && m.err) {
        begin();
        fill(el, fail(m.err, start));
        return;
      }
      if (first) {
        begin();
        fill(el, empty("Nothing in this log"));
        return;
      }
      el.append(h("div", { class: "mut" }, m.err || "The log ended."));
      el.scrollTop = 1e9;
      id = "-";
    }
  };
  const off = live.on("follow", got),
    stop = () => {
      dead = true;
      off();
      clearTimeout(quiet);
      if (id) gc.unfollow(id);
    };
  w.onClose(stop);
  /* A log that stays silent isn't broken: after a moment it says so and keeps listening. */
  const start = () => {
    id = null;
    rest = "";
    early.length = 0;
    first = true;
    fill(el, skel.log());
    gc.follow(kind, args).then(
      (i) => {
        if (dead) return gc.unfollow(i);
        id = i;
        quiet = setTimeout(() => first && fill(el, empty("Quiet so far", { text: "New lines show up here by themselves." })), 2500);
        early.splice(0).forEach(got);
      },
      (e) => {
        if (!dead) {
          first = false;
          fill(el, fail(e, start));
        }
      },
    );
  };
  start();
  return {
    el,
    stop,
    find(v: string) {
      q = v.trim().toLowerCase();
      for (const d of el.children)
        if ((d as HTMLElement).t != null) {
          (d as HTMLElement).hidden = !!q && !(d as HTMLElement).t!.toLowerCase().includes(q);
          paint(d, (d as HTMLElement).t!);
        }
      el.scrollTop = 1e9;
    },
    pause(v: boolean) {
      paused = v;
      if (!v) put(held.splice(0));
    },
    clear() {
      if (!first) fill(el);
    },
    text: () =>
      [...el.children]
        .filter((d) => !(d as HTMLElement).hidden)
        .map((d) => d.textContent)
        .join("\n"),
  };
}
export default {
  id: "logs",
  name: "Logs",
  icon: "logs",
  hue: 40,
  w: 980,
  h: 620,
  multi: true,
  same: (a, b) => (!b.container && !b.unit) || (a.container === b.container && a.unit === b.unit),
  open(w, args) {
    let v: ReturnType<typeof logView> | null = null,
      wrap = true;
    const f = finder((x) => v?.find(x), "Find in log"),
      pick: HTMLSelectElement = h("select", { "aria-label": "Log", style: { "max-width": "240px" }, onchange: () => load(pick.value) }),
      pb = btn(
        "",
        () => {
          const p = (pb.dataset.p = pb.dataset.p ? "" : "1");
          v?.pause(!!p);
          fill(pb, icon(p ? "play" : "pause", 15));
          pb.title = p ? "Continue" : "Pause";
        },
        { icon: "pause", name: "Pause" },
      );
    w.tools.append(
      pick,
      f,
      pb,
      btn(
        "",
        () => {
          wrap = !wrap;
          v?.el.classList.toggle("nw", !wrap);
        },
        { icon: "back", name: "Wrap long lines" },
      ),
      btn("", () => v && navigator.clipboard.writeText(v.text()), { icon: "copy", name: "Copy what's shown" }),
      btn("", () => v?.clear(), { icon: "trash", name: "Clear the view" }),
    );
    const fillPick = () => {
      const now = pick.value,
        l = live.ctr.map((c) => c.name).sort();
      fill(
        pick,
        h("option", { value: "system" }, "System log"),
        args.unit && h("option", { value: "u:" + args.unit }, args.unit),
        h(
          "optgroup",
          { label: "Containers" },
          l.map((n) => h("option", { value: "c:" + n }, n)),
        ),
      );
      if (now) pick.value = now;
    };
    const load = (k: string) => {
      v?.stop();
      const n = k.slice(2);
      v = k === "system" ? logView(w, "system", {}) : k[0] === "u" ? logView(w, "unit", { unit: n }) : logView(w, "container", { id: n });
      v.el.classList.toggle("nw", !wrap);
      if (f.input.value) v.find(f.input.value);
      pb.dataset.p = "";
      fill(pb, icon("pause", 15));
      w.args = k[0] === "c" ? { container: n } : k[0] === "u" ? { unit: n } : {};
      w.setTitle(k === "system" ? "System log" : n);
      fill(w.body, v.el);
    };
    fillPick();
    let sig = "";
    w.on("ctr", () => {
      const s = live.ctr.map((c) => c.name).join();
      if (s !== sig) {
        sig = s;
        fillPick();
      }
    });
    const k = args.container ? "c:" + args.container : args.unit ? "u:" + args.unit : "system";
    if (args.container && !live.ctr.some((c) => c.name === args.container)) pick.append(h("option", { value: k }, args.container));
    pick.value = k;
    load(k);
  },
} satisfies DesktopApp;
