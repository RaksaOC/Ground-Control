/* The first start, and adding a server later. One step fills the window at a time: hello, connect, what the server has, how it should look, go.
   Signing in is ssh's job. A password is typed into ssh itself, in the small terminal here, and is never read or kept. */
import { h, fill, live, gc, icon, art, brand, btn, sw, oops, saveSettings, MAC, HERE, K, useServer, toast } from "../lib/core.js";
import { PARTS, cmdline } from "../services/needs.js";
import { DEMO } from "../services/demo.js";
import type { Terminal } from "../vendor/xterm.mjs";
import { IDS } from "./dock.js";
import type { StreamEvent } from "../../models/bridge.js";
import type { ServerConfig, TestResult, ServerAbilities, TestState } from "../../models/server.js";
import type { Child, Props } from "../models/ui.js";
import type { WindowSettings } from "../../models/settings.js";
/** A part of a drawing: its tag, its attributes and what is in it. */
type Shape = [tag: string, attributes: Record<string, string | number>, ...inside: (Shape | string)[]];
const NAMES = ["Hello", "Connect", "Check", "Look", "Go"],
  NS = "http://www.w3.org/2000/svg";
let up: HTMLDivElement | null = null;
const svg = (box: string, parts: Shape[], cls: string) => {
  const s = document.createElementNS(NS, "svg"),
    mk = ([t, a, ...k]: Shape, p: Element) => {
      const e = document.createElementNS(NS, t);
      for (const x in a) e.setAttribute(x, a[x]);
      p.append(e);
      k.forEach((c) => (typeof c === "string" ? e.append(c) : mk(c, e)));
    };
  s.setAttribute("viewBox", box);
  s.setAttribute("class", cls);
  s.setAttribute("aria-hidden", "true");
  parts.forEach((p) => mk(p, s));
  return s;
};
/* This computer, a cable, and a server. The cable shows how the connection is going. */
const wire = () =>
  svg(
    "0 0 460 400",
    [
      [
        "g",
        { class: "pc" },
        ["rect", { x: 46, y: 10, width: 208, height: 136, rx: 14, class: "ink" }],
        ["rect", { x: 56, y: 20, width: 188, height: 116, rx: 6, class: "scr" }],
        ["path", { d: "M22 150h256l-8 16a8 8 0 0 1-7 4H37a8 8 0 0 1-7-4z", class: "alu" }],
        ["path", { d: "M76 44l12 9-12 9M96 63h18", class: "tx" }],
      ],
      ["path", { d: "M150 170V228Q150 256 178 256H262Q290 256 290 284V300", class: "cab" }],
      ["path", { d: "M150 170V228Q150 256 178 256H262Q290 256 290 284V300", class: "sig", pathLength: 100 }],
      [
        "g",
        { class: "srv" },
        ...[0, 1, 2].flatMap((i): Shape[] => [
          ["rect", { x: 186, y: 300 + i * 33, width: 208, height: 28, rx: 8, class: "ink" }],
          ["circle", { cx: 204, cy: 314 + i * 33, r: 4, class: "led l" + i }],
          ["path", { d: `M224 ${314 + i * 33}h64M348 ${314 + i * 33}h30`, class: "vent" }],
        ]),
      ],
    ],
    "wire",
  );

/* ---------- connecting ---------- */
function connector(done: (server: Omit<ServerConfig, "id"> & { can: ServerAbilities }) => void, state: (s: string) => void) {
  const inp = (o: Props<HTMLInputElement>) => h("input", { class: "in mono", spellcheck: "false", autocapitalize: "off", ...o }),
    host = inp({ placeholder: "root@203.0.113.7", "aria-label": "Server address" }),
    port = inp({ placeholder: "22", inputmode: "numeric", "aria-label": "Port" }),
    key = inp({ placeholder: "The usual ones", "aria-label": "Key file" }),
    name = h("input", { class: "in", placeholder: "My server", "aria-label": "Name" });
  const say = h("div", { class: "wsay", "aria-live": "polite" }),
    pics = wire(),
    chips = h("div", { class: "chips" }),
    more = h(
      "details",
      h("summary", "Port, key, name"),
      h(
        "div",
        { class: "wmore" },
        h("label", "Port", port),
        h(
          "label",
          "Key file",
          h(
            "div",
            { class: "row" },
            key,
            btn(
              "",
              async () => {
                try {
                  const f = await gc.setup.key();
                  if (f) key.value = f;
                } catch (e) {
                  oops(e);
                }
              },
              { icon: "folder", name: "Choose a key" },
            ),
          ),
        ),
        h("label", "Name", name),
      ),
    );
  let turn = 0,
    term: { id: string; x: Terminal; off: () => void } | null = null;
  const st = (s: string) => {
      pics.dataset.s = s;
      state(s);
    },
    shut = () => {
      if (term) {
        gc.termKill(term.id);
        term.off();
        term.x.dispose();
        term = null;
      }
    };
  const s = () => ({
    host: host.value.trim(),
    ...(port.value.trim() ? { port: +port.value } : {}),
    ...(key.value.trim() ? { key: key.value.trim() } : {}),
  });
  const note = (title: string, text?: string | undefined, ...more: HTMLElement[]) => fill(say, h("b", title), text && h("p", text), more),
    again = (): HTMLButtonElement => btn("Try again", () => go(), { kind: "primary" });
  /* ssh, in a small terminal, asking for the server's password itself. */
  async function letIn() {
    const box = h("div", { class: "wterm" });
    note(
      "Type the server's password",
      "It goes straight to ssh. Nothing shows while you type. Your key is added, so this is the only time.",
      box,
    );
    try {
      const { Terminal } = await import("../vendor/xterm.mjs"),
        x = new Terminal({
          fontFamily: '"JetBrains Mono",monospace',
          fontSize: 12.5,
          cols: 62,
          rows: 7,
          theme: { background: "#0b0c0d", foreground: "#f6efe4", cursor: "#ff5a1f" },
          cursorBlink: true,
        });
      x.open(box);
      x.focus();
      const early: StreamEvent[] = [];
      let id: string | null = null;
      const take = (m: StreamEvent) => {
          if (!id) return early.push(m);
          if (m.id !== id) return;
          if (m.d) x.write(m.d);
          if (m.end) {
            shut();
            m.code
              ? note(
                  "That didn't work",
                  "The password was wrong, or the server doesn't take passwords.",
                  h(
                    "div",
                    { class: "btns" },
                    btn("Try the password again", letIn, { kind: "primary" }),
                    btn("Check again", () => go()),
                  ),
                )
              : go();
          }
        },
        off = live.on("term", take);
      id = await gc.setup.letIn(s(), 62, 7);
      term = { id, x, off };
      x.onData((d) => gc.termWrite(id, d));
      early.splice(0).forEach(take);
    } catch (e) {
      note("That didn't work", (e as Error).message, again());
    }
  }
  const SAID: Partial<Record<TestState, (r: TestResult) => unknown>> & { failed: (r: TestResult) => unknown } = {
    unknown: (r: TestResult) =>
      note(
        "Is this your server?",
        "This computer hasn't met it before. If your host shows a fingerprint, it should be this one:",
        h("code", { class: "print" }, r.print),
        h(
          "div",
          { class: "btns" },
          btn(
            "Yes, trust it",
            async () => {
              note("One moment…");
              try {
                await gc.setup.trust(s(), r.print!);
                go();
              } catch (e) {
                note("Not saved", (e as Error).message, again());
              }
            },
            { kind: "primary" },
          ),
          btn("No", () => {
            fill(say);
            st("idle");
          }),
        ),
      ),
    changed: (r: TestResult) =>
      note(
        "This isn't the server you knew",
        "Its fingerprint is not the one saved before. That happens after a reinstall, but also when someone is in between. Only if you know why, remove the old one and try again:",
        cmdline(`ssh-keygen -R ${port.value.trim() ? `"[${host.value.split("@").pop()}]:${+port.value}"` : host.value.split("@").pop()}`),
        again(),
      ),
    denied: (r: TestResult) =>
      r.locked
        ? note(
            "Your key has a passphrase",
            "Unlock it once in a terminal, then try again:",
            cmdline(`ssh-add ${MAC ? "--apple-use-keychain " : ""}"${r.key}"`),
            again(),
          )
        : r.password
          ? note(
              "It doesn't know this computer yet",
              "Sign in once with the password, and your key is added.",
              h(
                "div",
                { class: "btns" },
                btn("Let this computer in", letIn, { kind: "primary" }),
                btn("Try again", () => go()),
              ),
            )
          : note(
              "It doesn't accept your key",
              "This server only takes keys. Add your public key to it in your host's panel, or choose another key file above.",
              again(),
            ),
    name: () => note("There is no server with that name", "Check the address for a typo.", again()),
    refused: () =>
      note("It's there, but SSH doesn't answer", "SSH may be on another port. Set it above, or start SSH on the server.", again()),
    silent: () => note("Nothing answers", "The server may be off, or a firewall blocks SSH.", again()),
    nossh: () =>
      note(
        "There is no ssh on this computer",
        MAC
          ? "It comes with macOS, so something is wrong with it."
          : "Install the OpenSSH client first. On Windows it's under Settings, System, Optional features.",
        again(),
      ),
    failed: (r: TestResult) => note("That didn't work", r.why, again()),
  };
  async function go(): Promise<unknown> {
    const v = s(),
      n = ++turn;
    shut();
    if (!v.host) {
      host.focus();
      return;
    }
    st("go");
    note("Connecting…");
    try {
      const r = await gc.setup.test(v);
      if (n !== turn) return;
      if (r.state !== "ok") {
        st(r.state === "unknown" ? "ask" : "bad");
        return (SAID[r.state] || SAID.failed)(r);
      }
      note("Connected. Looking around…");
      const can = await gc.setup.look(v);
      if (n !== turn) return;
      st("ok");
      note("Connected", `${can.os || "Linux"}, signed in as ${can.user}`);
      setTimeout(() => n === turn && done({ ...v, name: name.value.trim() || v.host.split("@").pop()!, can }), 700);
    } catch (e) {
      if (n !== turn) return;
      st("bad");
      note("That didn't work", (e as Error).message, again());
    }
  }
  gc.hosts().then(
    (l) =>
      fill(
        chips,
        l.slice(0, 7).map((x) =>
          h(
            "button",
            {
              class: "chip",
              type: "button",
              onclick: () => {
                host.value = x;
                name.value = x;
                go();
              },
            },
            icon("server", 13),
            x,
          ),
        ),
      ),
    () => {},
  );
  const el = h(
    "div",
    { class: "wcon" },
    h(
      "form",
      {
        onsubmit: (e) => {
          e.preventDefault();
          go();
        },
      },
      h("label", { class: "whost" }, h("span", "ssh"), host),
      chips,
      more,
      say,
      h("button", { type: "submit", hidden: true }),
    ),
    pics,
  );
  st("idle");
  return { el, go, shut, focus: () => host.focus() };
}

/* ---------- the steps ---------- */
/* add: only connect and check, for a second server. */
export function welcome(add?: boolean) {
  if (up) return;
  const S = live.settings;
  let at = add ? 1 : 0,
    srv: ServerConfig | null = null,
    con: ReturnType<typeof connector> | null = null,
    demo = false;
  const stage = h("div", { class: "wst" }),
    dots = h("div", { class: "wdots", "aria-hidden": "true" }),
    foot = h("footer"),
    el = h(
      "div",
      { class: "wel", role: "dialog", "aria-modal": "true", "aria-label": add ? "Add a server" : "Welcome", tabindex: "-1" },
      h("div", { class: "wdrag" }),
      h(
        "div",
        { class: "wfl" },
        NAMES.map((_, i) => h("i", { "data-f": i })),
      ),
      stage,
      h("div", { class: "wfoot" }, dots, h("span", { class: "sp" }), foot),
    );
  const pill = (t: string, f: (e: Event) => unknown, main?: boolean) =>
      h("button", { class: "wp" + (main ? " main" : ""), type: "button", onclick: f }, t),
    word = (...w: string[]) =>
      h(
        "h1",
        w.map((x) =>
          h(
            "span",
            { "aria-label": x },
            [...x].map((c, i) => h("i", { "aria-hidden": "true", style: { "--i": i } }, c)),
          ),
        ),
      );
  const end = () => {
    con?.shut();
    el.classList.add("bye");
    removeEventListener("keydown", keys, true);
    if (!add) saveSettings({ toured: true });
    setTimeout(
      () => {
        el.remove();
        up = null;
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 750,
    );
  };
  const keep = async (v: ServerConfig | null) => {
    const l = [...S.servers.filter((x) => x.id !== v!.id), v!];
    await gc.save({ servers: l, current: v!.id });
    S.servers = l;
    await useServer(v!.id);
  };
  const tryDemo = async () => {
    demo = true;
    srv = DEMO;
    try {
      await keep(DEMO);
      to(3);
    } catch (e) {
      oops(e);
    }
  };
  const V = [
    () => {
      const ids = IDS.slice(0, 14);
      fill(
        stage,
        h(
          "div",
          { class: "worb" },
          brand(150),
          ids.map((id, i) => h("span", { style: { "--n": i / ids.length } }, art(id, 58))),
        ),
        word("GROUND", "CONTROL"),
        h("p", "A desktop for your server."),
      );
      fill(
        foot,
        pill("Try it without a server", tryDemo),
        pill("Get started", () => to(1), true),
      );
    },
    () => {
      const b = pill("Connect", () => con!.go(), true);
      con = connector(
        (r) => {
          srv = {
            id: "s" + Date.now(),
            ...r,
            proxy: r.can.proxy,
            paths: { stacks: r.can.folders![0]?.dir || "~/apps", script: "", log: "~/.ground-control/deploy.log" },
          };
          to(2);
        },
        (s) => {
          b.disabled = s === "go" || s === "ok";
        },
      );
      fill(stage, word("CONNECT"), con.el);
      fill(
        foot,
        pill(add ? "Cancel" : "Back", () => (add ? end() : to(0))),
        b,
      );
      setTimeout(() => con?.focus(), 350);
    },
    () => {
      const c = srv!.can!,
        how = h("div", { class: "whow" }),
        all = Object.entries(PARTS),
        miss = all.filter(([, p]) => !p[2](c)),
        pick = (id: string) => {
          grid.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.p === id));
          const f = PARTS[id][4](c);
          fill(how, h("p", f.text), f.cmd && cmdline(f.cmd));
        };
      const grid = h(
        "div",
        { class: "wchk" },
        all.map(([id, p], i) => {
          const ok = p[2](c);
          return h(
            "button",
            { type: "button", "data-p": id, class: ok ? "ok" : "", style: { "--i": i }, disabled: ok, onclick: () => pick(id) },
            h("i", icon(ok ? "check" : "plus", 15)),
            h("b", p[0]),
            h("small", ok ? p[3](c) || "Ready" : p[1]),
          );
        }),
      );
      const dir =
        c.folders!.length > 1 &&
        h(
          "label",
          { class: "wdir" },
          "Your apps are in",
          h(
            "select",
            { onchange: (e) => (srv!.paths!.stacks = (e.target! as HTMLInputElement).value) },
            c.folders!.map((f) => h("option", { value: f.dir }, `${f.dir}  (${f.n})`)),
          ),
        );
      fill(
        stage,
        word("CHECK"),
        h(
          "p",
          miss.length
            ? `${c.os || "Your server"} has ${all.length - miss.length} of ${all.length}. The rest can wait.`
            : `${c.os || "Your server"} has it all.`,
        ),
        grid,
        how,
        dir,
      );
      const next = async (e: Event) => {
        (e.currentTarget! as HTMLInputElement).disabled = true;
        try {
          await keep(srv);
          add ? (toast(srv!.name + " is connected", "ok"), end()) : to(3);
        } catch (x) {
          oops(x);
          (e.target! as HTMLInputElement).disabled = false;
        }
      };
      fill(
        foot,
        pill("Back", () => to(1)),
        miss.length > 0 &&
          pill("Check again", async (e) => {
            const b = e.currentTarget as HTMLInputElement;
            b.disabled = true;
            try {
              srv!.can = await gc.setup.look(srv!);
              srv!.proxy = srv!.can.proxy;
            } catch (x) {
              oops(x);
            }
            if (at === 2) V[2]();
          }),
        pill(add ? "Done" : "Next", next, true),
      );
    },
    () => {
      const put = (o: Partial<Pick<WindowSettings, "mode" | "look" | "wall">>) => {
          saveSettings(o);
          live.fire("settings");
        },
        look = (m: WindowSettings["mode"], n: string) =>
          h(
            "button",
            {
              type: "button",
              "aria-pressed": String(S.mode === m),
              onclick: () => {
                put({ mode: m, look: "launch", wall: "launch" });
                V[3]();
              },
            },
            h("span", { class: "wmini " + m }, h("i"), h("i"), h("i")),
            h("b", n),
          ),
        line = (
          t: string,
          k: string,
          d?:
            | string
            | number
            | Node
            | (string | number | boolean | Node | readonly Child[] | null | undefined)[]
            | Props<HTMLElement>
            | boolean
            | null
            | undefined,
        ) =>
          h(
            "div",
            { class: "wset" },
            h("span", t, d && h("small", d)),
            sw(S[k as keyof typeof S], (v) => put({ [k]: v }), t),
          );
      fill(
        stage,
        word("LOOK"),
        h("div", { class: "wlook" }, look("dark", "Night"), look("light", "Day"), look("auto", "Both")),
        h(
          "div",
          { class: "wsets" },
          line("Tell me when something breaks", "notify"),
          line(MAC ? "Show the processor in the menu bar" : "Keep an icon in the tray", "tray"),
          line(`Open when ${HERE} starts`, "login"),
        ),
      );
      fill(
        foot,
        !demo && pill("Back", () => to(2)),
        pill("Next", () => to(4), true),
      );
    },
    () => {
      fill(
        stage,
        h(
          "div",
          { class: "wrkt" },
          svg(
            "0 0 60 130",
            [
              ["path", { d: "M18 92Q30 150 42 92z", class: "fire" }],
              ["path", { d: "M30 2C48 20 50 52 44 88H16C10 52 12 20 30 2z", class: "body" }],
              ["path", { d: "M14 60L2 84l3 14 11-10zM46 60l12 24-3 14-11-10z", class: "fin" }],
              ["circle", { cx: 30, cy: 42, r: 8, class: "win_" }],
            ],
            "rocket",
          ),
        ),
        word("LIFTOFF"),
        h("p", `${srv?.name || "Your server"} is on the desktop.`),
        h(
          "div",
          { class: "wkeys" },
          [
            ["⌘K", "Search"],
            ["⌘,", "Settings"],
            ["⌘/", "All shortcuts"],
          ].map(([k, t]) => h("span", h("kbd", K(k)), t)),
        ),
      );
      fill(
        foot,
        pill("Back", () => to(3)),
        pill("Open the desktop", end, true),
      );
    },
  ];
  function to(i: number) {
    if (at === 1 && i !== 1) {
      con?.shut();
      con = null;
    }
    at = i;
    el.dataset.s = String(i);
    stage.className = "wst";
    V[i]();
    void stage.offsetWidth;
    stage.classList.add("go");
    fill(
      dots,
      NAMES.map((_, n) => (!add || n === 1 || n === 2) && h("i", { class: n === i ? "on" : "" })),
    );
    if (i !== 1) foot.querySelector<HTMLElement>(".main")?.focus({ preventScroll: true });
  }
  const keys = (e: KeyboardEvent) => {
    if (document.querySelector("dialog[open]")) return;
    if (e.key === "Escape" && (add || S.toured)) {
      e.preventDefault();
      e.stopPropagation();
      return end();
    }
    if (!(e.target! as HTMLElement).closest?.(".wel")) {
      e.preventDefault();
      e.stopPropagation();
      el.focus();
    }
  };
  up = el;
  document.getElementById("over")!.append(el);
  addEventListener("keydown", keys, true);
  to(at);
}
