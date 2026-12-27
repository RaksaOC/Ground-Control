/* Tables, tabs, switches and meters. */
import { away, bar, fail, empty as nothing, waits } from "./states.js";
import type { Child, Table, TableOptions, ViewOptions } from "../models/ui.js";
import { menu } from "./dialogs.js";
import { fill, h, icon } from "./dom.js";
import { live } from "./live.js";

/* ---------- table: keeps its rows between updates, so hovering and selecting stay put ---------- */

/* empty: a line, or [line, { text, go }]. With `src` ("ctr") and `w` it waits for those live readings by itself; without, call wait() and fail(). */
export function table<T>({ cols, key, open, menu: mk, sort, empty = "Nothing here", rowClass, select, src, w }: TableOptions<T>): Table<T> {
  interface Row {
    tr: HTMLTableRowElement;
    tds: HTMLTableCellElement[];
    sig: unknown[];
    r: T;
  }
  let rows: T[] = [],
    shown: T[] = [],
    q = "",
    by = sort || [0, 1];
  const trs = new Map<string | number, Row>();
  const body = h("tbody"),
    none = h("div"),
    sk = h("tbody", { class: "tsk", hidden: true }),
    W = ["62%", "44%", "56%", "70%", "38%", "50%"];
  let bad: { e: unknown; again?: (() => unknown) | null } | null = null,
    hold = !src,
    now: string | undefined;
  sk.append(
    ...Array.from({ length: 14 }, (_, r) =>
      h(
        "tr",
        cols.map((c, i) => h("td", { class: c.r ? "r" : null }, bar(c.r ? 38 : W[(r + i * 2) % 6], 10))),
        mk && h("td"),
      ),
    ),
  );
  const head = h(
    "tr",
    cols.map((c, i) =>
      h(
        "th",
        { class: c.r ? "r" : null, style: c.w ? { width: c.w } : null },
        c.val
          ? h(
              "button",
              {
                onclick: () => {
                  by = [i, by[0] === i ? -by[1] : c.r ? -1 : 1];
                  draw();
                },
              },
              c.name,
            )
          : c.name,
      ),
    ),
    mk && h("th", { style: { width: "44px" } }),
  );
  const el = h("div", { class: "tw" }, h("table", { class: "t" }, h("thead", head), body, sk), none);
  function draw() {
    [...head.children].forEach((t, i) => t.setAttribute("aria-sort", by[0] === i ? (by[1] > 0 ? "ascending" : "descending") : "none"));
    const v = cols[by[0]].val,
      l = rows.filter(
        (r) =>
          !q ||
          cols.some(
            (c) =>
              c.val &&
              String(c.find ? c.find(r) : c.val(r))
                .toLowerCase()
                .includes(q),
          ),
      );
    if (v)
      l.sort((a: T, b: T) => {
        const x = v(a),
          y = v(b);
        return (
          (typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), "en", { numeric: true, sensitivity: "base" })) * by[1]
        );
      });
    shown = l;
    const seen = new Set<string | number>();
    l.forEach((r, i) => {
      const k = key(r);
      seen.add(k);
      let t = trs.get(k)!;
      if (!t) {
        t = { tr: h("tr", { tabindex: open ? "0" : null }), sig: [] as unknown[] } as Row;
        t.tds = cols.map((c) => h("td", { class: (c.r ? "r " : "") + (c.cls || "") }));
        t.tr.append(...t.tds);
        if (mk)
          t.tr.append(
            h(
              "td",
              h(
                "button",
                {
                  class: "ib more",
                  "aria-label": "More",
                  onclick: (e) => {
                    e.stopPropagation();
                    menu(e.currentTarget, mk(t.r));
                  },
                },
                icon("dots"),
              ),
            ),
          );
        if (open) {
          t.tr.addEventListener("click", (e) => {
            if (!(e.target as Element).closest("button,a,input") && !String(getSelection())) select ? select(t.r, e) : open(t.r);
          });
          if (select)
            t.tr.addEventListener("dblclick", (e) => {
              if (!(e.target as Element).closest("button,a,input")) open(t.r);
            });
          t.tr.addEventListener("keydown", (e) => {
            if (e.target !== t.tr) return;
            if (e.key === "Enter") open(t.r);
            const to =
              e.metaKey || e.altKey ? null : e.key === "ArrowDown" ? t.tr.nextSibling : e.key === "ArrowUp" ? t.tr.previousSibling : null;
            if (to) {
              e.preventDefault();
              (to as HTMLElement).focus();
              select?.(shown[[...body.children].indexOf(to as Element)], e);
            }
          });
        }
        if (mk)
          t.tr.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            menu(e, mk(t.r));
          });
        trs.set(k, t);
      }
      t.r = r;
      if (rowClass) t.tr.className = rowClass(r) || "";
      cols.forEach((c, n) => {
        const s = c.sig ? c.sig(r) : c.show ? null : c.val!(r);
        if (s !== null && t.sig[n] === s) return;
        t.sig[n] = s;
        const x = c.show ? c.show(r) : (s as Child);
        if ((x as Node)?.nodeType || Array.isArray(x)) fill(t.tds[n], x);
        else if (t.tds[n].textContent !== String(x ?? "")) t.tds[n].textContent = (x ?? "") as string;
      });
      if (body.children[i] !== t.tr) body.insertBefore(t.tr, body.children[i] || null);
    });
    for (const [k, t] of trs)
      if (!seen.has(k)) {
        t.tr.remove();
        trs.delete(k);
      }
    const st = l.length ? "" : bad ? bad : q && rows.length ? "match" : hold ? "wait" : (src && waits(src)) || "empty",
      id: string = st === "away" ? st + live.conn.state : st === "empty" && typeof empty === "function" ? st + empty()[0] : (st as string);
    sk.hidden = st !== "wait";
    if (id === now) return;
    now = id;
    none.hidden = !st || st === "wait";
    if (!none.hidden)
      fill(
        none,
        bad
          ? fail(bad.e, bad.again!)
          : st === "match"
            ? nothing("No match", { small: true })
            : st === "away"
              ? away()
              : nothing(...([typeof empty === "function" ? empty() : empty].flat() as [string, ViewOptions?])),
      );
  }
  if (w && src) w.on("conn", draw);
  return {
    el,
    set(r) {
      rows = r;
      bad = null;
      hold = false;
      draw();
    },
    wait() {
      rows = [];
      bad = null;
      hold = true;
      draw();
    },
    fail(e, again) {
      rows = [];
      bad = { e, again };
      draw();
    },
    find(t) {
      q = t.trim().toLowerCase();
      draw();
    },
    get rows() {
      return rows;
    },
    get shown() {
      return shown;
    },
    focus: (r) => trs.get(key(r))?.tr.focus(),
    draw,
  };
}
export const finder = (fn: (text: string) => unknown, ph = "Search") => {
  const i: HTMLInputElement = h("input", {
    type: "search",
    placeholder: ph,
    "aria-label": ph,
    spellcheck: "false",
    oninput: () => fn(i.value),
  });
  return Object.assign(h("label", { class: "srch" }, icon("search", 14), i), { input: i });
};
export function tabs(list: Child[], pick: (index: number) => unknown, now = 0) {
  const el = h(
    "div",
    { class: "seg", role: "tablist" },
    list.map((t, i) => h("button", { role: "tab", onclick: () => set(i) }, t)),
  ) as HTMLDivElement & { set(index: number): void };
  const set = (i: number) => {
    [...el.children].forEach((b, n) => b.setAttribute("aria-selected", n === i));
    pick(i);
  };
  [...el.children].forEach((b, n) => b.setAttribute("aria-selected", n === now));
  el.set = set;
  return el;
}
export const sw = (on: unknown, fn: (on: boolean, button: HTMLButtonElement) => unknown, label: string) => {
  const b = h(
    "button",
    {
      class: "tog",
      role: "switch",
      "aria-checked": String(!!on),
      "aria-label": label,
      onclick: () => {
        const v = b.getAttribute("aria-checked") !== "true";
        b.setAttribute("aria-checked", v);
        fn(v, b);
      },
    },
    h("i"),
  );
  return b;
};
export const meter = (v: number, warn = 80, bad = 92) =>
  h(
    "span",
    { class: "meter " + (v >= bad ? "bad" : v >= warn ? "warn" : "") },
    h("i", { style: { width: Math.min(100, Math.max(0, v)) + "%" } }),
  );
