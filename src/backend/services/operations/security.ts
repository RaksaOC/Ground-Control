import { V, bad } from "../../core/checks.js";
import { lines } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

export const security = {
  /* ---------- security ---------- */
  "sec.read": {
    run: async (s) => {
      const o = await s.need(
        `sudo -n ufw status numbered 2>&1; echo ===; for j in $(sudo -n fail2ban-client status 2>/dev/null | sed -n 's/.*Jail list:\\s*//p' | tr -d ,); do echo "@$j"; sudo -n fail2ban-client status "$j"; done; echo ===; sudo -n ss -Htulpn; echo ===; last -n 25 -w 2>/dev/null | head -n 25; echo ===; sudo -n grep -h 'Failed password\\|Invalid user' /var/log/auth.log 2>/dev/null | wc -l; echo ===; sudo -n sshd -T 2>/dev/null | grep -E '^(passwordauthentication|permitrootlogin|port|pubkeyauthentication|maxauthtries) '`,
        { timeout: 90000 },
      );
      const [ufw, f2b, ports, logins, failed, sshd] = o.split("===\n");
      const jails = f2b
        .split("@")
        .slice(1)
        .map((j) => ({
          name: j.split("\n")[0],
          now: +(/Currently banned:\s*(\d+)/.exec(j)?.[1] || 0),
          total: +(/Total banned:\s*(\d+)/.exec(j)?.[1] || 0),
          ips: (/Banned IP list:\s*(.*)/.exec(j)?.[1] || "").split(/\s+/).filter(Boolean),
        }));
      return {
        on: /Status: active/.test(ufw),
        rules: lines(ufw)
          .map((l) => /^\[\s*(\d+)\]\s+(.+?)\s{2,}(\S.*?)\s{2,}(.+)$/.exec(l))
          .filter((m) => m !== null)
          .map((m) => ({ n: +m[1], to: m[2].trim(), act: m[3], from: m[4].trim() })),
        jails,
        ports: lines(ports)
          .map((l) => l.trim().split(/\s+/))
          .map((f) => ({
            proto: f[0],
            at: f[4],
            by: [
              ...new Set(
                [
                  ...f
                    .slice(6)
                    .join(" ")
                    .matchAll(/"([^"]+)"/g),
                ].map((m) => m[1]),
              ),
            ].join(", "),
          })),
        logins: lines(logins).filter((l) => !/^wtmp/.test(l)),
        failed: +failed.trim() || 0,
        sshd: Object.fromEntries(lines(sshd).map((l) => l.split(" "))),
      };
    },
  },
  "sec.updates": {
    run: async (s) =>
      lines(await s.need("apt list --upgradable 2>/dev/null | tail -n +2", { timeout: 90000 }))
        .map((l) => {
          const m = /^([^/]+)\/(\S+)\s+(\S+).*?(?:from: ([^\]]+))?\]?$/.exec(l);
          return m && { name: m[1], from: m[4] || "", to: m[3], safe: /security/.test(m[2]) };
        })
        .filter((x) => x !== null),
  },
  "fw.unban": { change: true, run: (s, { jail, ip }) => s.need(`sudo -n fail2ban-client set ${V.id(jail)} unbanip ${V.ip(ip)}`) },
  "fw.ban": { change: true, run: (s, { jail, ip }) => s.need(`sudo -n fail2ban-client set ${V.id(jail)} banip ${V.ip(ip)}`) },
  "fw.add": {
    change: true,
    run: (s, { act, port, proto, from }) => {
      V.int(port, 1, 65535);
      V.one(act, ["allow", "deny"]);
      V.one(proto, ["tcp", "udp"]);
      if (act === "deny" && port === 22) bad("Port 22 is how this app gets in. Closing it would lock you out.");
      return s.need(`sudo -n ufw ${act} proto ${proto} from ${from ? V.ip(from) : "any"} to any port ${port}`);
    },
  },
  /* The number of a rule moves when others change, so the rule's text has to match too. */
  "fw.del": {
    change: true,
    run: (s, { n, to }) => {
      V.int(n, 1, 999);
      V.text(to, 200);
      if (/openssh|\b22\b/i.test(to)) bad("That rule lets you in over SSH. Removing it would lock you out.");
      return s.need(
        `l=$(sudo -n ufw status numbered | grep -E ${q("^\\[ *" + n + "\\]")}); case "$l" in *${q(to)}*) sudo -n ufw --force delete ${n};; *) echo "The rules changed meanwhile. Refresh and try again." >&2; exit 1;; esac`,
      );
    },
  },
} satisfies OperationsOf<`sec.${string}` | `fw.${string}`>;
