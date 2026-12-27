import { h, live, gc, fill, icon, btn, tabs, table, bytes, act, sure, job, oops, meter } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { days } from "../services/brain.js";
import { skel, empty, fail, load } from "../lib/states.js";
import type { DesktopApp } from "../models/ui.js";
import type { DockerImage, DockerStorage } from "../../models/ops.js";
const parse = (s: string) => {
  const m = /([\d.]+)\s*([kKMGT]?)B/.exec(s || "");
  return m ? +m[1] * { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[m[2]]! : 0;
};
/* How fast the disk fills, from the readings of the last days. */
const pace = () => {
  const f = live.forecast;
  return !f
    ? ""
    : f.need
      ? `Learning how fast it fills. ${f.need} more ${f.need === 1 ? "hour" : "hours"}.`
      : f.left
        ? `Grows by ${bytes(f.day)} a day${f.by ? ", mostly " + f.by : ""}. ` +
          (f.left > 365 ? "There is room for more than a year." : `Full in ${days(f.left)}.`)
        : "It isn't growing.";
};
export default {
  id: "storage",
  name: "Storage",
  icon: "disk",
  hue: 190,
  w: 960,
  h: 640,
  open(w, args) {
    const T = ["Clean up", "Folders", "Images", "Volumes"],
      main = h("div", { class: "splitr", style: { flex: 1 } });
    let dk: DockerStorage | null = null,
      at = "/",
      now = Math.max(0, T.indexOf(args.tab!));
    let ln: HTMLParagraphElement;
    const line = () => (ln = h("p", { class: "mut", style: { margin: "8px 0 0" } }, pace()));
    w.on("map", () => {
      if (ln) ln.textContent = pace();
    });
    const disk = (to: string, src: string, size: string | number, used: string | number, avail: string | number) => {
      const m = meter((100 * +used) / (+used + +avail), 85, 92);
      m.style.cssText = "width:100%;height:9px";
      return h(
        "div",
        { class: "card", style: { "margin-bottom": "12px" } },
        h(
          "div",
          { class: "row", style: { "margin-bottom": "8px" } },
          h("b", to),
          h("span", { class: "mut" }, src),
          h("span", { class: "sp" }),
          h("span", `${bytes(+avail)} free of ${bytes(+size)}`),
        ),
        m,
        to === "/" && line(),
      );
    };
    const docker = async () => (dk ||= await gc.op("store.docker"));
    const views: { [tab: string]: (path?: string) => unknown } = {
      async "Clean up"() {
        const d0 = live.tick?.disk,
          mine = h("div", { class: "pad" }, d0 && disk("/", "", d0.total, d0.used, d0.avail), skel.rows(5));
        fill(main, mine);
        try {
          const [d, junk, df] = await Promise.all([docker(), gc.op("store.junk"), gc.op("store.df")]),
            idle = d.images.filter((i) => !i.used.length),
            cache = parse(d.cache);
          const L: [id: string, name: string, about: string, size: number, prefix: string][] = [
              [
                "images",
                "Unused Docker images",
                idle.length ? idle.length + " not used by any container. They can be downloaded again." : "None",
                idle.reduce((s, i) => s + parse(i.size), 0),
                "up to ",
              ],
              ["cache", "Build cache", "Left over from building images on the server.", cache, ""],
              ["packages", "Package downloads", "pnpm and npm keep copies. They come back when needed.", junk[2], "up to "],
              ["apt", "Update downloads", "Already installed updates.", junk[1], ""],
              ["journal", "Old system logs", "Keeps the newest 60 MB.", Math.max(0, junk[0] - 60 * 1048576), ""],
            ],
            on = new Set<string>();
          const go = btn(
            "Clear",
            async () => {
              const n = [...on];
              if (
                !(await sure(
                  "Clear " + n.length + (n.length > 1 ? " things?" : " thing?"),
                  L.filter((l) => on.has(l[0]))
                    .map((l) => l[1])
                    .join(", ") + ". This can't be undone.",
                  "Clear",
                ))
              )
                return;
              if (await job("Clean up", "clean", { what: n })) {
                dk = null;
                views["Clean up"]();
              }
            },
            { kind: "primary", disabled: true, icon: "trash" },
          );
          if (!mine.isConnected) return;
          fill(
            main,
            h(
              "div",
              { class: "pad" },
              df.map(([src, fs, size, used, avail, to]) => disk(to, src, size, used, avail)),
              L.map(([k, n, s, size, pre]) =>
                h(
                  "label",
                  { class: "set" },
                  h("div", n, h("small", s)),
                  h("span", { class: "mut" }, size > 1e6 ? pre + bytes(size) : "Nothing"),
                  h("input", {
                    type: "checkbox",
                    disabled: size <= 1e6,
                    "aria-label": n,
                    onchange: (e) => {
                      (e.target! as HTMLInputElement).checked ? on.add(k) : on.delete(k);
                      go.disabled = !on.size;
                    },
                  }),
                ),
              ),
              h("div", { class: "row", style: { "margin-top": "14px", "justify-content": "flex-end" } }, go),
            ),
          );
        } catch (e) {
          if (mine.isConnected) fill(main, fail(e, views["Clean up"]));
        }
      },
      async Folders(p = at) {
        at = p;
        const ps = p.split("/").filter(Boolean),
          cr = h(
            "div",
            { class: "crumbs" },
            h("button", { onclick: () => views.Folders("/") }, icon("server", 14)),
            ps.map((x, i) => [h("span", "/"), h("button", { onclick: () => views.Folders("/" + ps.slice(0, i + 1).join("/")) }, x)]),
          ),
          body = h("div", { class: "pad" });
        fill(
          main,
          h(
            "div",
            { class: "bari" },
            cr,
            btn("Open in Files", () => open("files", { path: at }), { icon: "folder" }),
          ),
          body,
        );
        load(
          body,
          () => [h("p", { class: "mut" }, "Counting. This can take a minute on a busy server."), skel.duo(9)],
          () => gc.op("store.du", { path: p }),
          (l) => {
            const tot = l.find((x) => x[1] === p)?.[0] || l[0]?.[0] || 1;
            const sub = l.filter((x) => x[1] !== p && x[0] > 1e5);
            fill(
              body,
              h("p", { class: "mut" }, bytes(tot) + " in here"),
              !sub.length && empty("No big folders in here", { small: true }),
              sub.map(([s, n]) =>
                h(
                  "button",
                  { class: "duo", onclick: () => views.Folders(n) },
                  h("span", { class: "fn dir" }, icon("folder"), n.split("/").pop()),
                  meter((100 * s) / tot, 101, 101),
                  h("span", bytes(s)),
                  icon("right", 14),
                ),
              ),
            );
          },
          { stale: () => at !== p },
        );
      },
      Images() {
        load(
          main,
          () => skel.grid(12, 4),
          docker,
          (d) => {
            const t = table<DockerImage>({
              empty: "No images",
              key: (i) => i.id + i.name,
              sort: [1, -1],
              cols: [
                { name: "Image", val: (i) => i.name.replace(/:([0-9a-f]{8})[0-9a-f]{32}$/, ":$1"), cls: "mono" },
                { name: "Size", r: true, val: (i) => parse(i.size), show: (i) => i.size, sig: (i) => i.size, w: "90px" },
                { name: "Made", val: (i) => i.age, w: "120px" },
                { name: "Used by", val: (i) => i.used.map((u) => u.name).join(", ") || "Nothing" },
              ],
              menu: (i) => [
                {
                  label: "Delete",
                  icon: "trash",
                  bad: true,
                  disabled: i.used.length > 0,
                  run: async () => {
                    if (await sure("Delete this image?", i.name, "Delete")) {
                      if (await act("image.rm", { image: i.name.includes("<none>") ? i.id : i.name }, "Deleted")) {
                        dk = null;
                        views.Images();
                      }
                    }
                  },
                },
                i.used.length > 0 && { head: "In use" },
              ],
            });
            fill(main, t.el);
            t.set(d.images);
          },
          { stale: () => now !== 2 },
        );
      },
      Volumes() {
        load(
          main,
          () => skel.grid(9, 3),
          docker,
          async (d) => {
            const size: Record<string, number> = {},
              t = table<DockerStorage["volumes"][number]>({
                empty: "No volumes",
                key: (v) => v.name,
                sort: [1, -1],
                cols: [
                  { name: "Volume", val: (v) => v.name, cls: "mono" },
                  {
                    name: "Size",
                    r: true,
                    val: (v) => size[v.name] ?? -1,
                    show: (v) => (size[v.name] == null ? "…" : bytes(size[v.name])),
                    sig: (v) => size[v.name] ?? "x",
                    w: "100px",
                  },
                  { name: "Used by", val: (v) => v.used.join(", ") || "Nothing" },
                ],
                menu: (v) => [
                  {
                    label: "Delete…",
                    icon: "trash",
                    bad: true,
                    disabled: v.used.length > 0,
                    run: async () => {
                      if (
                        await sure(
                          "Delete this volume?",
                          "Everything saved in " + v.name + " is gone for good. There is no copy.",
                          "Delete",
                          { type: "delete" },
                        )
                      ) {
                        if (await act("volume.rm", { name: v.name }, "Deleted")) {
                          dk = null;
                          views.Volumes();
                        }
                      }
                    },
                  },
                  v.used.length > 0 && { head: "In use" },
                ],
              });
            fill(main, t.el);
            t.set(d.volumes);
            try {
              for (const [n, s] of await gc.op("store.sizes")) size[n] = parse(s);
              if (t.el.isConnected) t.set(d.volumes);
            } catch (e) {
              oops(e);
            }
          },
          { stale: () => now !== 3 },
        );
      },
    };
    const i0 = now,
      seg = tabs(
        T,
        (i) => {
          now = i;
          views[T[i]]();
        },
        i0,
      );
    w.tools.append(
      seg,
      btn(
        "",
        () => {
          dk = null;
          views[T[now]]();
        },
        { icon: "redo", name: "Refresh" },
      ),
    );
    w.body.append(main);
    w.reuse = (a) => T.includes(a.tab!) && seg.set(T.indexOf(a.tab!));
    views[T[i0]]();
  },
} satisfies DesktopApp;
