/* A new app from a GitHub repo or a ready image. What will happen is spelled out before anything does. */
import { h, live, gc, fill, icon, btn, tabs, toast, oops, sure, act, job, finder, sw, when, ctr, inPast } from "../lib/core.js";
import { open } from "../shell/wm.js";
import { nice } from "../services/brain.js";
import { skel, empty, fail } from "../lib/states.js";
import type { DesktopApp } from "../models/ui.js";
import type { Repo, RepoLook } from "../../models/ops.js";
const NAME = /^[a-z][a-z0-9-]{1,40}$/,
  HOST = /^(?=.{4,200}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/,
  IMG = /^[A-Za-z0-9][A-Za-z0-9_./:@-]{0,300}$/,
  LINE = /^\s*(#.*|(export\s+)?[A-Za-z_][A-Za-z0-9_]*=.*)?$/;
const clean = (s: string) =>
  s
    .split("/")
    .pop()!
    .replace(/[:@].*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "")
    .slice(0, 40);
/* The domains the websites here already use, the most common first. */
const bases = () => {
  const n: Record<string, number> = {};
  for (const s of live.ctr.flatMap(ctr.sites)) {
    const p = s.split("."),
      b = p.length > 2 ? p.slice(1).join(".") : s;
    n[b] = (n[b] || 0) + 1;
  }
  return Object.entries(n)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map((x) => x[0]);
};
export default {
  id: "newapp",
  needs: "docker",
  name: "New app",
  icon: "plus",
  hue: 285,
  w: 860,
  h: 640,
  async open(w) {
    let src = 0,
      repo = "",
      info: RepoLook | null = null,
      bad = "",
      build = true,
      made: { repo: string; name: string; sha: string | undefined } | null = null,
      put_: { id: string; dir: string } | null = null,
      busy = false,
      names: string[] = [],
      repos: Repo[] | null = null,
      t: number,
      seq = 0;
    const seen = new Set(),
      own = new Set(),
      B = bases();
    const inp = (label: string, o: { mono?: boolean; hint?: string; value?: string; type?: string } = {}) =>
      h("input", {
        class: "in" + (o.mono ? " mono" : ""),
        "aria-label": label,
        placeholder: o.hint || "",
        value: o.value || "",
        type: o.type || "text",
        spellcheck: "false",
        autocomplete: "off",
      });
    const el: Record<string, HTMLInputElement | HTMLTextAreaElement> = {
        image: inp("Image", { mono: true, hint: "nginx:1.27" }),
        name: inp("Name", { hint: "my-app" }),
        host: inp("Address"),
        port: inp("Port", { mono: true }),
        mem: inp("Memory limit in MB", { mono: true, value: "512" }),
        env: h("textarea", {
          class: "in mono",
          rows: "5",
          "aria-label": "Secrets",
          placeholder: "API_KEY=…",
          spellcheck: "false",
          wrap: "off",
        }),
      },
      err: Record<string, HTMLElement> = {},
      v = (k: string) => el[k].value.trim();
    const base = h(
        "select",
        { "aria-label": "Domain", onchange: () => upd() },
        B.map((b) => h("option", { value: b }, "." + b)),
        h("option", { value: "own" }, "Another domain"),
        h("option", { value: "" }, "No website"),
      ),
      host = () =>
        !base.value ? "" : base.value === "own" ? v("host").toLowerCase() : v("host") && v("host").toLowerCase() + "." + base.value;
    const own_ = () => src === 0 && build && !!info && !info.builds,
      image = (tag: string) =>
        own_()
          ? `ghcr.io/${repo.toLowerCase()}/${made?.repo === repo ? made.name : v("name")}` + tag
          : v("image") && (src ? v("image") : ctr.base(v("image")) + tag);
    const checks: Record<string, () => string> = {
      image: () => (own_() ? "" : !v("image") ? "Name the image." : !IMG.test(v("image")) ? "That isn't an image name." : ""),
      name: () =>
        !v("name")
          ? "Give it a name."
          : !NAME.test(v("name"))
            ? "Use small letters, numbers and -, starting with a letter."
            : names.includes(v("name")) || live.ctr.some((c) => c.name === v("name"))
              ? "There is already an app with that name."
              : "",
      host: () => {
        const x = host(),
          c = x && live.ctr.find((y) => ctr.sites(y).includes(x));
        return !base.value
          ? ""
          : !v("host")
            ? "Choose an address."
            : !HOST.test(x)
              ? "That isn't a web address."
              : c
                ? nice(c.name) + " already uses this address."
                : "";
      },
      port: () =>
        !base.value
          ? ""
          : !/^\d+$/.test(v("port")) || +v("port") < 1 || +v("port") > 65535
            ? "The port the app listens on, like 3000."
            : "",
      mem: () =>
        v("mem") && (!/^\d+$/.test(v("mem")) || +v("mem") < 32 || +v("mem") > 65536) ? "Between 32 and 65536, or empty for no limit." : "",
      env: () => {
        const i = el.env.value.split("\n").findIndex((l) => !LINE.test(l));
        return i < 0 ? "" : `Line ${i + 1} should look like NAME=value.`;
      },
    };
    const F: Record<string, HTMLDivElement> = {},
      field = (k: string, label: string, body?: HTMLDivElement, hint?: HTMLElement) =>
        (F[k] = h("div", { class: "fld" }, h("span", label), body || el[k], hint, (err[k] = h("small", { class: "bad-t", hidden: true }))));
    for (const k in el) {
      el[k].addEventListener("input", () => {
        own.add(k);
        if (k === "name" && !own.has("host") && base.value && base.value !== "own") el.host.value = v("name");
        upd();
      });
      el[k].addEventListener("change", () => {
        seen.add(k);
        upd();
      });
    }
    const guess = (n: string) => {
      if (!own.has("name")) {
        el.name.value = n;
        if (!own.has("host") && base.value !== "own") el.host.value = n;
      }
    };
    el.image.addEventListener("change", () => {
      if (src) {
        guess(clean(v("image")));
        upd();
      }
    });

    /* ---------- where it comes from ---------- */
    const from = h("div", { class: "mkfrom" }),
      look = async (r: string) => {
        const n = ++seq;
        repo = r;
        info = null;
        bad = "";
        made = made?.repo === r ? made : null;
        guess(clean(r));
        drawFrom();
        try {
          const i = await gc.op("gh.look", { repo: r });
          if (n !== seq) return;
          info = i;
          if (!own.has("port")) el.port.value = String(i.port);
          const had = live.ctr.find((c) => c.image.startsWith(`ghcr.io/${r.toLowerCase()}/`));
          el.image.value = had ? ctr.base(had.image) : "ghcr.io/" + r.toLowerCase();
        } catch (e) {
          if (n === seq) bad = (e as Error).message;
        }
        if (n === seq) drawFrom();
      };
    const change = () => {
      seq++;
      repo = "";
      info = null;
      bad = "";
      drawFrom();
    };
    function drawFrom() {
      if (src) fill(from);
      else if (repo)
        fill(
          from,
          h(
            "div",
            { class: "set" },
            h("div", h("b", repo), info && h("small", info.private ? "Private" : "Public", info.dockerfile && "  ·  port " + info.port)),
            !info && !bad && h("i", { class: "spin" }),
            btn("Change", change),
          ),
          bad
            ? h("p", { class: "bad-t" }, bad)
            : info && !info.dockerfile
              ? h(
                  "div",
                  h(
                    "p",
                    { class: "bad-t" },
                    "This repo has no Dockerfile, so it can't become an app yet. Add one to its main folder, push it, and look again.",
                  ),
                  btn("Look again", () => look(repo), { icon: "redo" }),
                )
              : info &&
                !info.builds &&
                h(
                  "div",
                  { class: "set" },
                  h(
                    "div",
                    "Build it on GitHub",
                    h("small", `Adds a file that builds the image after every push. This makes one commit in ${repo}, on ${info.branch}.`),
                  ),
                  sw(
                    build,
                    (x) => {
                      build = x;
                      upd();
                    },
                    "Build it on GitHub",
                  ),
                ),
        );
      else if (bad) fill(from, fail(bad, load, { small: true }));
      else {
        const l = h("div", { class: "picks" }),
          f = finder((q) => put(q.toLowerCase()), "Find a repo"),
          put = (q: string) => {
            const m = (repos || []).filter((r) => (r.nameWithOwner + " " + (r.description || "")).toLowerCase().includes(q));
            fill(
              l,
              m.map((r) =>
                h(
                  "button",
                  { class: "nav", title: r.description || null, onclick: () => look(r.nameWithOwner) },
                  icon("folder"),
                  h("span", r.nameWithOwner),
                  h("small", when(r.pushedAt)),
                ),
              ),
              !m.length &&
                (!repos
                  ? skel.nav(8)
                  : repos.length
                    ? empty("No match", { small: true })
                    : empty("No repos yet", { small: true, text: "This GitHub account has none." })),
            );
          };
        fill(from, f, l);
        put("");
      }
      upd();
    }
    const load = async () => {
      bad = "";
      drawFrom();
      try {
        repos = await gc.op("gh.repos");
      } catch (e) {
        bad = (e as Error).message;
      }
      if (!src && !repo) drawFrom();
    };

    /* ---------- what will happen ---------- */
    const steps = h("ol", { class: "steps" }),
      yaml = h("pre", { class: "pre code" }),
      dns = h("small", { class: "mut" }, "Its DNS has to point to this server."),
      go = btn("Create", () => create(), { kind: "primary", icon: "plus", title: "Create  ⌘Return" }),
      say = h("span", { class: "mut" });
    const args = (tag: string) => ({
      name: v("name"),
      image: image(tag),
      host: host(),
      port: +v("port") || 0,
      mem: +v("mem") || 0,
      env: el.env.value.trim() ? "# Added next\n" : "",
    });
    const ready = () => src === 1 || !!info?.dockerfile,
      wrong = () => Object.keys(checks).filter((k) => checks[k]());
    function upd() {
      for (const k in checks) {
        const m = seen.has(k) ? checks[k]() : "";
        err[k].textContent = m;
        err[k].hidden = !m;
        el[k].setAttribute("aria-invalid", !!m);
      }
      rest.hidden = !ready();
      F.image.hidden = own_();
      F.port.hidden = !base.value;
      el.host.hidden = !base.value;
      el.host.placeholder = base.value === "own" ? "app.example.com" : "my-app";
      dns.hidden = base.value !== "own";
      go.disabled = busy || !ready();
      const n = v("name") || "the app",
        x = host();
      fill(
        steps,
        ready()
          ? [
              own_() && h("li", `One commit in ${repo}: a file that builds its image`),
              h(
                "li",
                `A folder called ${n} on the server`,
                h("small", el.env.value.trim() ? "With its compose file and its secrets" : "With its compose file"),
              ),
              src
                ? h("li", "The server downloads the image and starts it")
                : [
                    own_() && h("li", "GitHub builds the image", h("small", "Usually a few minutes")),
                    h("li", "You press Deploy when the build is done"),
                  ],
              x && h("li", `https://${x} opens it`, h("small", "With its own certificate")),
            ].flat()
          : h("p", { class: "mut" }, src ? "" : "Choose a repo first."),
      );
      clearTimeout(t);
      t = setTimeout(async () => {
        if (!ready() || checks.image() || checks.name() || checks.host() || checks.port() || checks.mem())
          return void (yaml.textContent = "Fill in the form first.");
        try {
          yaml.textContent = await gc.op("app.preview", args(":newest-commit"));
        } catch (e) {
          yaml.textContent = (e as Error).message;
        }
      }, 250);
    }
    async function create() {
      if (busy || !ready() || inPast()) return;
      for (const k in checks) seen.add(k);
      upd();
      const no = wrong();
      if (no.length) return el[no[0]].focus();
      const env = el.env.value.trim(),
        name = v("name");
      busy = true;
      upd();
      try {
        let tag = "";
        if (!src) {
          say.textContent = "Asking GitHub…";
          if (own_() && made?.repo !== repo) {
            const r = await gc.op("gh.addBuild", { repo, name, dockerfile: info!.dockerfile });
            if (r.had) {
              await look(repo);
              throw new Error("This repo already builds an image. Check the image name, then create it.");
            }
            made = { repo, name, sha: r.sha };
          }
          tag = ":" + (own_() ? made!.sha : await gc.op("gh.head", { repo }));
        }
        say.textContent = "Making its folder…";
        const a = args(tag),
          id = JSON.stringify(a);
        if (put_?.id !== id) {
          const r = await act("app.create", a);
          if (r === false) return;
          put_ = { id, dir: String(r).trim() };
        }
        const d = put_.dir;
        /* The secrets go separately, as file contents, so they never end up in the list of what was done. */
        if (env && (await act("app.save", { dir: d, file: ".env", text: env + "\n" })) === false)
          return void toast("Its folder is there, but the secrets weren't saved. Press Create to try that part again.", "bad");
        w.guard = null;
        w.close();
        if (!src) {
          toast(name + " is ready to deploy", "ok");
          return open("apps", { name, tab: "Deploys" });
        }
        open("apps", { name, tab: "Overview" });
        job("Start " + name, "app.compose", { dir: d, act: "up" });
      } catch (e) {
        oops(e);
      } finally {
        busy = false;
        say.textContent = "";
        upd();
      }
    }

    const rest = h(
      "div",
      { class: "form" },
      field("image", "Image"),
      field("name", "Name"),
      field("host", "Address", h("div", { class: "row" }, el.host, base), dns),
      field("port", "Port"),
      field("mem", "Memory limit in MB"),
      field("env", "Secrets, one per line"),
    );
    w.body.append(
      h(
        "div",
        { class: "mk" },
        h(
          "div",
          { class: "pad" },
          tabs(["GitHub repo", "Docker image"], (i) => {
            src = i;
            if (i) {
              seq++;
              repo = "";
              info = null;
              el.image.value = "";
              if (!own.has("port")) el.port.value = "80";
            }
            bad = "";
            seen.clear();
            drawFrom();
            if (!i && !repos) load();
          }),
          from,
          rest,
        ),
        h("div", { class: "pad" }, h("h4", { class: "sec" }, "What will happen"), steps, h("details", h("summary", "Compose file"), yaml)),
      ),
      h("div", { class: "bari mkgo" }, h("span", { class: "sp" }), say, go),
    );
    w.guard = async () =>
      busy
        ? (toast("Still working on it."), false)
        : !el.env.value.trim() || !!(await sure("Close without creating it?", "The secrets you typed are not kept.", "Close"));
    w.keys = { "cmd+Enter": create };
    w.on("ctr", () => upd());
    w.onClose(() => clearTimeout(t));
    gc.op("app.list").then(
      (r) => {
        names = r.apps.map((a) => a.name);
        upd();
      },
      () => {},
    );
    load();
  },
} satisfies DesktopApp;
