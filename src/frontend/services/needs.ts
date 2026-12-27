/* What a server has, and what to do about what it doesn't have. Used by the first setup and by apps that can't work without something. */
import { h, live, gc, btn, copy, icon, oops } from "../lib/core.js";
import { view } from "../lib/states.js";
import type { ServerAbilities } from "../../models/server.js";
import type { DesktopApp } from "../models/ui.js";
export const can = () => live.settings.servers?.find((s) => s.id === live.settings.current)?.can;
const user = (c: ServerAbilities) => (c.user && /^[a-z_][a-z0-9_-]*$/i.test(c.user) ? c.user : "$USER"),
  apt = (c: ServerAbilities, p: string) => (c.apt === "1" ? `sudo apt install -y ${p}` : `# with your package manager: ${p}`);
/* id: [name, what for, has it, what it shows, { text, cmd }] */
/** One thing a server can have: its name, what for, whether it is there, what to show for it, and how to get it. */
export type Part = [
  name: string,
  use: string,
  has: (can: ServerAbilities) => boolean,
  shows: (can: ServerAbilities) => string | undefined,
  how: (can: ServerAbilities) => { text: string; cmd: string },
];
export const PARTS: Record<string, Part> = {
  docker: [
    "Docker",
    "Apps, containers, databases",
    (c) => !!c.talk,
    () => "Ready",
    (c) =>
      c.docker === "1"
        ? {
            text: `Docker is there, but ${c.user || "your user"} may not use it yet. Sign in again after this. Whoever can use Docker can do anything on the server.`,
            cmd: `sudo usermod -aG docker ${user(c)}`,
          }
        : {
            text: "This is Docker's own installer.",
            cmd: `curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker ${user(c)}`,
          },
  ],
  compose: [
    "Compose",
    "Starting and deploying apps",
    (c) => !!c.compose,
    (c) => c.compose,
    (c) => ({ text: "It comes with Docker's own packages.", cmd: apt(c, "docker-compose-plugin") }),
  ],
  proxy: [
    "Traefik",
    "Web addresses and certificates",
    (c) => !!c.proxy,
    (c) => c.proxy!.name,
    () => ({ text: "Only needed to give new apps a web address from here. Everything else works without it.", cmd: "" }),
  ],
  python: [
    "Python 3",
    "The live numbers",
    (c) => !!c.python,
    (c) => c.python,
    (c) => ({ text: "The numbers come from one small script that runs while the app is open.", cmd: apt(c, "python3") }),
  ],
  sudo: [
    "sudo",
    "Services, firewall, updates",
    (c) => !!c.sudo,
    () => "No password",
    (c) => ({
      text: "Services, the firewall and updates need sudo without a password. This gives your user full rights without asking, so only do it if that suits you.",
      cmd: `echo '${user(c)} ALL=(ALL) NOPASSWD:ALL' | sudo tee /etc/sudoers.d/ground-control`,
    }),
  ],
  systemd: [
    "systemd",
    "Services and system logs",
    (c) => c.systemd === "1",
    () => "Ready",
    () => ({ text: "This server starts its services in another way, so the Services app can't show them.", cmd: "" }),
  ],
  ufw: [
    "Firewall",
    "Rules in Security",
    (c) => c.ufw === "1",
    () => "ufw",
    (c) => ({ text: "Let SSH in before you turn it on: sudo ufw allow OpenSSH", cmd: apt(c, "ufw") }),
  ],
  cron: ["cron", "Scheduled jobs", (c) => c.cron === "1", () => "Ready", (c) => ({ text: "", cmd: apt(c, "cron") })],
};
export const cmdline = (cmd: string) =>
  h(
    "div",
    { class: "cmdl" },
    h("code", cmd),
    h("button", { class: "ib", title: "Copy", "aria-label": "Copy the command", onclick: () => copy(cmd) }, icon("copy")),
  );
/* For a window: what it misses, or null when it can work. */
export function lacking(app: DesktopApp, again: () => unknown) {
  const c = can(),
    id = app.needs;
  if (!c || !id || PARTS[id][2](c)) return null;
  const [name, , , , how] = PARTS[id],
    f = how(c),
    title = id === "sudo" ? "This needs sudo" : id === "docker" && c.docker === "1" ? "Docker won't answer" : `This needs ${name}`;
  const b = btn(
      "Check again",
      async () => {
        b.disabled = true;
        try {
          await gc.setup.again();
        } catch (e) {
          oops(e);
        }
        b.disabled = false;
        again();
      },
      { kind: "primary" },
    ),
    v = view(title, { text: f.text, art: "offline" });
  v.append(...(f.cmd ? [cmdline(f.cmd)] : []), b);
  return v;
}
