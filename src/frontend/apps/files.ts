import {
  h,
  live,
  gc,
  fill,
  icon,
  btn,
  table,
  finder,
  act,
  sure,
  ask,
  menu,
  bytes,
  when,
  oops,
  toast,
  copy,
  inPast,
  meta,
} from "../lib/core.js";
import { open } from "../shell/wm.js";
import { logView } from "./logs.js";
import { skel, empty as nothing, load as loading } from "../lib/states.js";
import type { DesktopApp, MenuEntry, WinArgs, Win } from "../models/ui.js";
import type { FileEntry, FileText, OpName, OpArgs } from "../../models/ops.js";
const join = (d: string, n: string) => (d === "/" ? "" : d) + "/" + n,
  up = (p: string) => p.replace(/\/[^/]*$/, "") || "/";
export function textarea(text: string, change: (() => void) | null, save?: (() => Promise<void>) | null) {
  const nums = h("pre", { class: "code", "aria-hidden": "true" }),
    t = h("textarea", { class: "code", spellcheck: "false", wrap: "off", "aria-label": "Text", value: text }),
    el = h("div", { class: "ed" }, nums, t);
  let n = 0;
  const size = () => {
    const c = t.value.split("\n").length;
    if (c !== n) {
      n = c;
      nums.textContent = Array.from({ length: c }, (_, i) => i + 1).join("\n");
    }
    t.style.height = Math.max(c * 19.375 + 54, 100) + "px";
    t.style.minWidth = "0";
    t.style.minWidth = t.scrollWidth > t.clientWidth + 1 ? t.scrollWidth + "px" : "0";
  };
  t.addEventListener("input", () => {
    size();
    change?.();
  });
  t.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      document.execCommand("insertText", false, "  ");
    }
    if (meta(e) && e.key === "s") {
      e.preventDefault();
      save?.();
    }
  });
  setTimeout(size);
  return {
    el,
    get value() {
      return t.value;
    },
    focus: () => t.focus(),
  };
}
export const editor = {
  id: "editor",
  name: "Editor",
  icon: "edit",
  hue: 20,
  w: 820,
  h: 600,
  multi: true,
  same: (a: WinArgs, b: WinArgs) => a.path === b.path,
  async open(w: Win, { path, root }: { path: string; root?: boolean }) {
    const name = path.split("/").pop();
    w.setTitle(name!);
    w.title.title = path;
    const r = await new Promise<FileText>((ok) =>
      loading(
        w.body,
        () => skel.text(22),
        () => gc.op("files.read", { path, root }),
        ok,
      ),
    );
    w.tools.append(
      btn(
        "Live",
        () => {
          if (live1) {
            live1.stop();
            live1 = null;
            fill(w.body, was);
          } else {
            was = w.body.firstChild;
            live1 = logView(w, "file", { path, root });
            fill(w.body, live1.el);
          }
        },
        { icon: "logs", title: "Follow new lines" },
      ),
    );
    let live1: ReturnType<typeof logView> | null = null,
      was: ChildNode | null;
    if (r.image)
      return fill(
        w.body,
        h(
          "div",
          { class: "pad", style: { display: "grid", "place-items": "center" } },
          h("img", {
            src: `data:image/${/svg$/i.test(path) ? "svg+xml" : path.split(".").pop()!.toLowerCase().replace("jpg", "jpeg")};base64,${r.image}`,
            alt: name,
            style: { "max-width": "100%", "max-height": "100%" },
          }),
        ),
      );
    if (r.text == null)
      return fill(
        w.body,
        nothing(r.big ? "This file is too big to show" : "This isn't a text file", {
          text: r.big ? "It is over 3 MB." : "",
          go: ["Download", () => gc.download("file", { path, root }, name!).catch(oops)],
        }),
      );
    let text = r.text;
    const save = async () => {
        const v = ed.value;
        if (v !== text && (await act("files.write", { path, root, text: v }, "Saved", s))) {
          text = v;
          s.disabled = ed.value === text;
        }
      },
      ed = textarea(
        text,
        () => {
          s.disabled = ed.value === text;
        },
        save,
      ),
      s = btn("Save", save, { kind: "primary", disabled: true, title: "Save  ⌘S" });
    let from = 0;
    const f = finder(() => {
        from = 0;
      }, "Find"),
      next = () => {
        const q = f.input.value.toLowerCase(),
          t = ed.el.querySelector("textarea"),
          l = t!.value.toLowerCase();
        if (!q) return;
        let i = l.indexOf(q, from);
        if (i < 0) i = l.indexOf(q);
        if (i < 0) return toast("No match");
        from = i + q.length;
        t!.setSelectionRange(i, from);
        ed.el.scrollTop = Math.max(0, l.slice(0, i).split("\n").length * 19.375 - ed.el.clientHeight / 2);
        t!.focus();
      };
    f.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        next();
      }
    });
    w.keys = { "cmd+g": next, "cmd+s": () => save() };
    w.tools.prepend(f);
    w.tools.append(s);
    w.guard = async () =>
      ed.value === text || !!(await sure("Close without saving?", "Your changes to " + name + " will be lost.", "Close"));
    fill(w.body, ed.el);
  },
};
/** What was copied or cut, by path. */
interface Clip {
  l: { p: string; n: string }[];
  cut?: boolean;
}
export default {
  id: "files",
  name: "Files",
  icon: "folder",
  hue: 230,
  w: 960,
  h: 600,
  multi: true,
  same: () => true,
  open(w, args) {
    let path = "~",
      root = false,
      list: FileEntry[] = [],
      hid = true,
      sel = new Set<string>(),
      hist: string[] = [],
      clip: Clip | null = null,
      mark_: string | null = null,
      ql: HTMLDivElement | null = null;
    const crumbs = h("div", { class: "crumbs" }),
      f = finder((v) => t.find(v)),
      rb = btn(
        "Admin",
        async () => {
          root = !root;
          rb.classList.toggle("primary", root);
          load(path);
        },
        { icon: "lock", title: "See and change files that belong to the system" },
      );
    const t = table<FileEntry>({
      key: (e) => e.n,
      sort: [0, 1],
      empty: () =>
        list.length
          ? [
              "Only hidden files here",
              {
                go: [
                  "Show them",
                  () => {
                    hid = true;
                    draw();
                  },
                ],
              },
            ]
          : ["This folder is empty", { text: "Drop files here to upload them.", go: ["Upload…", () => send()] }],
      rowClass: (e) => (sel.has(e.n) ? "on" : ""),
      open: (e) => go(e),
      select: (e, ev) => pick(e, ev),
      menu: (e) => {
        if (!sel.has(e.n)) pick(e);
        return items(e);
      },
      cols: [
        {
          name: "Name",
          val: (e) => (e.k === "dir" || e.d ? "\0" : "") + e.n,
          find: (e) => e.n,
          sig: (e) => e.n + e.k,
          show: (e) =>
            h(
              "span",
              { class: "fn " + (e.k === "dir" || e.d ? "dir" : "file") },
              icon(e.k === "dir" || e.d ? "folder" : "file", 17),
              h("span", e.n),
              e.to && h("small", { class: "mut" }, "→ " + e.to),
            ),
        },
        {
          name: "Size",
          r: true,
          val: (e) => (e.k === "dir" ? -1 : e.s),
          show: (e) => (e.k === "dir" ? "" : bytes(e.s)),
          sig: (e) => e.s,
          w: "90px",
        },
        { name: "Changed", val: (e) => e.m, show: (e) => when(e.m * 1000), sig: (e) => e.m, w: "150px" },
        { name: "Owner", val: (e) => e.u, w: "90px" },
        { name: "Access", val: (e) => e.p, cls: "mono", w: "104px" },
      ],
    });
    // one click picks, two open, like in Finder
    const pick = (e: FileEntry, ev?: MouseEvent | KeyboardEvent) => {
        if (!e) return;
        if (ev && meta(ev)) sel.has(e.n) ? sel.delete(e.n) : sel.add(e.n);
        else if (ev?.shiftKey && mark_) {
          const l = t.shown.map((x) => x.n),
            a = l.indexOf(mark_),
            b = l.indexOf(e.n);
          sel = new Set(l.slice(Math.min(a, b), Math.max(a, b) + 1));
        } else sel = new Set([e.n]);
        if (!ev?.shiftKey) mark_ = e.n;
        t.draw();
        if (ql) look(e);
      },
      picked = () => list.filter((e) => sel.has(e.n)),
      one = () => (sel.size === 1 ? picked()[0] : null);
    const shut = () => {
      ql?.remove();
      ql = null;
    };
    async function look(e: FileEntry) {
      // quick look: a peek without opening anything
      const box = h("div", { class: "qlb" }),
        el = h(
          "div",
          { class: "ql glass", role: "dialog", "aria-label": e.n },
          h(
            "header",
            h("b", e.n),
            h("small", e.k === "dir" ? "Folder" : bytes(e.s)),
            h("span", { class: "sp" }),
            btn("Open", () => {
              shut();
              go(e);
            }),
            h("button", { class: "ib", "aria-label": "Close", onclick: shut }, icon("x", 14)),
          ),
          box,
        );
      if (ql) el.style.animation = "none";
      ql?.remove();
      w.body.append((ql = el));
      if (e.k === "dir" || e.d) return fill(box, nothing(e.n, { text: "Changed " + when(e.m * 1000) }));
      if (e.s > 3e6) return fill(box, nothing("Too big to preview", { text: bytes(e.s) }));
      loading(
        box,
        () => skel.text(14),
        () => gc.op("files.read", { path: join(path, e.n), root }),
        (r) =>
          fill(
            box,
            r.image
              ? h("img", {
                  alt: e.n,
                  src: `data:image/${/svg$/i.test(e.n) ? "svg+xml" : e.n.split(".").pop()!.toLowerCase().replace("jpg", "jpeg")};base64,${r.image}`,
                })
              : r.text != null
                ? h("pre", { class: "pre code" }, r.text.slice(0, 60000) || " ")
                : nothing("No preview", { text: "This kind of file can't be shown here." }),
          ),
        { stale: () => ql !== el },
      );
    }
    const rename = async (e: FileEntry) => {
        const r = await ask("Rename", [{ key: "n", label: "Name", value: e.n }]);
        if (r && r.n !== e.n) {
          if (r.n.includes("/")) return toast("A name can't contain /", "bad");
          A("files.move", { from: join(path, e.n), to: join(path, r.n) });
        }
      },
      free = (n: string) => {
        const has = new Set(list.map((e) => e.n));
        if (!has.has(n)) return n;
        const i = n.lastIndexOf(".") > 0 ? n.lastIndexOf(".") : n.length;
        for (let k = 1; ; k++) {
          const x = n.slice(0, i) + " copy" + (k > 1 ? " " + k : "") + n.slice(i);
          if (!has.has(x)) return x;
        }
      };
    const take = (l: FileEntry[], cut?: boolean) => {
        if (!l.length) return "skip";
        clip = { l: l.map((e) => ({ p: join(path, e.n), n: e.n })), cut };
        toast((l.length > 1 ? l.length + " items" : l[0].n) + (cut ? " ready to move" : " copied"));
      },
      what = () => (clip!.l.length > 1 ? clip!.l.length + " items" : clip!.l[0].n);
    const paste = async (c: Clip | null = clip) => {
      if (!c) return;
      for (const x of c.l) {
        if (c.cut && x.p === join(path, x.n)) continue;
        if ((await act(c.cut ? "files.move" : "files.copy", { from: x.p, to: join(path, c.cut ? x.n : free(x.n)), root })) === false) break;
        if (!c.cut) list.push({ n: x.n } as FileEntry);
      }
      if (c === clip && c.cut) clip = null;
      re();
    };
    const mkdir = async () => {
        const r = await ask("New folder", [{ key: "n", label: "Name" }], "Create");
        if (r) A("files.mkdir", { path: join(path, r.n) });
      },
      back = () => hist.length && load(hist.pop()!).then(() => hist.pop());
    const go = (e: FileEntry) => (e.k === "dir" || e.d ? load(join(path, e.n)) : open("editor", { path: join(path, e.n), root }));
    const re = () => load(path, true),
      A = <K extends OpName>(n: K, a: Omit<OpArgs<K>, "root">, d?: string) =>
        act(n, { ...a, root } as unknown as OpArgs<K>, d).then((r) => {
          if (r) re();
        });
    const trash = async (ns: string[]) => {
      const r = await sure(
        `Move ${ns.length > 1 ? ns.length + " items" : ns[0]} to the trash?`,
        "The trash is a folder on the server. You can take things back out until you empty it.",
        "Move to trash",
      );
      if (r) {
        sel.clear();
        A("files.trash", { paths: ns.map((n) => join(path, n)) }, "Moved to the trash");
      }
    };
    const items = (e: FileEntry): MenuEntry[] => {
      const p = join(path, e.n),
        d = e.k === "dir";
      return [
        { label: "Open", icon: d ? "folder" : "file", k: "⌘↓", run: () => go(e) },
        { label: "Quick look", icon: "eye", k: "Space", run: () => look(e) },
        d && { label: "Terminal here", icon: "term", run: () => open("terminal", { cwd: p }, true) },
        {
          label: d ? "Download as .tar.gz" : "Download",
          icon: "down",
          run: () =>
            gc
              .download(d ? "folder" : "file", { path: p, root }, e.n + (d ? ".tar.gz" : ""))
              .then((r) => r && toast("Downloaded", "ok"), oops),
        },
        "-",
        { label: "Rename…", icon: "edit", k: "↩", run: () => rename(e) },
        { label: "Copy", icon: "copy", k: "⌘C", run: () => take(picked()) },
        { label: "Cut", icon: "link", k: "⌘X", run: () => take(picked(), true) },
        { label: "Duplicate", icon: "copy", k: "⌘D", run: () => paste({ l: [{ p, n: e.n }] }) },
        {
          label: "Permissions…",
          icon: "lock",
          run: async () => {
            const r = await ask("Permissions of " + e.n, [{ key: "m", label: "Numbers for owner, group, others", value: e.o, mono: true }]);
            if (r) A("files.chmod", { path: p, mode: r.m }, "Changed");
          },
        },
        { label: "Copy its path", icon: "link", run: () => copy(p) },
        d && {
          label: "How big is it?",
          icon: "disk",
          run: async () => {
            toast("Counting…");
            const n = await act("files.size", { path: p, root });
            if (n !== false) toast(e.n + " is " + bytes(+n!), "ok");
          },
        },
        "-",
        { label: "Move to trash", icon: "trash", k: "⌘⌫", bad: true, run: () => trash(sel.has(e.n) && sel.size > 1 ? [...sel] : [e.n]) },
      ];
    };
    const here = (): MenuEntry[] => [
      { label: "New folder…", icon: "folder", k: "⇧⌘N", run: mkdir },
      {
        label: "New file…",
        icon: "file",
        run: async () => {
          const r = await ask("New file", [{ key: "n", label: "Name" }], "Create");
          if (r) A("files.create", { path: join(path, r.n) });
        },
      },
      { label: "Upload…", icon: "up", run: () => send() },
      clip && { label: "Paste " + what(), icon: "copy", k: "⌘V", run: () => paste() },
      "-",
      { label: "Terminal here", icon: "term", run: () => open("terminal", { cwd: path }, true) },
      {
        label: "Show hidden files",
        icon: "eye",
        k: "⇧⌘.",
        on: hid,
        run: () => {
          hid = !hid;
          draw();
        },
      },
    ];
    const send = (files?: string[]) =>
      inPast() ||
      gc.upload(path, root, files).then(
        (n) => {
          if (n) {
            toast(n > 1 ? n + " files uploaded" : "Uploaded", "ok");
            re();
          }
        },
        (e) => {
          oops(e);
          re();
        },
      );
    const draw = () => t.set(list.filter((e) => hid || !e.n.startsWith(".")));
    let turn = 0;
    async function load(p: string, same?: boolean) {
      const n = ++turn,
        late = !same && setTimeout(() => n === turn && t.wait(), 180);
      try {
        const r = await gc.op("files.list", { path: p, root });
        clearTimeout(late as number);
        if (n !== turn) return;
        if (!same && path !== "~" && path !== r.path) hist.push(path);
        path = r.path;
        list = r.list;
        sel.clear();
        shut();
        f.input.value = "";
        t.find("");
        draw();
        if (!same) t.el.scrollTop = 0;
        if (r.total > 4000) toast("Showing 4,000 of " + r.total);
        const ps = path.split("/").filter(Boolean);
        fill(
          crumbs,
          h("button", { onclick: () => load("/") }, icon("server", 14)),
          ps.map((x, i) => [h("span", "/"), h("button", { onclick: () => load("/" + ps.slice(0, i + 1).join("/")) }, x)]),
        );
        crumbs.scrollLeft = 1e5;
        w.setTitle(ps.at(-1) || "Server");
        mark();
      } catch (e) {
        clearTimeout(late as number);
        if (n !== turn) return;
        if (path === "~" || ["off", "none"].includes(live.conn.state)) t.fail(e, () => load(p));
        else {
          draw();
          oops(e);
        }
      }
    }
    const home = () => live.info?.home || "/root",
      side = h("div", { class: "splitl" }),
      places = () => [
        ["Home", home(), "home"],
        ["Apps", live.settings.paths.stacks.replace("~", home()), "apps"],
        ["Logs", "/var/log", "logs"],
        ["Settings", "/etc", "gear"],
        ["Everything", "/", "server"],
        ["Trash", home() + "/.ground-control-trash", "trash"],
      ];
    const mark = () =>
      fill(
        side,
        places().map(([n, p, i]) =>
          h(
            "button",
            {
              class: "nav" + (path === p ? " on" : ""),
              onclick: () => load(p),
              oncontextmenu: (e) => {
                if (n !== "Trash") return;
                e.preventDefault();
                menu(e, [{ label: "Empty trash…", icon: "trash", bad: true, run: empty }]);
              },
            },
            icon(i),
            h("span", n),
          ),
        ),
        path.startsWith(home() + "/.ground-control-trash") && btn("Empty trash", empty, { icon: "trash" }),
      );
    const empty = async () => {
      const n = await act("files.trashInfo");
      if (n === false) return;
      if (
        await sure("Empty the trash?", "This deletes " + bytes(+n! || 0) + " for good. It can't be undone.", "Empty trash", {
          type: "empty",
        })
      ) {
        await act("files.emptyTrash", {}, "The trash is empty");
        load(home());
      }
    };
    t.el.addEventListener("click", (e) => {
      if (!(e.target! as HTMLElement).closest("tr")) {
        sel.clear();
        t.draw();
        shut();
      }
    });
    w.keys = {
      " ": () => {
        if (ql) return shut();
        const e = one();
        return e && !document.activeElement?.closest("button") ? void look(e) : "skip";
      },
      Escape: () => (ql ? shut() : "skip"),
      "cmd+ArrowDown": () => {
        const e = one();
        if (e) go(e);
      },
      "cmd+ArrowUp": () => load(up(path)),
      "cmd+[": back,
      Enter: () => {
        if (document.activeElement?.tagName !== "TR") return "skip";
        const e = one();
        if (e) rename(e);
      },
      "cmd+c": () => take(picked()),
      "cmd+x": () => take(picked(), true),
      "cmd+v": () => paste(),
      "cmd+d": () => {
        const l = picked();
        if (l.length) paste({ l: l.map((e) => ({ p: join(path, e.n), n: e.n })) });
      },
      "cmd+Backspace": () => {
        if (sel.size) trash([...sel]);
      },
      "cmd+shift+n": mkdir,
      "cmd+shift+g": async () => {
        const r = await ask("Go to folder", [{ key: "p", label: "Path", value: path, mono: true }], "Go");
        if (r) load(r.p);
      },
      "cmd+shift+.": () => {
        hid = !hid;
        draw();
      },
      "cmd+a": () => {
        sel = new Set(t.shown.map((e) => e.n));
        t.draw();
      },
      ArrowDown: () => {
        if (document.activeElement?.closest("tr,button")) return "skip";
        const e = one() || t.shown[0];
        if (e) {
          t.focus(e);
          pick(e);
        }
      },
    };
    t.el.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      menu(e, here());
    });
    const right = h("div", { class: "splitr" }, t.el);
    right.addEventListener("dragover", (e) => {
      if ([...e.dataTransfer!.types].includes("Files")) right.classList.add("drop");
    });
    right.addEventListener("dragleave", () => right.classList.remove("drop"));
    right.addEventListener("drop", (e) => {
      right.classList.remove("drop");
      const l = [...e.dataTransfer!.files].map((x) => gc.pathOf(x)).filter(Boolean);
      if (l.length) send(l);
    });
    w.tools.append(
      btn("", back, { icon: "left", name: "Back" }),
      btn("", () => load(up(path)), { icon: "upd", name: "Up one folder" }),
      crumbs,
      f,
      rb,
      btn("", (e) => menu(e.currentTarget, here()), { icon: "plus", name: "New or upload" }),
      btn("", re, { icon: "redo", name: "Refresh" }),
    );
    w.body.append(h("div", { class: "split", style: { "--sw": "168px" } }, side, right));
    w.reuse = (a) => a.path && load(a.path);
    mark();
    load(args.path || "~");
  },
} satisfies DesktopApp;
