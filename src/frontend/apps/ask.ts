import { h, live, gc, fill, icon, btn, ctr, sure, act, inPast, copy, oops, bytes, span, saveSettings } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { troubles, users, nice, list, days } from "../services/brain.js";
import type { DesktopApp, WinArgs, Child } from "../models/ui.js";
import type { Suggestion, Turn } from "../../models/bridge.js";
import type { Container } from "../../models/live.js";
/* Ask: questions about the server in plain words. Answers stay in this window and are gone when it closes. */

/* What Claude is told up front. Secrets are taken out by the app before anything is sent. */
function snapshot() {
  const t = live.tick,
    i = live.info,
    f = live.forecast,
    L: string[] = [],
    say = (...l: string[]) => L.push(...l),
    p = (n: number) => Math.round(n) + "%";
  say("Now: " + new Date().toString());
  if (live.past)
    say(
      `The person is looking back at ${new Date(live.past * 1000).toString()}. The states and readings below are from that moment, not from now.`,
    );
  if (i) say(`Server: ${i.host}, ${i.os}, ${i.cores} processors`);
  if (live.conn.state !== "on") say("The app isn't connected to the server right now. These readings may be old.");
  if (t)
    say(
      `Processor ${p(t.cpu)}, load ${t.load.join(" ")}, waiting on disk ${p(t.io)}`,
      `Memory ${p(100 * (1 - t.mem.avail / t.mem.total))} of ${bytes(t.mem.total)}, ${t.mem.swapTotal ? `swap ${p(100 * (1 - t.mem.swapFree / t.mem.swapTotal))} of ${bytes(t.mem.swapTotal)}` : "no swap"}`,
      `Disk ${p((100 * t.disk.used) / (t.disk.used + t.disk.avail))} full, ${bytes(t.disk.avail)} free`,
      ...(t.up == null ? [] : ["Up for " + span(t.up)]),
    );
  if (f?.left) say(`At this pace the disk is full in ${days(f.left)} (${bytes(f.day)} a day)`);
  const x = troubles();
  say("", "Problems the app sees:", ...(x.length ? x.map((y) => `- ${y.text}${y.sub ? ". " + y.sub : ""} [${y.id}]`) : ["- none"]));
  say(
    "",
    "Containers (name | shown as | state | docker status | processor | memory | image | websites | app folder):",
    ...live.ctr.map((c) => {
      const u = t?.ctr[c.id];
      return [
        c.name,
        nice(c.name),
        ctr.state(c)[1],
        c.status,
        u ? p(u[0]) : "",
        u ? bytes(u[1]) : "",
        c.image.slice(0, 120),
        ctr.sites(c).slice(0, 4).join(" "),
        c.dir.split("/").pop(),
      ].join(" | ");
    }),
  );
  if (live.map.length) say("", "What uses what:", ...live.map.map(([a, b, via]) => `${a} uses ${b} (${via})`));
  const b = new TextEncoder().encode(L.join("\n"));
  return b.length > 58000 ? new TextDecoder().decode(b.slice(0, 57900)) + "\n(cut short)" : L.join("\n");
}

/* Bold, code, code blocks and lists. Everything is put in as text. */
const inline = (s: string): Child[] => {
  const out: Child[] = [];
  let i = 0;
  for (const m of s.matchAll(/`([^`]+)`|\*\*(.+?)\*\*/g)) {
    out.push(s.slice(i, m.index), m[1] ? h("code", m[1]) : h("b", inline(m[2])));
    i = m.index + m[0].length;
  }
  return [...out, s.slice(i)];
};
function markdown(text: string) {
  const out = [];
  let para: string[] = [],
    l = null as HTMLElement | null,
    code: string[] | null = null;
  const end = () => {
    if (para.length)
      out.push(
        h(
          "p",
          para.flatMap((x, i) => [i > 0 && h("br"), inline(x)]),
        ),
      );
    para = [];
  };
  for (const s of text.split("\n")) {
    if (/^\s*```/.test(s)) {
      if (code) {
        out.push(h("pre", { class: "out" }, code.join("\n")));
        code = null;
      } else {
        end();
        l = null;
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(s);
      continue;
    }
    const m = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(s);
    if (m) {
      end();
      const tag = m[2] ? "ol" : "ul";
      if ((m[1].length < 2 && l?.localName !== tag) || !l) out.push((l = h(tag, tag === "ol" && m[2] !== "1" ? { start: m[2] } : {})));
      l.append(h("li", { class: m[1].length > 1 ? "in2" : null }, inline(m[3])));
      continue;
    }
    if (!s.trim()) {
      end();
      continue;
    }
    if (l && /^\s{2,}/.test(s)) {
      (l.lastChild! as HTMLElement).append(" ", ...(inline(s.trim()).map((x) => x) as (string | Node)[]));
      continue;
    }
    l = null;
    const t = /^#{1,6}\s+(.*)$/.exec(s);
    if (t) {
      end();
      out.push(h("p", h("b", inline(t[1]))));
    } else para.push(s);
  }
  if (code) out.push(h("pre", { class: "out" }, code.join("\n")));
  end();
  return out;
}

/* What an answer suggests doing. Always asks first, whatever the answer says. */
/** The question being answered. */
interface Pending {
  id: string;
  steps: HTMLDivElement;
  stopped?: boolean;
}
const DO: Record<string, [verb: string, icon: string, done: string]> = {
    start: ["Start", "play", "started"],
    restart: ["Restart", "redo", "restarted"],
    stop: ["Stop", "stop", "stopped"],
  },
  GO: Record<string, [title: string, icon: string]> = {
    logs: ["Logs", "logs"],
    containers: ["Containers", "box"],
    storage: ["Storage", "disk"],
    databases: ["Databases", "db"],
    security: ["Security", "shield"],
    services: ["Services", "gear"],
    timeline: ["Timeline", "past"],
  };
function button(a: Suggestion) {
  if (a.open) {
    const [t, i] = GO[a.open],
      n = a.name;
    return btn(
      n && ["logs", "containers", "timeline"].includes(a.open) ? (a.open === "containers" ? nice(n) : `${t} of ${nice(n)}`) : t,
      () =>
        open(
          a.open!,
          !n ? {} : a.open === "logs" ? { container: n } : a.open === "containers" ? { name: n } : a.open === "timeline" ? { who: n } : {},
        ),
      { icon: i },
    );
  }
  const [t, i, done] = DO[a.act!],
    n = nice(a.name!);
  return btn(
    `${t} ${n}`,
    async (e) => {
      const el = e.currentTarget,
        c = live.ctr.find((x) => x.name === a.name);
      if (inPast()) return;
      if (!c) return oops("That container isn't there anymore.");
      const by = users(a.name!).map(nice),
        site = ctr.sites(c)[0],
        key = ctr.key(c) && a.act !== "start",
        text = key
          ? "This carries every website on the server. They all go offline" + (a.act === "restart" ? " for a moment." : ".")
          : a.act === "start"
            ? ""
            : [
                site && `${site} goes offline${a.act === "restart" ? " for a moment" : ""}.`,
                by.length && `${list(by)} ${by.length > 1 ? "use" : "uses"} it.`,
              ]
                .filter(Boolean)
                .join(" ");
      if (
        !(await sure(`${t} ${n}?`, text, t, {
          kind: a.act === "stop" || key ? "danger" : "primary",
          type: key && a.act === "stop" ? "stop" : undefined,
        }))
      )
        return;
      act("container.act", { id: a.name!, act: a.act! }, `${n} ${done}`, el);
    },
    { icon: i, title: a.name },
  );
}
function ideas() {
  const l = troubles()
    .slice(0, 3)
    .map((x) => {
      const i = x.id.indexOf(":"),
        k = i < 0 ? x.id : x.id.slice(0, i),
        n = nice(x.id.slice(i + 1)),
        c = k === "ctr" && live.ctr.find((y) => y.name === x.id.slice(4));
      return {
        ctr: (c as Container | undefined)?.state === "running" ? `Why is ${n} unhealthy?` : `Why did ${n} stop working?`,
        unit: `Why did ${n} fail?`,
        disk: "What is filling the disk?",
        swap: "What uses all the memory?",
        load: "Why is the server so busy?",
        zombies: `Why does ${n || "the system"} leave dead processes?`,
        reboot: "Is now a good time to restart the server?",
      }[k];
    });
  return [
    ...new Set([
      ...l.filter(Boolean),
      "Is everything okay?",
      "What happened in the last day?",
      "What can I clean up safely?",
      "Which apps use the most memory?",
    ]),
  ].slice(0, 4);
}

export default {
  id: "ask",
  name: "Ask",
  icon: "spark",
  hue: 320,
  w: 680,
  h: 640,
  open(w, args) {
    let now: Pending | null = null,
      dead = false,
      have: { claude: boolean; gh?: boolean } | null = null;
    const past: Turn[] = [],
      chat = h("div", { class: "pad ak" });
    const box = h("textarea", {
      class: "in",
      rows: "1",
      maxlength: "2600",
      placeholder: "Ask about your server",
      "aria-label": "Your question",
      oninput: () => size(),
      onkeydown: (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          send();
        } else if (e.key === "Escape" && now) {
          e.stopPropagation();
          stop();
        }
      },
    });
    const size = () => {
        box.style.height = "auto";
        box.style.height = Math.min(140, box.scrollHeight + 2) + "px";
      },
      stop = () => {
        if (now) {
          now.stopped = true;
          gc.askStop(now.id).catch(() => {});
        }
      };
    const go = btn("", () => (now ? stop() : send()), { icon: "send", kind: "primary", name: "Send" }),
      fresh = btn(
        "",
        () => {
          stop();
          now = null;
          past.length = 0;
          ready();
          empty();
          box.focus();
        },
        { icon: "edit", name: "Start over" },
      );
    w.tools.append(fresh);
    const ready = () => {
        fill(go, icon(now ? "stop" : "send", 15));
        go.title = now ? "Stop" : "Send";
        go.setAttribute("aria-label", go.title);
      },
      low = () => {
        chat.scrollTop = 1e9;
      };
    w.body.append(chat, h("div", { class: "ak-in" }, box, go));

    function empty() {
      fresh.hidden = true;
      if (have && !have.claude)
        return fill(
          chat,
          h(
            "div",
            { class: "ak-hi" },
            icon("spark", 30),
            h("h3", "Ask needs Claude Code"),
            h("p", "It answers through Claude Code on this computer, which isn't installed yet. Install it, sign in once, then come back."),
            h(
              "div",
              { class: "btns" },
              btn("Get Claude Code", () => gc.open("https://claude.com/claude-code").catch(oops), { kind: "primary" }),
              btn("Check again", check),
            ),
          ),
        );
      if (!live.settings.asked)
        return fill(
          chat,
          h(
            "div",
            { class: "ak-hi" },
            icon("spark", 30),
            h("h3", "Ask about your server"),
            h(
              "p",
              "Your question goes to Claude, with a short overview of the server and the logs or settings it needs to answer. Passwords and keys are taken out first.",
            ),
            h("p", "It can only read. Anything it suggests waits for you to press it."),
            h(
              "div",
              { class: "btns" },
              btn(
                "Sounds good",
                () => {
                  saveSettings({ asked: true });
                  empty();
                  box.focus();
                  if (args.send && box.value.trim()) send();
                },
                { kind: "primary" },
              ),
            ),
          ),
        );
      fill(
        chat,
        h(
          "div",
          { class: "ak-hi" },
          icon("spark", 30),
          h("h3", "What do you want to know?"),
          h(
            "div",
            { class: "ak-q" },
            ideas().map((q) => h("button", { class: "nav", onclick: () => send(q) }, h("span", q), icon("right", 13))),
          ),
        ),
      );
    }
    const check = async () => {
      have = await gc.have().catch(() => ({ claude: true }));
      if (!dead && !past.length && !now) empty();
      return have;
    };
    async function send(q = box.value) {
      q = q.trim().slice(0, 2600);
      if (!q || now) return;
      if (!have) await check();
      if (dead || now) return;
      if (!have!.claude || !live.settings.asked) {
        box.value = q;
        size();
        args.send = true;
        return past.length ? null : empty();
      }
      if (!chat.querySelector(".ak-me")) fill(chat);
      if (box.value.trim() === q) box.value = "";
      size();
      fresh.hidden = false;
      const steps = h("div", { class: "ak-steps" }, h("div", h("i", { class: "spin" }), "Thinking")),
        a = h("div", { class: "ak-a sel", role: "status" }, steps),
        me = (now = { id: crypto.randomUUID(), steps } as Pending);
      chat.append(h("div", { class: "ak-me sel" }, q), a);
      ready();
      low();
      const again = () =>
        h(
          "button",
          {
            class: "lnk",
            onclick: () => {
              a.previousSibling?.remove();
              a.remove();
              send(q);
            },
          },
          "Try again",
        );
      try {
        const r = await gc.ask(me.id, q, past.slice(-6), snapshot());
        if (dead || !a.isConnected) return;
        const text = r.text || "I couldn't find an answer to that.";
        past.push({ q, a: text.slice(0, 6000) });
        const did = [...steps.children].map((s) => s.textContent).filter((s) => s !== "Thinking");
        fill(
          a,
          markdown(text),
          r.do.length > 0 && h("div", { class: "btns" }, r.do.map(button)),
          h(
            "div",
            { class: "ak-foot" },
            did.length > 0 &&
              h(
                "details",
                h("summary", `Looked at ${did.length} ${did.length > 1 ? "things" : "thing"}`),
                did.map((s) => h("div", s)),
              ),
            h("span", { class: "sp" }),
            h(
              "button",
              { class: "ib", title: "Copy the answer", "aria-label": "Copy the answer", onclick: () => copy(text) },
              icon("copy", 14),
            ),
          ),
        );
      } catch (e) {
        if (!dead && a.isConnected)
          fill(a, h("p", { class: me.stopped ? "mut" : "bad-t" }, me.stopped ? "Stopped." : (e as Error).message), again());
      } finally {
        if (now === me) {
          now = null;
          ready();
        }
        if (!dead && a.isConnected) {
          const top = (a.previousSibling as HTMLElement)?.offsetTop ?? 0;
          chat.scrollTop = Math.min(chat.scrollHeight, top - 14);
        }
      }
    }
    w.on("ask", (m) => {
      if (!now || m.id !== now.id || !m.step) return;
      const s = now.steps;
      if (s.lastChild!.textContent === "Thinking") s.lastChild!.remove();
      (s.lastChild as HTMLElement)?.querySelector(".spin")?.replaceWith(icon("check", 14));
      s.append(h("div", h("i", { class: "spin" }), m.step));
      low();
    });
    const still = () => {
      if (!now && !past.length && !chat.querySelector(".ak-me")) empty();
    };
    let sig = "";
    for (const k of ["ctr", "sys", "map", "past"] as const)
      w.on(k, () => {
        const s = troubles()
          .map((x) => x.id)
          .join();
        if (s !== sig) {
          sig = s;
          still();
        }
      });
    w.onClose(() => {
      dead = true;
      stop();
    });
    w.keys = { "cmd+n": () => fresh.click(), "cmd+.": stop, "cmd+f": () => box.focus() };
    const take = (a: WinArgs) => {
      Object.assign(args, { send: a.send });
      if (a.q) {
        box.value = a.q.slice(0, 2600);
        size();
        if (a.send && !now) return send();
      }
      box.focus();
    };
    w.args = {};
    args = { ...args };
    w.reuse = take;
    empty();
    check();
    take(args);
  },
} satisfies DesktopApp;
