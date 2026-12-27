import {
  h,
  live,
  gc,
  fill,
  icon,
  btn,
  tabs,
  bytes,
  num,
  oops,
  toast,
  sure,
  sw,
  pill,
  menu,
  dialog,
  when,
  inPast,
  saveSettings,
  meta,
  K,
} from "../lib/core.js";
import { open } from "../shell/wm.js";
import { textarea } from "./files.js";
import { kind as label, nice as nice_ } from "../services/brain.js";
import { skel, empty, fail, away, waits, load as loading } from "../lib/states.js";
import type { DesktopApp, Win, DialogButton, MenuEntry } from "../models/ui.js";
import type { Container } from "../../models/live.js";
import type { DatabaseDownload, OpArgs, OpResult } from "../../models/ops.js";
import type { BackupOverview, BackupPlan, DatabaseKind } from "../../models/settings.js";
const kind = (c: Container) => (({ PostgreSQL: "pg", MongoDB: "mongo", Redis: "redis" }) as Record<string, string>)[label(c)],
  nice = (c: Pick<Container, "name">) => nice_(c.name),
  OWN = ["postgres", "admin", "config", "local"];
const grid = (rows: string[][]) =>
  h(
    "div",
    { class: "tw" },
    h(
      "table",
      { class: "t data" },
      h(
        "thead",
        h(
          "tr",
          rows[0].map((c) => h("th", c)),
        ),
      ),
      h(
        "tbody",
        rows.slice(1).map((r) =>
          h(
            "tr",
            r.map((v) =>
              h("td", { class: v === "NULL" ? "nullv" : null, title: v.length > 40 ? v.slice(0, 2000) : null }, v.slice(0, 400)),
            ),
          ),
        ),
      ),
    ),
    rows.length < 2 && empty("No rows", { small: true }),
  );
export default {
  id: "databases",
  needs: "docker",
  name: "Databases",
  icon: "db",
  hue: 130,
  w: 1020,
  h: 640,
  open(w, args) {
    const T = ["Browse", "Backups"],
      side = h("div", { class: "splitl" }),
      main = h("div", { class: "splitr" }),
      browse = h("div", { class: "split", style: { "--sw": "250px" } }, side, main),
      bk = backups(w),
      seg = tabs(T, (i) => {
        fill(w.body, i ? bk.el : browse);
        bk.show(!!i);
      });
    w.tools.append(
      seg,
      btn(
        "",
        () =>
          bk.el.isConnected
            ? bk.load()
            : cur && cur.k !== "redis" && cur.db
              ? pick(
                  live.ctr.find((c) => c.name === cur!.c)!,
                  cur.db,
                )
              : draw(),
        { icon: "redo", name: "Refresh" },
      ),
    );
    w.reuse = (a) => T.includes(a.tab!) && seg.set(T.indexOf(a.tab!));
    let cur: OpenDatabase | null = null,
      dbs: Databases = [],
      sig: string | undefined;
    const idle = () => {
      const st = waits("ctr"),
        l = live.ctr.filter(kind);
      fill(
        main,
        st === "away" && !l.length
          ? away()
          : st === "wait"
            ? skel.grid(10, 3)
            : !l.length
              ? empty("No databases yet", {
                  text: "PostgreSQL, MongoDB and Redis containers show up here.",
                  go: ["New app", () => open("newapp")],
                })
              : l.some((c) => c.state === "running")
                ? empty("Choose a database")
                : empty("No databases are running", { text: "Start one in Containers.", go: ["Containers", () => open("containers")] }),
      );
    };
    const draw = () => {
      const all = live.ctr.filter(kind),
        l = all.filter((c) => c.state === "running"),
        off = all.filter((c) => c.state !== "running");
      fill(
        side,
        l.map((c) => [
          h("div", { class: "nh" }, nice(c) + (nice(c).startsWith(label(c)) ? "" : "  ·  " + label(c))),
          cur?.c === c.name
            ? dbs.map(([n, s]) =>
                h(
                  "button",
                  { class: "nav" + (cur!.db === n ? " on" : ""), onclick: () => pick(c, n) },
                  icon("db"),
                  h("span", n),
                  h("small", s ? bytes(+s) : ""),
                ),
              )
            : h("button", { class: "nav", onclick: () => list(c) }, icon("right"), h("span", "Open")),
        ]),
        !all.length && waits("ctr") === "wait" && skel.nav(6),
        off.length > 0 && h("div", { class: "nh" }, "Not running"),
        off.map((c) =>
          h(
            "button",
            { class: "nav mut", title: "Show it in Containers", onclick: () => open("containers", { name: c.name }) },
            icon("db"),
            h("span", nice(c)),
          ),
        ),
      );
      if (!cur) idle();
    };
    async function list(c: Container): Promise<unknown> {
      const k = kind(c);
      fill(main, skel.grid(10, 3));
      try {
        if (k === "redis") {
          dbs = [["Keys", 0]];
          cur = { c: c.name, k, db: "Keys" };
          draw();
          return redis(c);
        }
        const r = await gc.op((k + ".dbs") as "pg.dbs", { c: c.name });
        dbs = r;
        cur = { c: c.name, k, db: null };
        draw();
        if (!r.length) return fill(main, empty("No databases in it yet"));
        pick(c, (r.find((x) => !OWN.includes(x[0])) || r[0])[0]);
      } catch (e) {
        fill(
          main,
          fail(e, () => list(c)),
        );
      }
    }
    async function pick(c: Container, db: string): Promise<unknown> {
      const k = kind(c);
      cur = { c: c.name, k, db };
      draw();
      fill(main, skel.grid(10, 3));
      let ts: Tables;
      try {
        ts = await gc.op((k + ".tables") as "pg.tables", { c: c.name, db });
      } catch (e) {
        return (
          cur.db === db &&
          fill(
            main,
            fail(e, () => pick(c, db)),
          )
        );
      }
      if (cur.db !== db || cur.c !== c.name) return;
      const pane = h("div", { class: "splitr", style: { flex: 1 } }),
        save = btn(
          "Back up",
          async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            try {
              const r = await gc.download(
                k as DatabaseDownload,
                { c: c.name, db },
                `${db}-${new Date().toISOString().slice(0, 10)}.${k === "pg" ? "dump" : "archive.gz"}`,
              );
              if (r) toast("Saved " + bytes(r.bytes) + " on this computer", "ok");
            } catch (x) {
              oops(x);
            }
            b.disabled = false;
          },
          { icon: "down", title: "Save a copy on this computer" },
        ),
        T = k === "pg" ? ["Tables", "Query"] : ["Collections"];
      const seg = tabs(T, (i) => (i ? query() : tables()));
      fill(
        main,
        h(
          "div",
          { class: "bari" },
          h("b", db),
          seg,
          h("span", { class: "sp" }),
          btn("Shell", () => open("terminal", { container: c.name }, true), { icon: "term" }),
          save,
        ),
        pane,
      );
      function tables() {
        const norm = ts.map((t): TableInfo =>
          k === "pg"
            ? { s: t[0], n: t[1], size: bytes(+t[2]), rows: +t[3], view: t[4] !== "r" && t[4] !== "p" }
            : { n: t[0], rows: t[1] as unknown as number },
        );
        fill(
          pane,
          h(
            "div",
            { class: "tw" },
            h(
              "table",
              { class: "t" },
              h("thead", h("tr", h("th", "Name"), k === "pg" && h("th", { class: "r" }, "Size"), h("th", { class: "r" }, "Rows, about"))),
              h(
                "tbody",
                norm.map((t) =>
                  h(
                    "tr",
                    { tabindex: "0", onclick: () => rows(t), onkeydown: (e) => e.key === "Enter" && rows(t) },
                    h(
                      "td",
                      h(
                        "span",
                        { class: "fn" },
                        icon("db"),
                        (t.s && t.s !== "public" ? t.s + "." : "") + t.n,
                        t.view && h("span", { class: "tagx" }, "view"),
                      ),
                    ),
                    k === "pg" && h("td", { class: "r" }, t.size),
                    h("td", { class: "r" }, num(t.rows)),
                  ),
                ),
              ),
            ),
            !norm.length && empty(k === "pg" ? "No tables yet" : "No collections yet", { text: `${db} is empty.` }),
          ),
        );
      }
      async function rows(t: TableInfo, offset = 0, filter = ""): Promise<void> {
        const body = h("div", { class: "splitr", style: { flex: 1 } }),
          step = k === "pg" ? 100 : 50,
          fi: HTMLInputElement | false =
            k === "mongo" &&
            h("input", {
              class: "in mono",
              style: { width: "300px" },
              value: filter,
              placeholder: '{"name":"Dara"}',
              "aria-label": "Filter",
              onkeydown: (e) => {
                if (e.key === "Enter") rows(t, 0, (fi as HTMLInputElement).value);
              },
            }),
          next = btn("", () => rows(t, offset + step, filter), { icon: "right", name: "Next", disabled: true });
        fill(
          pane,
          h(
            "div",
            { class: "bari" },
            btn("", tables, { icon: "left", name: "All tables" }),
            h("b", t.n),
            fi,
            k === "pg" &&
              btn("Columns", async () => {
                try {
                  fill(
                    body,
                    grid([
                      ["Column", "Type", "Can be empty", "Default"],
                      ...(await gc.op("pg.columns", { c: c.name, db, schema: t.s!, table: t.n })),
                    ]),
                  );
                } catch (e) {
                  oops(e);
                }
              }),
            h("span", { class: "sp" }),
            h("span", { class: "mut" }, `${offset + 1} to ${offset + step}`),
            btn("", () => rows(t, Math.max(0, offset - step), filter), { icon: "left", name: "Previous", disabled: !offset }),
            next,
          ),
          body,
        );
        loading(
          body,
          () => (k === "pg" ? skel.grid(14, 5) : skel.text()),
          () => gc.op((k + ".rows") as "pg.rows", { c: c.name, db, schema: t.s, table: t.n, offset, filter } as OpArgs<"pg.rows">),
          (r) => {
            if (k === "pg") {
              fill(body, r.length > 1 ? grid(r) : empty("No rows", { text: offset ? "That was the last page." : "" }));
              next.disabled = r.length < 101;
            } else {
              fill(
                body,
                r.length
                  ? h("div", { class: "pre code" }, r.map((d) => JSON.stringify(d, null, 2)).join("\n\n"))
                  : empty(filter ? "Nothing matches" : "No documents", { text: filter || "" }),
              );
              next.disabled = r.length < 50;
            }
          },
        );
      }
      function query() {
        const ed = textarea("select ", null, null),
          out = h(
            "div",
            { class: "splitr", style: { flex: 1, "border-top": "1px solid var(--nb)" } },
            empty("Results show up here", { small: true, text: K("⌘Return runs it") }),
          ),
          info = h("span", { class: "mut" });
        let write = false;
        ed.el.style.flex = "0 0 34%";
        const run = async () => {
            const q = String(getSelection()).trim() && ed.el.contains(getSelection()!.anchorNode) ? String(getSelection()) : ed.value;
            if (!q.trim()) return;
            if (write && !(await sure("Run this with changes allowed?", q.trim().slice(0, 300), "Run"))) return;
            b.disabled = true;
            info.textContent = "Running…";
            fill(out, skel.grid(8, 4));
            try {
              const r = await gc.op(write ? "pg.write" : "pg.query", { c: c.name, db, sql: q });
              fill(out, r.rows.length ? grid(r.rows) : empty("Done", { small: true }));
              info.textContent = `${num(Math.max(0, r.rows.length - 1))}${r.more ? "+" : ""} rows, ${(r.ms / 1000).toFixed(1)} s`;
            } catch (e) {
              fill(out, h("pre", { class: "pre code bad-t" }, (e as Error).message));
              info.textContent = "";
            }
            b.disabled = false;
          },
          b = btn("Run", run, { icon: "play", kind: "primary" });
        ed.el.addEventListener("keydown", (e) => {
          if (meta(e) && e.key === "Enter") {
            e.preventDefault();
            run();
          }
        });
        fill(
          pane,
          h(
            "div",
            { class: "bari" },
            b,
            info,
            h("span", { class: "sp" }),
            h("span", "Allow changes"),
            sw(
              false,
              (v) => {
                write = v;
              },
              "Allow changes",
            ),
          ),
          ed.el,
          out,
        );
        ed.focus();
      }
      tables();
    }
    async function redis(c: Container) {
      const keys = h("div", { class: "splitl" }),
        val = h("div", { class: "splitr" }, empty("Choose a key")),
        info = h("span", { class: "mut" }),
        f: HTMLInputElement = h("input", {
          class: "in mono",
          placeholder: "user:*",
          style: { width: "200px" },
          "aria-label": "Pattern",
          onkeydown: (e) => e.key === "Enter" && load(),
        });
      const load = () =>
        loading(
          keys,
          () => skel.nav(9),
          () => gc.op("redis.keys", { c: c.name, match: f.value || "*" }),
          (l) => {
            fill(
              keys,
              l.sort().map((k) =>
                h(
                  "button",
                  {
                    class: "nav",
                    onclick: () =>
                      loading(
                        val,
                        () => skel.text(8),
                        () => gc.op("redis.get", { c: c.name, key: k }),
                        (r) => {
                          fill(
                            val,
                            h(
                              "div",
                              { class: "bari" },
                              h("b", { class: "mono" }, k),
                              h("span", { class: "tagx" }, r.type),
                              h("span", { class: "mut" }, +r.ttl > 0 ? "goes away in " + r.ttl + " s" : ""),
                            ),
                            h("pre", { class: "pre code" }, r.value),
                          );
                        },
                      ),
                  },
                  h("span", k),
                ),
              ),
              !l.length && empty(f.value ? "No match" : "No keys", { small: true }),
            );
          },
        );
      fill(
        main,
        h(
          "div",
          { class: "bari" },
          h("b", nice(c)),
          f,
          h("span", { class: "sp" }),
          info,
          btn("Shell", () => open("terminal", { container: c.name }, true), { icon: "term" }),
        ),
        h("div", { class: "split", style: { "--sw": "260px" } }, keys, val),
      );
      load();
      try {
        const i = Object.fromEntries((await gc.op("redis.info", { c: c.name })).split("\n").map((l) => l.trim().split(":")));
        info.textContent = `${i.used_memory_human || "?"} used, ${i.connected_clients || "?"} connected`;
      } catch {}
    }
    const upd = () => {
      const s = live.ctr
        .filter((c) => kind(c))
        .map((c) => c.name + c.state)
        .join();
      if (s !== sig) {
        sig = s;
        draw();
      } else if (!cur) idle();
    };
    w.on("ctr", upd);
    w.on("conn", () => {
      if (live.conn.state === "none") cur = null;
      draw();
    });
    upd();
    seg.set(Math.max(0, T.indexOf(args.tab!)));
  },
} satisfies DesktopApp;
type BackedUp = BackupOverview["items"][number];

/** Which database is open: its container, its kind and its name. */
interface OpenDatabase {
  c: string;
  k: string;
  db: string | null;
}
type Databases = OpResult<"pg.dbs">;
type Tables = OpResult<"pg.tables">;
/** A table or a collection. */
interface TableInfo {
  s?: string;
  n: string;
  size?: string;
  rows: number;
  view?: boolean;
}
/* A copy of every chosen database on this computer, each night. */
function backups(w: Win) {
  const el = h("div", { class: "pad" }),
    sizes: Record<string, Databases | string> = {},
    doing = new Map<string, string>(),
    key = (c: string, db: string) => [live.settings.current, c, db].join("/");
  let B: BackupOverview | null = null,
    on = false,
    sig = "",
    err = "";
  const put = async (o: Partial<BackupPlan>) => {
    if (inPast()) return false;
    const { dir, at, keep, list } = live.settings.backups;
    await saveSettings({ backups: { dir, at, keep, list, ...o } });
    await read();
    return true;
  };
  const read = async () => {
    try {
      B = await gc.backups();
      err = "";
    } catch (e) {
      err = (e as Error).message;
    }
    draw();
  };
  const size = async (c: Container) => {
    try {
      sizes[c.name] = (await gc.op((kind(c) + ".dbs") as "pg.dbs", { c: c.name })).filter((d) => !OWN.includes(d[0]));
    } catch (e) {
      sizes[c.name] = (e as Error).message;
    }
    draw();
  };
  const mine = () => live.ctr.filter((c) => ["pg", "mongo"].includes(kind(c))),
    load = () => {
      sig = mine()
        .map((c) => c.name + c.state)
        .join();
      read();
      return Promise.all(
        mine()
          .filter((c) => c.state === "running")
          .map(size),
      );
    };
  /* One thing at a time per database, shown on its line while it runs. */
  const run = async (k: string, text: string, fn: () => Promise<string | undefined>) => {
    if (inPast() || doing.has(k)) return;
    doing.set(k, text);
    draw();
    try {
      const s = await fn();
      if (s) toast(s, "ok");
    } catch (e) {
      oops(e);
    }
    doing.delete(k);
    await read();
  };
  const now = (k: string, db: string) =>
    run(k, "Backing up…", async () => {
      await gc.backupNow(k);
      return db + " is backed up";
    });
  const flip = async (c: Container, db: string, v: boolean, b: HTMLElement) => {
    const s = live.settings.current,
      l = live.settings.backups.list.filter((i) => !(i.server === s && i.c === c.name && i.db === db));
    if (!(await put({ list: v ? [...l, { server: s, c: c.name, kind: kind(c) as DatabaseKind, db, since: Date.now() }] : l })))
      return b.setAttribute("aria-checked", !v);
    v
      ? toast(`${db} is backed up every night at ${B!.at}`, "ok", ["Do it now", () => now(key(c.name, db), db)])
      : toast("Off. The copies it has stay in the folder.");
  };
  const test = async (k: string, i: BackedUp) =>
    (await sure(
      "Test this backup fully?",
      "It's put into a temporary database on the server, checked, and removed again. The real one isn't touched.",
      "Test",
      { kind: "primary" },
    )) &&
    run(k, "Testing…", async () => {
      const n = await gc.backupTest(k, i.files[0].f);
      return `${i.db} came back with ${num(n)} ${i.kind === "pg" ? "tables" : "collections"}`;
    });
  async function restore(k: string, i: BackedUp) {
    if (inPast()) return;
    let over = 0;
    const have = Array.isArray(sizes[i.c]) ? (sizes[i.c] as Databases).map((d) => d[0]) : [],
      f = h(
        "select",
        { "aria-label": "Backup" },
        i.files.map((x) => h("option", { value: x.f }, `${when(x.at)}  ·  ${bytes(x.size)}`)),
      ),
      free = (n: string): string => (have.includes(n) ? free(n + "2") : n),
      to = h("input", {
        class: "in mono",
        "aria-label": "Name of the copy",
        value: free(i.db.slice(0, 50) + "_copy"),
        spellcheck: "false",
        oninput: () => chk(),
      }),
      same = h("input", { class: "in mono", "aria-label": "Type " + i.db, spellcheck: "false", oninput: () => chk() }),
      bad = h("small", { class: "bad-t" });
    const A = h("div", { class: "fld" }, h("span", "Name of the copy"), to, bad),
      R = h(
        "div",
        { class: "fld" },
        h("p", `Everything in ${i.db} now is replaced. A fresh backup is made first.`),
        h("span", "Type ", h("b", i.db), " to go on"),
        same,
      ),
      b: DialogButton[] = [
        { label: "Cancel", value: () => null },
        { label: "Restore", kind: "primary", value: () => ({ f: f.value, to: over ? null : to.value.trim() }) },
      ];
    const chk = () => {
      const n = to.value.trim();
      bad.textContent = over
        ? ""
        : have.includes(n) || n === i.db
          ? "There is already a database with that name."
          : !/^[A-Za-z0-9_-]{1,60}$/.test(n)
            ? "Use letters, numbers, - and _."
            : "";
      A.hidden = !!over;
      R.hidden = !over;
      b[1].el!.disabled = over ? same.value.trim() !== i.db : !!bad.textContent;
      b[1].el!.className = "btn " + (over ? "danger" : "primary");
    };
    const p = dialog(
      "Restore " + i.db,
      h(
        "div",
        { class: "form" },
        h("div", { class: "fld" }, h("span", "From"), f),
        tabs(["As a copy", "Replace the current one"], (x) => {
          over = x;
          chk();
        }),
        A,
        R,
      ),
      b,
    );
    chk();
    const r = await p;
    if (!r) return;
    await run(k, "Restoring…", async () => {
      await gc.backupRestore(k, r.f, r.to);
      return r.to ? `The copy is there: ${r.to}` : `${i.db} is back to the backup you chose`;
    });
    const c = live.ctr.find((x) => x.name === i.c);
    if (c?.state === "running") size(c);
  }
  const more = (k: string, i: BackedUp, up: boolean): MenuEntry[] => [
    { label: "Back up now", icon: "down", disabled: !up, run: () => now(k, i.db) },
    { label: "Restore…", icon: "back", disabled: !up || !i.files.length, run: () => restore(k, i) },
    { label: "Test it fully", icon: "check", disabled: !up || !i.files.length, run: () => test(k, i) },
    "-",
    { label: "Show the files", icon: "folder", run: () => gc.backupFolder(false).catch(oops) },
  ];
  function row(c: Pick<Container, "name">, db: string, n: string | number | null, up: boolean) {
    const k = key(c.name, db),
      i = B!.items.find((x) => key(x.c, x.db) === k && x.server === live.settings.current),
      d = doing.get(k) || (B!.busy === k && "Backing up…"),
      state = !i
        ? ""
        : d
          ? h("span", { class: "row mut" }, h("i", { class: "spin" }), d)
          : i.err
            ? pill(["bad", "Failed"])
            : i.at
              ? pill(["ok", "Backed up"])
              : pill(["off", "First one at " + B!.at]);
    return h(
      "div",
      { class: "set" },
      h(
        "div",
        db,
        h(
          "small",
          [
            n != null && bytes(+n),
            i?.at && "last backup " + when(i.at),
            i?.tables && num(i.tables) + (i.tables === 1 ? " table" : " tables"),
            i?.tested && "fully tested " + when(i.tested),
          ]
            .filter(Boolean)
            .join("  ·  "),
        ),
        i?.err && !d && h("small", { class: "bad-t" }, i.err),
      ),
      state,
      i &&
        h(
          "button",
          { class: "ib", "aria-label": "More for " + db, onclick: (e) => menu(e.currentTarget, more(k, i, up && !d)) },
          icon("dots"),
        ),
      sw(!!i, (v, b) => flip(c as Container, db, v, b), "Back up " + db),
    );
  }
  function draw() {
    if (!on) return;
    if (!B)
      return fill(
        el,
        err
          ? fail(err, () => {
              err = "";
              draw();
              load();
            })
          : [skel.kv(2), h("div", { style: { height: "18px" } }), skel.rows(5, 40)],
      );
    if (el.contains(document.activeElement) && (document.activeElement as HTMLInputElement).type === "time") return;
    const y = el.scrollTop,
      s = live.settings.current,
      l = mine(),
      items = B.items.filter((i) => i.server === s),
      lost = !live.ctr.length ? [] : [...new Set(items.filter((i) => !l.some((c) => c.name === i.c)).map((i) => i.c))];
    const keep: HTMLSelectElement = h(
        "select",
        { "aria-label": "How many to keep", onchange: () => put({ keep: +keep.value }) },
        [...new Set([3, 7, 14, 30, B.keep])]
          .sort((a, b) => a - b)
          .map((n) => h("option", { value: String(n), selected: n === B!.keep }, n)),
      ),
      at: HTMLInputElement = h("input", {
        class: "in",
        type: "time",
        style: { width: "auto" },
        "aria-label": "Time",
        value: B.at,
        onblur: () => {
          if (/^\d\d:\d\d$/.test(at.value) && at.value !== B!.at) put({ at: at.value });
          else setTimeout(draw);
        },
        onkeydown: (e) => e.key === "Enter" && at.blur(),
      });
    fill(
      el,
      h(
        "div",
        { class: "card", style: { "margin-bottom": "14px" } },
        h(
          "div",
          { class: "row", style: { "flex-wrap": "wrap" } },
          "Every night at",
          at,
          "keep",
          keep,
          h("span", { class: "sp" }),
          btn("Open folder", () => gc.backupFolder(false).catch(oops), { icon: "folder" }),
          btn("Change…", async () => {
            try {
              const p = await gc.backupFolder(true);
              if (p && (await put({ dir: p }))) toast("New backups go there. The old ones stay where they are.");
            } catch (e) {
              oops(e);
            }
          }),
        ),
        h("p", { class: "mut", style: { margin: "8px 0 0" } }, `Kept in ${B.dir}. If this computer is asleep, it runs when it wakes up.`),
      ),
      l.map((c) => {
        const up = c.state === "running",
          d = sizes[c.name],
          have = Array.isArray(d) ? d : [],
          old = items.filter((i) => i.c === c.name && !have.some((x) => x[0] === i.db));
        return [
          h("h4", { class: "sec" }, nice(c), !nice(c).startsWith(label(c)) && h("span", { class: "mut" }, "  ·  " + label(c))),
          !up
            ? h(
                "p",
                { class: "mut" },
                "It isn't running, so its databases can't be read or backed up now. ",
                h("button", { class: "lnk", onclick: () => open("containers", { name: c.name }) }, "Show it"),
              )
            : d == null
              ? skel.rows(2, 40)
              : typeof d === "string"
                ? h(
                    "p",
                    { class: "bad-t" },
                    d,
                    " ",
                    h(
                      "button",
                      {
                        class: "lnk",
                        onclick: () => {
                          delete sizes[c.name];
                          draw();
                          size(c);
                        },
                      },
                      "Try again",
                    ),
                  )
                : !d.length && h("p", { class: "mut" }, "No databases in it yet."),
          have.map(([n, z]) => row(c, n, z, up)),
          old.map((i) => row(c, i.db, null, false)),
        ];
      }),
      lost.map((n) => [
        h("h4", { class: "sec" }, nice({ name: n })),
        h("p", { class: "mut" }, "This container isn't on the server anymore."),
        items.filter((i) => i.c === n).map((i) => row({ name: n }, i.db, null, false)),
      ]),
      !l.length &&
        !lost.length &&
        (
          ({ wait: () => skel.rows(4, 40), away: () => away() } as Record<string, () => HTMLElement>)[waits("ctr")] ||
          (() => empty("Nothing to back up yet", { text: "PostgreSQL and MongoDB databases on this server show up here." }))
        )(),
    );
    el.scrollTop = y;
  }
  w.on("backups", () => on && read());
  w.on("conn", (c) => {
    if (c.state !== "on") return;
    for (const k in sizes) delete sizes[k];
    if (on) load();
  });
  w.on("ctr", () => {
    if (
      on &&
      mine()
        .map((c) => c.name + c.state)
        .join() !== sig
    )
      load();
  });
  return {
    el,
    load,
    show(v: boolean) {
      on = v;
      if (v) {
        draw();
        load();
      }
    },
  };
}
