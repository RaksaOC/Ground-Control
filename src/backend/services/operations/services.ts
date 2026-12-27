import type { Unit } from "../../../models/ops.js";
import { V, bad } from "../../core/checks.js";
import { json, stamp } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

const LOCKED = /^(ssh|sshd|systemd-.*|dbus|networkd-dispatcher|user@\d+|getty@.*|serial-getty@.*|polkit)\.(service|socket)$/; // stopping these can lock everybody out
export const services = {
  /* ---------- system services, cron ---------- */
  "units.list": {
    run: async (s, { type = "service" }) => {
      const t = V.one(type, ["service", "timer"]),
        a = await json<Unit[]>(s, `systemctl list-units --type=${t} --all --output=json --no-pager`),
        f = await json<{ unit_file: string; state: string }[]>(s, `systemctl list-unit-files --type=${t} --output=json --no-pager`);
      const en = Object.fromEntries(f.map((x) => [x.unit_file, x.state]));
      return a
        .filter((u) => u.load !== "not-found")
        .map((u) => ({ ...u, boot: en[u.unit] || en[u.unit.replace(/@.*\./, "@.")] || "", locked: LOCKED.test(u.unit) }));
    },
  },
  "units.act": {
    change: true,
    run: (s, { unit, act }) => {
      V.unit(unit);
      V.one(act, ["start", "stop", "restart", "enable", "disable"]);
      if (LOCKED.test(unit) && act !== "start")
        bad("Changing this one could lock you out of the server, so it's only possible in the terminal.");
      return s.need(`sudo -n systemctl ${act} -- ${q(unit)}`, { timeout: 90000 });
    },
  },
  "units.status": {
    run: async (s, { unit }) =>
      (await s.run(`systemctl status --no-pager -n 0 -- ${q(V.unit(unit))}; echo; systemctl cat --no-pager -- ${q(unit)}`)).out,
  },
  "cron.read": {
    run: async (s) => ({
      mine: (await s.run("crontab -l 2>/dev/null")).out,
      system: await s.need(
        'for f in /etc/crontab /etc/cron.d/*; do [ -f "$f" ] && echo "# --- $f" && grep -vE \'^\\s*(#|$)\' "$f"; done; true',
      ),
    }),
  },
  "cron.write": {
    change: true,
    run: (s, { text }) =>
      s.need(
        `set -e; mkdir -p ~/.ground-control-backups; chmod 700 ~/.ground-control-backups; crontab -l > ~/.ground-control-backups/crontab-${stamp()} 2>/dev/null || true; crontab -; echo saved`,
        { input: V.text(text, 200000).replace(/\r/g, "").replace(/\n*$/, "\n") },
      ),
  },
} satisfies OperationsOf<`units.${string}` | `cron.${string}`>;
