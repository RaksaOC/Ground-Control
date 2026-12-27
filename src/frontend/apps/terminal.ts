import { Terminal } from "../vendor/xterm.mjs";
import { FitAddon } from "../vendor/addon-fit.mjs";
import { SearchAddon } from "../vendor/addon-search.mjs";
import { WebLinksAddon } from "../vendor/addon-web-links.mjs";
import { h, live, gc, fill, icon, btn, menu, ask, dialog, finder, saveSettings, inPast, meta, MAC } from "../lib/core.js";
import type { DesktopApp, WinArgs, MenuEntry } from "../models/ui.js";
import type { SavedCommand } from "../../models/settings.js";
let px = 13;
const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
const rgb = (v: string, alt: string) => {
  const s = getComputedStyle(document.documentElement).getPropertyValue(v).trim() || alt;
  probe!.fillStyle = "#000";
  probe!.fillStyle = s;
  return probe!.fillStyle;
};
const look = () => {
  const bg = rgb("--code-bg", "#111"),
    fg = rgb("--code-ink", "#eee"),
    acc = rgb("--hi", "#58f"),
    dark = parseInt(bg.slice(1, 3), 16) + parseInt(bg.slice(3, 5), 16) + parseInt(bg.slice(5, 7), 16) < 380;
  return {
    background: bg,
    foreground: fg,
    cursor: acc,
    cursorAccent: bg,
    selectionBackground: acc + "55",
    ...(dark
      ? {
          black: "#3b3f46",
          red: "#ff7b72",
          green: "#5fd38a",
          yellow: "#f2c55c",
          blue: "#74b0ff",
          magenta: "#d5a0ff",
          cyan: "#5fd7e0",
          white: "#d6dae0",
          brightBlack: "#7d8590",
          brightRed: "#ffa198",
          brightGreen: "#8be9ac",
          brightYellow: "#ffdd8a",
          brightBlue: "#a3ccff",
          brightMagenta: "#e6c4ff",
          brightCyan: "#95ecf2",
          brightWhite: "#ffffff",
        }
      : {
          black: "#24292f",
          red: "#b3261e",
          green: "#1a7f37",
          yellow: "#8a5a00",
          blue: "#0a58ca",
          magenta: "#7b3fb5",
          cyan: "#0b6e7c",
          white: "#6e7781",
          brightBlack: "#57606a",
          brightRed: "#cf222e",
          brightGreen: "#2da44e",
          brightYellow: "#a86b00",
          brightBlue: "#1f6feb",
          brightMagenta: "#8f55cc",
          brightCyan: "#15808f",
          brightWhite: "#424a53",
        }),
  };
};
/** One shell in the window. */
interface Tab {
  x: Terminal;
  fit: FitAddon;
  find: SearchAddon;
  name: string | undefined;
  el: HTMLElement;
  id?: string | null;
}
export default {
  id: "terminal",
  name: "Terminal",
  icon: "term",
  hue: 160,
  w: 860,
  h: 520,
  multi: true,
  same: (a, b) => !b.container && !b.cwd && !b.type,
  open(w, args) {
    const ts: Tab[] = [],
      bar = h("div", { class: "ttabs", role: "tablist" });
    let cur: Tab | null = null;
    w.tools.style.justifyContent = "flex-start";
    w.tools.append(
      bar,
      btn("", () => add(), { icon: "plus", name: "New tab", title: "New tab  ⌘T" }),
      btn("", (e) => menu(e.currentTarget, saved()), { icon: "mark", name: "Saved commands" }),
      btn(
        "",
        (e) =>
          menu(e.currentTarget, [
            { head: "Shell inside a container" },
            ...live.ctr
              .filter((c) => c.state === "running")
              .map((c) => ({ label: c.name, icon: "box", run: () => add({ container: c.name }) })),
          ]),
        { icon: "box", name: "Container shell" },
      ),
    );
    /* Saved commands run in the tab you're in. Whatever was half typed there is cleared first. */
    const cmds = () => live.settings.commands || [],
      send = (t: Tab, c: string | undefined) => {
        if (t?.id && !inPast()) {
          gc.termWrite(t.id, "\x15" + c + "\r");
          t.x.focus();
        }
      };
    const edit = async (c?: SavedCommand) => {
      const r = await ask(c ? "Edit command" : "Save a command", [
        { key: "name", label: "Name", value: c?.name, hint: "Follow the web log" },
        {
          key: "cmd",
          label: "Command",
          value: c?.cmd ?? cur?.x.getSelection().trim().split("\n")[0],
          hint: "docker logs -f web",
          mono: true,
        },
      ]);
      if (r)
        await saveSettings({
          commands: c
            ? cmds().map((x) => (x.id === c.id ? { ...x, ...r } : x))
            : [...cmds(), { id: "c" + Date.now(), ...r } as SavedCommand],
        });
      return r;
    };
    const list = () => {
      const b = h("div"),
        put = () =>
          fill(
            b,
            cmds().map((c) =>
              h(
                "div",
                { class: "set" },
                h("div", c.name, h("small", { class: "mono" }, c.cmd)),
                h(
                  "button",
                  {
                    class: "ib",
                    title: "Edit",
                    "aria-label": "Edit " + c.name,
                    onclick: async () => {
                      await edit(c);
                      put();
                    },
                  },
                  icon("edit"),
                ),
                h(
                  "button",
                  {
                    class: "ib",
                    title: "Remove",
                    "aria-label": "Remove " + c.name,
                    onclick: async () => {
                      await saveSettings({ commands: cmds().filter((x) => x.id !== c.id) });
                      put();
                    },
                  },
                  icon("trash"),
                ),
              ),
            ),
            !cmds().length && h("p", { class: "mut" }, "No saved commands."),
          );
      put();
      dialog("Saved commands", b, [{ label: "Done", kind: "primary" }]);
    };
    const saved = (): MenuEntry[] => [
      cmds().length > 0 && { head: "Runs in this tab" },
      ...cmds().map((c) => ({ label: c.name, icon: "play", disabled: !cur?.id, run: () => send(cur!, c.cmd) })),
      cmds().length > 0 && "-",
      { label: "Save a command…", icon: "plus", run: () => edit() },
      cmds().length > 0 && { label: "Edit the list…", icon: "edit", run: list },
    ];
    /* Find in what the tab has shown so far. */
    const seek = (back?: boolean) => {
        const v = f.input.value;
        if (cur && v) none.hidden = back ? cur.find.findPrevious(v) : cur.find.findNext(v);
        else none.hidden = true;
      },
      f = finder(() => seek(), "Find"),
      none = h("span", { class: "mut", hidden: true }, "No match"),
      hide = () => {
        fb.hidden = true;
        cur?.find.clearDecorations();
        fit();
        cur?.x.focus();
      };
    const fb = h(
        "div",
        {
          class: "bari",
          hidden: true,
          onkeydown: (e) => {
            if (e.key === "Enter" && e.target === f.input) {
              e.preventDefault();
              seek(e.shiftKey);
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              hide();
            }
          },
        },
        f,
        none,
        h("span", { class: "sp" }),
        btn("", () => seek(true), { icon: "left", name: "Previous" }),
        btn("", () => seek(), { icon: "right", name: "Next" }),
        btn("", hide, { icon: "x", name: "Close" }),
      ),
      find = () => {
        fb.hidden = false;
        fit();
        f.input.focus();
        f.input.select();
      };
    w.body.append(fb);
    const step = (d: number) => ts.length > 1 && pick(ts[(ts.indexOf(cur!) + d + ts.length) % ts.length]),
      zoom = (n: number) => {
        px = Math.max(9, Math.min(24, n));
        ts.forEach((t) => (t.x.options.fontSize = px));
        fit();
      };
    w.keys = {
      "cmd+t": () => add(),
      "cmd+w": () => (cur ? shut(cur) : w.close()),
      "cmd+k": () => cur?.x.clear(),
      "cmd+f": find,
      "cmd+g": () => seek(),
      "cmd+shift+g": () => seek(true),
      "cmd+=": () => zoom(px + 1),
      "cmd+shift++": () => zoom(px + 1),
      "cmd+-": () => zoom(px - 1),
      "cmd+0": () => zoom(13),
    };
    for (const k of ["[", "{"]) w.keys["cmd+shift+" + k] = () => step(-1);
    for (const k of ["]", "}"]) w.keys["cmd+shift+" + k] = () => step(1);
    for (let i = 1; i < 10; i++) w.keys["cmd+" + i] = () => ts[i - 1] && pick(ts[i - 1]);
    const draw = () => {
      fill(
        bar,
        ts.map((t) =>
          h(
            "button",
            { class: "tt" + (t === cur ? " on" : ""), role: "tab", onclick: () => pick(t) },
            t.name,
            h(
              "i",
              {
                title: "Close tab",
                onclick: (e) => {
                  e.stopPropagation();
                  shut(t);
                },
              },
              icon("x", 11),
            ),
          ),
        ),
      );
      w.setTitle(cur?.name || "Terminal");
    };
    const pick = (t: Tab) => {
      cur = t;
      ts.forEach((x) => (x.el.hidden = x !== t));
      draw();
      fit();
      t.x.focus();
    };
    const fit = () => {
      if (!cur || w.min || !cur.el.clientWidth) return;
      try {
        cur.fit.fit();
      } catch {}
    };
    const shut = (t: Tab) => {
      if (t.id) gc.termKill(t.id);
      t.x.dispose();
      t.el.remove();
      ts.splice(ts.indexOf(t), 1);
      if (!ts.length) {
        w.guard = null;
        w.close();
      } else if (t === cur) pick(ts.at(-1)!);
      else draw();
    };
    async function add(o: WinArgs = {}) {
      const x = new Terminal({
          theme: look(),
          fontFamily: '"JetBrains Mono",ui-monospace,Menlo,monospace',
          fontSize: px,
          lineHeight: 1.2,
          cursorBlink: true,
          scrollback: 8000,
          allowProposedApi: true,
          macOptionIsMeta: true,
        }),
        t: Tab = {
          x,
          fit: new FitAddon(),
          find: new SearchAddon(),
          name:
            o.container ||
            (o.cwd ? o.cwd.split("/").pop() : live.settings.servers.find((s) => s.id === live.settings.current)?.name || "Terminal"),
          el: h("div", { class: "xt" }),
        } as Tab;
      x.loadAddon(t.fit);
      x.loadAddon(t.find);
      x.loadAddon(
        new WebLinksAddon((e, u) => {
          if (meta(e)) gc.open(u);
        }),
      );
      ts.push(t);
      w.body.append(t.el);
      await document.fonts.load('13px "JetBrains Mono"');
      x.open(t.el);
      pick(t);
      x.attachCustomKeyEventHandler((e) => {
        if (MAC) return !(e.metaKey && !["c", "v", "a"].includes(e.key.toLowerCase()));
        const mine = (e.ctrlKey && e.shiftKey) || (e.ctrlKey && e.key === "Tab"); // Ctrl alone belongs to the shell
        if (mine && e.type === "keydown" && e.key.toLowerCase() === "c") {
          e.preventDefault();
          if (x.hasSelection()) navigator.clipboard.writeText(x.getSelection());
        }
        return !mine;
      });
      try {
        t.id = await gc.term({ container: o.container, cwd: o.cwd, cols: x.cols, rows: x.rows });
      } catch (e) {
        return x.write("\x1b[31m" + (e as Error).message + "\x1b[0m");
      }
      x.onData((d) => t.id && gc.termWrite(t.id, d));
      x.onResize(({ cols, rows }) => t.id && gc.termSize(t.id, cols, rows));
      gc.termSize(t.id, x.cols, x.rows);
      (hold[t.id] || []).forEach((m) => x.write(m));
      delete hold[t.id];
      if (o.type) setTimeout(() => t.id && gc.termWrite(t.id, o.type!), 1200); // typed for you, not run: you press Return
      if (o.run) setTimeout(() => send(t, o.run), 1200);
    }
    const hold: Record<string, string[]> = {};
    w.on("term", (m) => {
      const t = ts.find((x) => x.id === m.id);
      if (!t) {
        if (m.d) (hold[m.id] ||= []).push(m.d);
        return;
      }
      if (m.d) t.x.write(m.d);
      if (m.end) {
        t.id = null;
        t.x.write("\r\n\x1b[2mThe session ended.\x1b[0m\r\n");
      }
    });
    w.on("theme", () => setTimeout(() => ts.forEach((t) => (t.x.options.theme = look())), 30));
    w.onsize = () => {
      cancelAnimationFrame(w.raf!);
      w.raf = requestAnimationFrame(fit);
    };
    w.onClose(() =>
      ts.forEach((t) => {
        if (t.id) gc.termKill(t.id);
        t.x.dispose();
      }),
    );
    w.reuse = (a) => {
      if (a.container || a.cwd || a.type || a.run) add(a);
    };
    add({ ...args });
    delete args.run;
    delete args.type; // a saved layout opens the window again, but never runs the command again
  },
} satisfies DesktopApp;
