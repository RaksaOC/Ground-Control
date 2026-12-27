import { h, live, gc, fill, icon, btn, tabs, act, ask, sure, oops, toast } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { skel, empty, fail, load as loading } from "../lib/states.js";
import type { DesktopApp, Child } from "../models/ui.js";
import type { SecurityState, OpName, OpArgs } from "../../models/ops.js";
export default {
  id: "security",
  needs: "sudo",
  name: "Security",
  icon: "shield",
  hue: 350,
  w: 900,
  h: 620,
  open(w, args) {
    const T = ["Firewall", "Bans", "Open ports", "Sign-ins", "Updates"],
      main = h("div", { class: "pad" });
    let d: SecurityState | null = null,
      now = Math.max(0, T.indexOf(args.tab!));
    const load = () =>
        loading(
          main,
          () => skel.rows(8),
          () => gc.op("sec.read"),
          (r) => {
            d = r;
            draw();
          },
        ),
      again = async () => {
        try {
          d = await gc.op("sec.read");
          draw();
        } catch (e) {
          oops(e);
        }
      },
      A = async <K extends OpName>(...a: [name: K, args: OpArgs<K>, done?: string]) => {
        if (await act(...a)) again();
      };
    const set = (a: HTMLElement | string, b: string, ...c: (HTMLSpanElement | boolean)[]) =>
      h("div", { class: "set" }, h("div", a, b && h("small", b)), c);
    const V: Record<string, () => Child> = {
      Firewall: () => [
        set(
          h("b", d!.on ? "The firewall is on" : "The firewall is off"),
          "Docker opens the ports it publishes by itself, whatever the rules say here.",
          btn(
            "Add a rule…",
            async () => {
              const r = await ask(
                "New rule",
                [
                  {
                    key: "act",
                    label: "What",
                    options: [
                      ["allow", "Let in"],
                      ["deny", "Keep out"],
                    ],
                  },
                  { key: "port", label: "Port", hint: "8080" },
                  { key: "proto", label: "Kind", options: ["tcp", "udp"] },
                  { key: "from", label: "Only from this address (optional)", optional: true, hint: "203.0.113.7" },
                ],
                "Add",
              );
              if (r) A("fw.add", { ...r, port: +r.port } as unknown as OpArgs<"fw.add">, "Rule added");
            },
            { icon: "plus" },
          ),
        ),
        d!.rules.map((r) =>
          set(
            r.to,
            r.from,
            h(
              "span",
              { class: /ALLOW/.test(r.act) ? "ok-t" : "bad-t" },
              /ALLOW/.test(r.act) ? "Let in" : /DENY|REJECT/.test(r.act) ? "Keep out" : r.act,
            ),
            h(
              "button",
              {
                class: "ib",
                "aria-label": "Delete rule",
                title: /openssh|\b22\b/i.test(r.to) ? "This is how you get in" : "Delete",
                disabled: /openssh|\b22\b/i.test(r.to),
                onclick: async () => {
                  if (await sure("Delete this rule?", `${r.to} from ${r.from}`, "Delete"))
                    A("fw.del", { n: r.n, to: r.to }, "Rule deleted");
                },
              },
              icon(/openssh|\b22\b/i.test(r.to) ? "lock" : "trash"),
            ),
          ),
        ),
      ],
      Bans: () => [
        d!.jails.map((j) => [
          set(
            h("b", j.name),
            `${j.total} banned since it started`,
            btn(
              "Ban an address…",
              async () => {
                const r = await ask("Ban an address", [{ key: "ip", label: "Address", mono: true }], "Ban");
                if (r) A("fw.ban", { jail: j.name, ip: r.ip }, "Banned");
              },
              { icon: "plus" },
            ),
          ),
          j.ips.map((ip) =>
            set(
              h("span", { class: "mono sel" }, ip),
              "",
              btn("Let back in", () => A("fw.unban", { jail: j.name, ip }, "Let back in")),
            ),
          ),
          !j.ips.length && h("p", { class: "mut", style: { "margin-top": "10px" } }, "Nobody is banned right now."),
        ]),
        !d!.jails.length &&
          empty("Nothing bans attackers yet", {
            text: "fail2ban blocks addresses that keep guessing passwords. It isn't running on this server.",
          }),
      ],
      "Open ports": () =>
        !d!.ports.length
          ? empty("No open ports")
          : d!.ports.map((p) => {
              const pub = !/^(127\.|\[::1\]|\[?::ffff:127)/.test(p.at) && !/%lo:/.test(p.at);
              return set(
                h("span", { class: "mono" }, p.at),
                p.by || "Unknown",
                h("span", { class: "tagx" }, p.proto),
                h("span", { class: pub ? "warn-t" : "mut" }, pub ? "Listens to everyone" : "Only this server"),
              );
            }),
      "Sign-ins": () => [
        set(
          "Password sign-in over SSH",
          "Keys are safer than passwords.",
          h(
            "span",
            { class: d!.sshd.passwordauthentication === "no" ? "ok-t" : "warn-t" },
            d!.sshd.passwordauthentication === "no" ? "Off" : "On",
          ),
        ),
        set(
          "Signing in as root",
          "",
          h(
            "span",
            { class: d!.sshd.permitrootlogin === "yes" ? "warn-t" : "ok-t" },
            (
              { yes: "Allowed", no: "Off", "without-password": "Only with a key", "prohibit-password": "Only with a key" } as Record<
                string,
                string
              >
            )[d!.sshd.permitrootlogin] || "?",
          ),
        ),
        set("Failed tries in the current log", "", h("b", String(d!.failed))),
        h("h4", { class: "sec" }, "Latest"),
        h("pre", { class: "code sel", style: { margin: 0, overflow: "auto" } }, d!.logins.join("\n")),
      ],
      Updates: () => {
        if (!d!.updates) {
          const mine = d;
          gc.op("sec.updates").then(
            (u) => {
              mine!.updates = u;
              if (d === mine && T[now] === "Updates") draw();
            },
            (e) => d === mine && T[now] === "Updates" && fill(main, fail(e, draw)),
          );
          return skel.rows(6, 0);
        }
        const s = d!.updates.filter((u) => u.safe).length;
        return [
          live.sys?.reboot &&
            set(
              h("b", { class: "warn-t" }, "Restart needed"),
              "Some updates only work after the server restarts.",
              btn("Restart…", () => open("settings", { tab: "Server" }), { icon: "power" }),
            ),
          set(
            h("b", d!.updates.length ? d!.updates.length + (d!.updates.length === 1 ? " update" : " updates") : "Everything is up to date"),
            s ? s + " fix security problems" : "",
            d!.updates.length > 0 &&
              btn(
                "Install in Terminal",
                () => {
                  open("terminal", { type: "sudo apt update && sudo apt upgrade" }, true);
                  toast("Press Return to start");
                },
                { icon: "down", kind: "primary" },
              ),
          ),
          d!.updates.map((u) => set(u.name, (u.from ? u.from + " → " : "") + u.to, (u.safe && h("span", { class: "tagx" }, "Security"))!)),
        ];
      },
    };
    const draw = () => {
        if (d) fill(main, V[T[now]]());
      },
      seg = tabs(
        T,
        (i) => {
          now = i;
          draw();
        },
        now,
      );
    w.tools.append(seg, btn("", load, { icon: "redo", name: "Refresh" }));
    w.body.append(main);
    w.reuse = (a) => a.tab && seg.set(T.indexOf(a.tab));
    load();
  },
} satisfies DesktopApp;
