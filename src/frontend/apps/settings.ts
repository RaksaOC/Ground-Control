import {
  useServer,
  HERE,
  MAC,
  h,
  live,
  gc,
  fill,
  btn,
  tabs,
  saveSettings,
  sw,
  ask,
  sure,
  oops,
  toast,
  act,
  span,
  bytes,
} from "../lib/core.js";
import { conf, setDock } from "../shell/dock.js";
import { DEMO } from "../services/demo.js";
import { LOOKS } from "../lib/look.js";
import type { DesktopApp } from "../models/ui.js";
import type { ServerConfig, ServerPaths } from "../../models/server.js";
import type { WidgetSize, Settings } from "../../models/settings.js";
export default {
  id: "settings",
  name: "Settings",
  icon: "slide",
  hue: 265,
  w: 800,
  h: 600,
  open(w, args) {
    const T = ["Look", "Desktop", "Servers", "General", "Server"],
      main = h("div", { class: "pad" }),
      S = live.settings;
    const put = (o: Partial<Settings>) => {
      saveSettings(o);
      live.fire("settings");
    };
    const set = (a: string, b: string | boolean, ...c: (HTMLSpanElement | boolean)[]) =>
        h("div", { class: "set" }, h("div", a, b && h("small", b)), c),
      pick = <T extends string | number>(v: T, l: [value: T, label: string][], f: (v: T) => void) => {
        const s: HTMLSelectElement = h(
          "select",
          { onchange: () => f(s.value as T) },
          l.map(([k, n]) => h("option", { value: k, selected: String(k) === String(v) }, n)),
        );
        return s;
      };
    /* The switch shows what the server says, not what was clicked. */
    const rec = () => {
      const size = h("span", { class: "mut" }),
        b = sw(
          false,
          async (v, b) => {
            const ok =
              (await sure(
                v ? "Keep recording on the server?" : "Stop recording on the server?",
                v
                  ? "Adds one small script and one cron line that writes a short line every minute. Turning this off removes both."
                  : "Removes the script, its cron line and its readings from the server. What is already here stays.",
                v ? "Turn on" : "Turn off",
                v ? { kind: "primary" } : {},
              )) &&
              (await act(v ? "rec.on" : "rec.off", {}, v ? "The server keeps recording now" : "Removed from the server", b)) !== false;
            b.setAttribute("aria-checked", ok ? v : !v);
            if (ok) read();
          },
          `Keep recording while ${HERE} is off`,
        ),
        read = () =>
          gc.op("rec.status").then(
            ([s, n]) => {
              b.setAttribute("aria-checked", s === "on");
              b.disabled = false;
              size.textContent = s === "on" && +n ? bytes(+n) : "";
            },
            () => {
              size.textContent = "Can't tell right now";
            },
          );
      b.disabled = true;
      read();
      return set(
        `Keep recording while ${HERE} is off`,
        "Puts one small script and one cron line on the server. Turning it off removes both.",
        size,
        b,
      );
    };
    const V: Record<string, () => (HTMLDivElement | HTMLDivElement[])[] | (HTMLDivElement | boolean | undefined)[]> = {
      // each tab
      Look: () => {
        const dark = document.documentElement.dataset.theme === "dark";
        return [
          set(
            "Light or dark",
            "",
            pick(
              S.mode,
              [
                ["dark", "Dark"],
                ["light", "Light"],
                ["auto", "Same as " + HERE],
              ],
              (v) => {
                put({ mode: v });
                draw();
              },
            ),
          ),
          set(
            "Wallpaper",
            "",
            pick(
              S.wall,
              [
                ["launch", "Launch"],
                ["living", "Living"],
                ["orbit", "Orbit"],
                ["dawn", "Dawn"],
                ["grid", "Grid"],
                ["plain", "Plain"],
              ],
              (v) => put({ wall: v }),
            ),
          ),
          set(
            "Glass",
            "Windows and menus let the wallpaper shine through.",
            sw(S.glass !== false, (v) => put({ glass: v }), "Glass"),
          ),
          h("h4", { class: "sec" }, "Theme"),
          h(
            "div",
            { class: "looks" },
            LOOKS.map((l) => {
              const c = l.sw[dark ? "d" : "l"];
              return h(
                "button",
                {
                  class: "lk",
                  "aria-pressed": String(S.look === l.id),
                  onclick: () => {
                    put({ look: l.id });
                    draw();
                  },
                },
                h(
                  "div",
                  { class: "lp", style: { background: c[0] } },
                  h("i", { style: { background: c[1] } }),
                  h("i", { style: { background: c[2] } }),
                ),
                h("span", l.name),
              );
            }),
          ),
        ];
      },
      Desktop: () => {
        const c = conf();
        return [
          h("h4", { class: "sec" }, "Dock"),
          set(
            "Hide it when not in use",
            "Move to the bottom of the screen to bring it back.",
            sw(c.hide, (v) => setDock({ hide: v }), "Hide the dock"),
          ),
          set(
            "Grow icons under the pointer",
            "",
            sw(c.grow, (v) => setDock({ grow: v }), "Grow icons"),
          ),
          set(
            "Size",
            "",
            pick(
              c.size,
              [
                ["s", "Small"],
                ["m", "Medium"],
                ["l", "Large"],
              ],
              (v) => setDock({ size: v as WidgetSize }),
            ),
          ),
          set(
            "Order and folders",
            "Drag an icon to move it. Hold it on another one to make a folder.",
            btn("Put back", () => setDock({ items: null }), { icon: "redo" }),
          ),
          h("h4", { class: "sec" }, "Windows"),
          set(
            "Suggest what goes beside a snapped window",
            "",
            sw(S.assist !== false, (v) => put({ assist: v }), "Suggest windows"),
          ),
          h("h4", { class: "sec" }, "Widgets"),
          set(
            "Show widgets",
            "",
            sw(S.widgets, (v) => put({ widgets: v }), "Widgets"),
          ),
          set(
            "Which ones, how big and where",
            "",
            btn("Edit widgets…", () => live.fire("editboard"), { icon: "apps" }),
          ),
        ];
      },
      Servers: () => {
        const form = async (s: ServerConfig) => {
          const r = await ask("Edit server", [
            { key: "name", label: "Name", value: s.name },
            { key: "host", label: "SSH address", value: s.host, hint: "ubuntu@203.0.113.7", mono: true },
            { key: "port", label: "Port", value: s.port as string | undefined, hint: "22", mono: true, optional: true },
            { key: "key", label: "Key file", value: s.key, hint: "The usual ones", mono: true, optional: true },
          ]);
          if (!r) return;
          const l = S.servers.map((x) => (x === s ? { ...x, ...r, port: r.port || undefined, key: r.key || undefined } : x));
          try {
            await gc.save({ servers: l });
            S.servers = l;
            live.fire("conn", live.conn);
            draw();
          } catch (e) {
            oops(e);
          }
        };
        return [
          S.servers.map((s) =>
            set(
              s.name,
              s.demo ? "Made up, to try things on" : s.host,
              s.id === S.current ? h("span", { class: "ok-t" }, "In use") : btn("Use", () => useServer(s.id).then(draw, oops)),
              !s.demo && btn("", () => form(s), { icon: "edit", name: "Edit" }),
              s.id !== S.current &&
                btn(
                  "",
                  async () => {
                    if (await sure("Remove " + s.name + "?", "Only from this app. Nothing changes on the server.", "Remove")) {
                      put({ servers: S.servers.filter((x) => x !== s) });
                      draw();
                    }
                  },
                  { icon: "trash", name: "Remove" },
                ),
            ),
          ),
          h(
            "div",
            { class: "btns", style: { margin: "14px 0" } },
            btn("Add a server…", () => live.fire("welcome", "add"), { icon: "plus", kind: "primary" }),
            !S.servers.some((s) => s.demo) &&
              btn("Add the demo server", async () => {
                const l = [...S.servers, DEMO];
                try {
                  await gc.save({ servers: l });
                  S.servers = l;
                  draw();
                } catch (e) {
                  oops(e);
                }
              }),
          ),
          h("p", { class: "mut" }, `Signing in uses the SSH keys already on ${HERE}. No password or key is stored here.`),
          h("h4", { class: "sec" }, "Where things are on the server"),
          (
            [
              ["stacks", "App folders"],
              ["script", "Deploy script"],
              ["log", "Deploy log"],
            ] as [keyof ServerPaths, string][]
          ).map(([k, n]) =>
            set(
              n,
              k === "script" && "Leave it empty to use the built-in one.",
              h("input", {
                class: "in mono",
                style: { width: "280px" },
                value: S.paths[k],
                "aria-label": n,
                onchange: (e) => {
                  const v = (e.target! as HTMLInputElement).value.trim();
                  if (/^[~/]/.test(v) || (k === "script" && !v)) put({ paths: { ...S.paths, [k]: v } });
                  else {
                    (e.target! as HTMLInputElement).value = S.paths[k];
                    toast("Start with / or ~", "bad");
                  }
                },
              }),
            ),
          ),
        ];
      },
      General: () => {
        const ai = h("span", { class: "mut" });
        gc.have().then(
          (x) => {
            ai.textContent = x.claude ? "Ready" : "Not on " + HERE;
          },
          () => {},
        );
        return [
          set(
            "Notifications",
            "When a container stops or gets unhealthy, a service fails, or the disk or memory is almost full.",
            sw(S.notify, (v) => put({ notify: v }), "Notifications"),
          ),
          set(
            MAC ? "Show the processor in the Mac's menu bar" : "Show an icon in the system tray",
            "Keeps watching after you close the window, but less often.",
            sw(S.tray, (v) => put({ tray: v }), "Menu bar"),
          ),
          set(
            `Open when ${HERE} starts`,
            "",
            sw(S.login, (v) => put({ login: v }), `Open when ${HERE} starts`),
          ),
          set(
            "Update the numbers",
            "",
            pick(
              S.rate,
              [
                [2, "Every 2 seconds"],
                [3, "Every 3 seconds"],
                [5, "Every 5 seconds"],
                [10, "Every 10 seconds"],
              ],
              (v: number) => put({ rate: +v }),
            ),
          ),
          set("Ask", `Uses the Claude Code on ${HERE}, with your own account.`, ai),
          set(
            "Welcome tour",
            "",
            btn("Show again", () => live.fire("welcome")),
          ),
        ];
      },
      Server: () => [
        set("Running for", "", h("b", live.tick?.up ? span(live.tick.up) : "–")),
        rec(),
        live.sys?.reboot && set("Updates are waiting for a restart", ""),
        set(
          "Restart the server",
          "Every website and app goes offline for a few minutes, then starts again.",
          btn(
            "Restart…",
            async () => {
              const n = live.info?.host;
              if (
                n &&
                (await sure(
                  "Restart the whole server?",
                  `All ${live.ctr.filter((c) => c.state === "running").length} running containers stop and start again.`,
                  "Restart",
                  { type: "restart" },
                ))
              )
                act("power.reboot", {}, "The server is restarting");
            },
            { icon: "power", kind: "danger", disabled: live.conn.state !== "on" },
          ),
        ),
        h("p", { class: "mut", style: { "margin-top": "14px" } }, "Ground Control " + S.version),
      ],
    };
    const at = (t: string | undefined) => Math.max(0, T.indexOf((t === "Alerts" ? "General" : t)!));
    let now = at(args.tab);
    const draw = () => {
        const y = main.scrollTop;
        fill(main, V[T[now]]());
        main.scrollTop = y;
      },
      seg = tabs(
        T,
        (i) => {
          now = i;
          draw();
        },
        now,
      );
    w.tools.append(seg);
    w.body.append(main);
    w.reuse = (a) => a.tab && seg.set(at(a.tab));
    w.on("conn", () => ["Servers", "Server"].includes(T[now]) && draw());
    draw();
  },
} satisfies DesktopApp;
