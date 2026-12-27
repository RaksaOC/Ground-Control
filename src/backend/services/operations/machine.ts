import https from "node:https";
import type { TLSSocket } from "node:tls";
import type { SiteCheck } from "../../../models/ops.js";
import { V, like } from "../../core/checks.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

export const machine = {
  /* ---------- the machine ---------- */
  "proc.kill": {
    change: true,
    run: (s, { pid, force, name }) => {
      V.int(pid, 2, 4194304);
      return s.need(
        `n=$(cat /proc/${pid}/comm 2>/dev/null) || { echo "That process is already gone." >&2; exit 1; }; [ "$n" = ${q(V.text(name, 64))} ] || { echo "That number belongs to another process now." >&2; exit 1; }; case "$n" in systemd|sshd*|dockerd|containerd) echo "The server needs that one." >&2; exit 1;; esac; sudo -n kill ${force ? "-KILL" : "-TERM"} ${pid}`,
      );
    },
  },
  "power.reboot": { change: true, run: (s) => s.need("sudo -n shutdown -r +0 'Restarted from Ground Control' 2>&1; true") },

  /* ---------- websites, checked from this computer ---------- */
  "sites.check": { local: true, run: (_, { host }) => site(like(/^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?$/i, "address")(host)) },
} satisfies OperationsOf<`proc.${string}` | `power.${string}` | `sites.${string}`>;
function site(host: string) {
  return new Promise<SiteCheck>((ok) => {
    const t0 = Date.now();
    let cert: Pick<SiteCheck, "trusted" | "until" | "issuer"> | null = null;
    const r = https.request(
      {
        host,
        path: "/",
        method: "GET",
        timeout: 15000,
        agent: false,
        rejectUnauthorized: false,
        headers: { "user-agent": "GroundControl" },
      },
      (x) => {
        x.destroy();
        ok({ host, code: x.statusCode, ms: Date.now() - t0, to: x.headers.location || "", ...cert });
      },
    );
    r.on("socket", (k) =>
      k.on("secureConnect", () => {
        const c = (k as TLSSocket).getPeerCertificate();
        cert = {
          trusted: (k as TLSSocket).authorized,
          until: c.valid_to ? Date.parse(c.valid_to) : 0,
          issuer: (c.issuer?.O as string) || "",
        };
      }),
    );
    r.on("timeout", () => r.destroy(new Error("No answer in 15 seconds")));
    r.on("error", (e) => ok({ host, error: e.message.slice(0, 160), ms: Date.now() - t0, ...cert }));
    r.end();
  });
}
