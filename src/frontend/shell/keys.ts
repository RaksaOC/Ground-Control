/* Shortcuts, the way a Mac does them; on Windows and Linux Ctrl stands in for Command. The window in front gets first pick (w.keys), then the desktop.
   Cmd+Tab, Cmd+Space and Ctrl+Up belong to macOS itself, so switching apps here is Option+Tab (Ctrl+Tab elsewhere). */
import { h, art, dialog, fill, MAC, K, gc, meta } from "../lib/core.js";
import { wins, focused, open, tile, nudge, layouts } from "./wm.js";
import type { ZoneName } from "../../models/settings.js";
import type { Win } from "../models/ui.js";
const typing = (e: KeyboardEvent) =>
  (e.target! as HTMLElement).closest?.("input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]");
const SIGN: Record<string, string> = {
  Period: ".",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Slash: "/",
  Space: " ",
  Backquote: "`",
}; // what the key is, whatever Shift or Option make of it
export const combo = (e: KeyboardEvent) =>
  [
    meta(e) && "cmd",
    MAC && e.ctrlKey && "ctrl",
    e.altKey && "alt",
    e.shiftKey && "shift",
    (e.altKey || e.shiftKey) && /^(Key|Digit)/.test(e.code)
      ? e.code.slice(-1).toLowerCase()
      : (e.altKey || e.shiftKey) && SIGN[e.code]
        ? SIGN[e.code]
        : e.key.length === 1
          ? e.key.toLowerCase()
          : e.key,
  ]
    .filter(Boolean)
    .join("+");
const shown = () => wins.filter((w) => !w.min).sort((a, b) => b.z - a.z),
  to = (k: ZoneName | null) => {
    const w = focused();
    if (w) tile(w, k);
  },
  go = (dir: "down" | "left" | "up" | "right") => {
    const w = focused();
    if (w) nudge(w, dir);
  };
const field = (w: Win) => {
  const f = w?.el.querySelector<HTMLInputElement>(".srch input");
  if (f && f.offsetParent) {
    f.focus();
    f.select();
    return true;
  }
  return false;
};
let sw_: { l: Win[]; at: number; el: HTMLDivElement } | null,
  last = 0;
export const justRan = () => performance.now() - last < 150; // the menu bar may report the same key press again
function switcher(back: boolean) {
  // Option+Tab: apps in the order they were last used
  const l = [...new Map([...wins].sort((a, b) => b.z - a.z).map((w) => [w.id, w])).values()];
  if (!l.length) return;
  if (!sw_) {
    sw_ = { l, at: 0, el: h("div", { class: "swit glass" }) };
    document.getElementById("over")!.append(sw_.el);
    const up = (e: KeyboardEvent | FocusEvent) => {
      if ((e as KeyboardEvent).key !== (MAC ? "Alt" : "Control") && e.type !== "blur") return;
      removeEventListener("keyup", up, true);
      removeEventListener("blur", up);
      const w = sw_?.l[sw_.at];
      sw_?.el.remove();
      sw_ = null;
      if (e.type !== "blur") w?.show();
    };
    addEventListener("keyup", up, true);
    addEventListener("blur", up);
  }
  sw_.at = (sw_.at + (back ? -1 : 1) + sw_.l.length) % sw_.l.length;
  fill(
    sw_.el,
    sw_.l.map((w, i) => h("div", { class: i === sw_!.at ? "on" : "" }, art(w.id, 72), h("span", w.app.name))),
  );
}
export const HELP: [string, string[][]][] = [
  [
    "Everywhere",
    [
      ["Search", "⌘K"],
      ["Ask", "⇧⌘A"],
      ["Look back in time", "⇧⌘T"],
      ["Settings", "⌘,"],
      ["Switch between apps", MAC ? "⌥Tab" : "⌃Tab"],
      ["Shortcuts", "⌘/"],
      ["Full screen", MAC ? "⌃⌘F" : "F11"],
      MAC ? ["Hide / quit", "⌘H  ⌘Q"] : ["Quit", "⌘Q"],
    ],
  ],
  [
    "Windows",
    [
      ["New window", "⌘N"],
      ["Close / close all", "⌘W  ⌥⌘W"],
      ["Minimise / all", "⌘M  ⌥⌘M"],
      ["Next window", "⌘`"],
      ["Snap left, right, up, down", "⌃⌥ arrows"],
      ["All layouts", "⌃⌥Z"],
      ["Show the desktop", MAC ? "F11" : "⌃⌥D"],
      ["Find in window", "⌘F"],
      ["Refresh", "⌘R"],
      ["Switch tab", "⌘1 to ⌘9"],
    ],
  ],
  [
    "Files",
    [
      ["Quick look", "Space"],
      ["Open / go up", "⌘↓  ⌘↑"],
      ["Back", "⌘["],
      ["Rename", "Return"],
      ["Copy, paste, duplicate", "⌘C  ⌘V  ⌘D"],
      ["Move to trash", "⌘⌫"],
      ["New folder", "⇧⌘N"],
      ["Go to a folder", "⇧⌘G"],
      ["Hidden files", "⇧⌘."],
      ["Select all", "⌘A"],
    ],
  ],
  [
    "Terminal",
    MAC
      ? [
          ["New tab", "⌘T"],
          ["Clear", "⌘K"],
          ["Next / previous tab", "⇧⌘]  ⇧⌘["],
          ["Text size", "⌘+  ⌘−"],
        ]
      : [
          ["Copy, paste", "⇧⌘C  ⇧⌘V"],
          ["New tab", "⇧⌘T"],
          ["Clear", "⇧⌘K"],
          ["Next / previous tab", "⇧⌘]  ⇧⌘["],
          ["Text size", "⇧⌘+  ⇧⌘−"],
        ],
  ],
];
export const help = () =>
  dialog(
    "Shortcuts",
    h(
      "div",
      { class: "keysheet" },
      HELP.map(([t, l]) =>
        h(
          "section",
          h("h4", t),
          l.map(([n, k]) => h("div", h("span", n), h("kbd", K(k)))),
        ),
      ),
    ),
    [{ label: "Done", kind: "primary" }],
    { wide: true },
  );
export function run(name: string) {
  // also called by the Mac's menu bar
  const w = focused(),
    all = [...wins];
  (
    ({
      full: () => gc.full(),
      quit: () => gc.quit(),
      close: () => w?.close(),
      closeAll: async () => {
        for (const x of all) await x.close();
      },
      min: () => w?.hide(),
      minAll: () => shown().forEach((x, i) => x.hide(i > 0)),
      max: () => w?.zoom(),
      help,
      next: () => {
        const l = shown(),
          same = l.filter((x) => x.id === w?.id);
        (same.length > 1 ? same : l).at(-1)?.front();
      },
      desktop: () => {
        const v = shown();
        v.length
          ? v.forEach((x) => {
              x.peek = true;
              x.hide(true);
            })
          : all
              .filter((x) => x.peek)
              .forEach((x) => {
                x.peek = false;
                x.show(true);
              });
      },
      left: () => to("l"),
      right: () => to("r"),
      fill: () => to("full"),
      back: () => to(null),
      goLeft: () => go("left"),
      goRight: () => go("right"),
      goUp: () => go("up"),
      goDown: () => go("down"),
      layouts: () => w && layouts(w, undefined, true),
      new: () => (!w || w.id === "editor" ? open("files", {}, true) : open(w.id, {}, !!w.app.multi)),
      find: () => field(w),
      refresh: () => ([...(w?.el.querySelectorAll('.btn[title="Refresh"],.btn[title="Check all"]') || [])][0] as HTMLElement)?.click(),
    }) as Record<string, () => void>
  )[name]?.();
}
const KEYS = {
  "cmd+w": "close",
  "cmd+alt+w": "closeAll",
  "cmd+m": "min",
  "cmd+alt+m": "minAll",
  "cmd+`": "next",
  "ctrl+alt+ArrowLeft": "goLeft",
  "ctrl+alt+ArrowRight": "goRight",
  "ctrl+alt+ArrowUp": "goUp",
  "ctrl+alt+ArrowDown": "goDown",
  "ctrl+alt+z": "layouts",
  "cmd+n": "new",
  "cmd+f": "find",
  "cmd+r": "refresh",
  "cmd+/": "help",
  ...(MAC ? { F11: "desktop" } : { F11: "full", "cmd+alt+d": "desktop", "cmd+q": "quit" }),
};
export function keys(extra: Record<string, (event: KeyboardEvent) => unknown>) {
  addEventListener(
    "keydown",
    (e) => {
      if (document.querySelector("dialog[open],.wel")) {
        if (["cmd+w", "cmd+n", "cmd+m"].includes(combo(e))) e.preventDefault();
        return;
      }
      const w = focused(),
        shell = !MAC && (e.target! as HTMLElement).closest?.(".xterm");
      let c = combo(e);
      if (e.key === "Tab" && (MAC ? e.altKey && !e.metaKey && !e.ctrlKey : e.ctrlKey)) {
        e.preventDefault();
        return switcher(e.shiftKey);
      }
      if (shell && !/^F\d/.test(e.key)) {
        if (!e.ctrlKey || !(e.shiftKey || e.altKey)) return;
        if (!/\+(\{|\}|\[|\]|c|v)$/.test(c)) c = c.replace("shift+", "").replace(/_$/, "-").replace(/\+\+$/, "+=");
      } // in a shell, Ctrl alone is the shell's
      if (typing(e) && !e.metaKey && !e.ctrlKey && !/^F\d/.test(e.key)) return;
      if (
        typing(e) &&
        /^cmd\+(alt\+)?(shift\+)?(a|c|v|x|z|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Backspace)$/.test(c) &&
        !(e.target! as HTMLElement).closest(".xterm")
      )
        return;
      const own = !document.querySelector(".spot") && w?.keys?.[c];
      if (own && own(e) !== "skip") {
        last = performance.now();
        e.preventDefault();
        return e.stopPropagation();
      }
      if (extra[c]) {
        last = performance.now();
        e.preventDefault();
        e.stopPropagation();
        return extra[c](e);
      }
      const k = KEYS[c as keyof typeof KEYS] || (!MAC && KEYS[c.replace("cmd+alt", "ctrl+alt") as keyof typeof KEYS]);
      if (k) {
        last = performance.now();
        e.preventDefault();
        e.stopPropagation();
        return run(k);
      }
      if (/^cmd\+[1-9]$/.test(c) && w) {
        const t = [...w.el.querySelectorAll('.wh [role="tab"]')],
          b = t.length ? t : [...w.el.querySelectorAll('.wb [role="tab"]')];
        if (b.length) {
          e.preventDefault();
          (b[+c.at(-1)! - 1] as HTMLElement)?.click();
        }
      }
    },
    true,
  );
}
