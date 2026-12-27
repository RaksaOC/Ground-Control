/* The pieces every app uses: building elements, icons, numbers, live data, tables, menus, dialogs, messages and charts.
   Names, logs and rows from the server are only ever put in as text, never as page code. */
import { LOGO, SMALL } from "./logo.js";
import { bar, empty as nothing, fail, waits, away } from "./states.js";
import { demo, browser } from "./demo.js";
/* While the made-up server is chosen it answers in place of the real one; settings and links still go to the desktop app. */
const desk = window.gc || browser(); let made = null;
export const gc = new Proxy({}, { get: (_, k) => (made && made[k]) || desk[k] });
/* On a Mac shortcuts use Command; elsewhere Ctrl does its work, and what's written on the screen follows. */
export const MAC = /Mac/.test(new URLSearchParams(location.search).get("os") || navigator.platform), HERE = MAC ? "this Mac" : "this computer", meta = (e) => (MAC ? e.metaKey : e.ctrlKey);
export const K = (s) => (MAC || !s ? s : String(s).replace(/[⌃⌥⇧⌘]+/g, (m) => (/[⌘⌃]/.test(m) ? "Ctrl+" : "") + (m.includes("⌥") ? "Alt+" : "") + (m.includes("⇧") ? "Shift+" : "")).replace(/⌫/g, "Backspace"));
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props && (typeof props !== "object" || props.nodeType || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v; else if (k === "style" && typeof v === "object") for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k in el && !["list", "form", "style", "role", "width", "height"].includes(k) && typeof v !== "string") el[k] = v; else if (k === "value") el.value = v; else el.setAttribute(k, v === true ? "" : k === "title" ? K(v) : v);
  }
  add(el, kids); return el;
}
export const add = (el, kids) => { for (const c of [kids].flat(9)) if (c != null && c !== false && c !== "") el.append(c.nodeType ? c : document.createTextNode(String(c))); return el; };
export const fill = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };

const P = {
  monitor: "M3 12h4l2.5-7 5 14 2.5-7h4", apps: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9", logs: "M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4",
  term: "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4", folder: "M3 6.5h6l2 2.5h10v10H3z", db: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  gauge: "M4 18a9 9 0 1 1 16 0M12 14l4-5", gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2", disk: "M4 13l2.5-8h11L20 13v6H4zM4 13h16M16 16h.01M13 16h.01",
  shield: "M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z", globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5.5 5 12.500 0 18M12 3c-5 5.5-5 12.500 0 18", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3 2", slide: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  x: "M6 6l12 12M18 6L6 18", min: "M6 12h12", max: "M6 6h12v12H6z", dots: "M6 12h.01M12 12h.01M18 12h.01", search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.500 15.500L20 20", bell: "M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15zM10 20.500h4",
  play: "M8 5.500v13l10-6.500z", stop: "M7 7h10v10H7z", pause: "M9 6v12M15 6v12", redo: "M19 12a7 7 0 1 1-2.200-5.100M19 4v4h-4", trash: "M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.500 11v5.500M13.500 11v5.500", down: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14", up: "M12 16V5M7.500 9L12 4.500 16.500 9M5 20h14",
  edit: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", plus: "M12 5v14M5 12h14", check: "M5 12.500l4.500 4.500L19 7.500", warn: "M12 4l9 16H3zM12 10v4.500M12 17.500h.01", left: "M14.500 6l-6 6 6 6", right: "M9.500 6l6 6-6 6", home: "M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z", file: "M6 3h8l4 4v14H6zM14 3v4h4", link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1",
  spark: "M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900zM18.500 15.500v5M16 18h5", map: "M6 3.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM18 3.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM12 15.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM7.200 8.200l3.600 7.500M16.800 8.200l-3.600 7.500", mark: "M7 4h10v16l-5-4-5 4z", past: "M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4M12 8v4l3 2", wrench: "M19.500 6.500l-3 3-2-2 3-3a4.500 4.500 0 0 0-5.700 5.700L4.500 17.500a1.600 1.600 0 0 0 2.300 2.300l7.300-7.300a4.500 4.500 0 0 0 5.400-6z", panes: "M4 5h16v14H4zM12 5v14M12 12h8", send: "M12 19V5M6 11l6-6 6 6",
  eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", copy: "M8 8h12v12H8zM16 8V4H4v12h4", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3", power: "M12 4v8M7 6.500a7.500 7.500 0 1 0 10 0", rocket: "M12 3c4 3 5 7.500 4 12H8c-1-4.500 0-9 4-12zM8 12l-3 4 3.500 0M16 12l3 4-3.500 0M12 9h.01M10 18l2 3 2-3", upd: "M12 19V6M6.500 11.500L12 6l5.500 5.500", back: "M9 7l-5 5 5 5M4 12h11a5 5 0 0 1 0 10", cpu: "M7 7h10v10H7zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3", server: "M4 4h16v7H4zM4 13h16v7H4zM7.500 7.500h.01M7.500 16.500h.01", dish: "M4 13a8 8 0 0 0 8 8zM8 17L16 9M16.500 8.500h.01M13 4a8 8 0 0 1 8 8",
};
export function icon(n, size) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": n === "dots" ? 3 : 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", width: size || 16, height: size || 16 })) s.setAttribute(k, v);
  p.setAttribute("d", P[n] || P.box); s.append(p); return s;
}
/* The logo (its shapes are in logo.js). */
export function brand(size = 18) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), l = size < 40 ? SMALL : LOGO; for (const [k, v] of Object.entries({ viewBox: "0 0 100 100", width: size, height: size, class: "brand", "aria-hidden": "true" })) s.setAttribute(k, v); for (const [c, d] of [["", l.dish + l.racks.join("")], ["bd", l.pointer]]) { const e = document.createElementNS(s.namespaceURI, "path"); e.setAttribute("d", d); e.setAttribute("fill", "currentColor"); if (c) e.setAttribute("class", c); s.append(e); } return s; }
/* An app's own picture (build/icons.mjs draws them). */
export const art = (id, size) => h("img", { class: "ai", src: `icons/${id}.svg`, width: size, height: size, alt: "", draggable: "false" });
export const btn = (label, onclick, o = {}) => h("button", { class: "btn" + (o.kind ? " " + o.kind : "") + (label ? "" : " sq"), type: "button", onclick, title: o.title || (label ? null : o.name), "aria-label": label ? null : o.title || o.name, disabled: o.disabled }, o.icon && icon(o.icon, 15), label);

/* ---------- numbers and dates ---------- */
export const bytes = (n, d) => { if (n == null || isNaN(n)) return "–"; let i = 0; n = +n; while (Math.abs(n) >= 1000 && i < 5) { n /= 1024; i++; } return (i && n < 100 ? n.toFixed(d ?? 1) : Math.round(n)) + " " + ["B", "KB", "MB", "GB", "TB", "PB"][i]; };
export const pct = (n) => (n < 10 ? n.toFixed(1) : Math.round(n)) + "%";
export const num = (n) => Number(n).toLocaleString("en");
export const span = (s) => { s = Math.max(0, Math.round(s)); const d = Math.floor(s / 86400), H = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return d ? `${d}d ${H}h` : H ? `${H}h ${m}m` : m ? `${m}m` : s + "s"; };
export const when = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}) }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };

/* ---------- live data ---------- */
export const live = {
  conn: { state: "connecting" }, info: null, ctr: [], sys: null, tick: null, hist: [], alerts: [], hooks: {}, settings: {}, got: new Set(), // got: which readings have come in from this server
  clear() { Object.assign(this, { info: null, ctr: [], sys: null, tick: null, hist: [] }); this.got.clear(); },
  on(k, fn) { (this.hooks[k] ||= new Set()).add(fn); return () => this.hooks[k].delete(fn); },
  fire(k, m) { for (const f of [...(this.hooks[k] || [])]) try { f(m); } catch (e) { console.error(e); } },
};
/* Looking back in time swaps the live readings for old ones, so every screen shows that moment without knowing about it. */
export const apply = (m) => {
    if (m.t === "conn") { live.conn = m; if (m.state === "none") live.clear(); }
    else if (m.t === "info") { if (live.info && live.info.host !== m.host) live.clear(); live.info = m; }
    else if (m.t === "ctr") live.ctr = m.list; else if (m.t === "sys") live.sys = m;
    else if (m.t === "tick") { live.tick = m; live.hist.push(m); if (live.hist.length > 1200) live.hist.shift(); }
    live.got.add(m.t); live.fire(m.t, m);
};
const take = (k, m) => { if (k !== "live") return live.fire(k, m); if (live.past && m.t !== "conn") { if (m.t === "tick") live.now.hist.push(m); live.now[m.t] = m.t === "ctr" ? m.list : m; return; } apply(m); }; desk.on((k, m) => { if (k === "settings" && m?.servers) live.settings.servers = m.servers; if (!(made && k === "live")) take(k, m); });
/* Starts or stops the made-up server when the chosen one changes. */
export function pickDemo() { const s = live.settings.servers?.find((s) => s.id === live.settings.current), on = !!s && !!(s.demo || live.settings.browser); if (on === !!made) return; live.clear(); if (on) made = demo(take); else { made.stop(); made = null; } }
live.on("settings", pickDemo);
/* Changes to another server. Where its things are may differ, so those settings come along. */
export async function useServer(id) { live.fire("leave"); live.settings.current = id; live.clear(); live.conn = { t: "conn", state: "connecting" }; for (const k of ["conn", "ctr"]) live.fire(k, live[k]); pickDemo(); await desk.connect(id); live.settings.paths = (await desk.settings()).paths; live.fire("settings"); }
export function setPast(f) {
  if (!f) { if (!live.past) return; const n = live.now; live.past = null; Object.assign(live, { ctr: n.ctr, sys: n.sys, tick: n.tick, hist: n.hist.slice(-1200) }); }
  else { if (!live.past) live.now = { ctr: live.ctr, sys: live.sys, tick: live.tick, hist: live.hist };
    const by = new Map(live.now.ctr.map((c) => [c.name, c])), id = (n) => by.get(n)?.id || n, ST = { r: ["running", "Running"], s: ["running", "Up (health: starting)"], u: ["running", "Up (unhealthy)"], g: ["gone", "Not running, though Docker listed it as up"], R: ["restarting", "Restarting"], p: ["paused", "Paused"], x: ["exited", "Stopped"] };
    const t = (r) => { const v = r.v, dt = v[2] + v[3]; return { at: r.at, cpu: v[0], io: 0, steal: 0, load: [v[4], v[4], v[4]], mem: { total: v[10], avail: v[10] * (1 - v[1] / 100), swapTotal: v[11], swapFree: v[11] * (1 - v[5] / 100) }, disk: { total: dt, used: v[2], avail: v[3] }, net: [v[6], v[7]], rw: [v[8], v[9]], up: null, ctr: Object.fromEntries(Object.entries(r.c).filter(([, c]) => "rsu".includes(c[0])).map(([n, c]) => [id(n), [c[1], c[2] * 1048576]])) }; };
    live.past = f.at; live.ctr = Object.entries(f.c).map(([n, c]) => ({ image: "", rules: [], ports: [], project: "", dir: "", service: "", ...by.get(n), id: id(n), name: n, state: ST[c[0]][0], status: ST[c[0]][1] })); live.sys = { failed: [], reboot: false }; live.hist = f.hist.map(t); live.tick = t(f); }
  for (const k of ["ctr", "sys", "tick"]) live.fire(k, live[k]); live.fire("past", live.past);
}
export const inPast = () => live.past && (toast("You're looking at the past. Go back to now to change things.", "bad", ["Now", () => live.fire("leave")]), true);
export const ctr = {
  sick: (c) => /\(unhealthy\)/.test(c.status), sites: (c) => [...new Set(c.rules.flatMap((r) => [...r.matchAll(/Host\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]))))],
  state(c) { return c.state !== "running" ? (c.state === "gone" ? ["bad", "Not running"] : c.state === "restarting" ? ["bad", "Restarting"] : c.state === "paused" ? ["warn", "Paused"] : ["off", "Stopped"]) : ctr.sick(c) ? ["bad", "Unhealthy"] : /health: starting/.test(c.status) ? ["warn", "Starting"] : ["ok", "Running"]; },
  tag: (img) => { const i = img.lastIndexOf(":"), t = i > img.lastIndexOf("/") ? img.slice(i + 1) : "latest"; return /^[0-9a-f]{40}$/.test(t) ? t.slice(0, 7) : t; },
  base: (img) => { const i = img.lastIndexOf(":"); return i > img.lastIndexOf("/") ? img.slice(0, i) : img; },
  key: (c) => /(^|\/)(traefik|caddy|nginx-proxy|nginx-proxy-manager)(:|$)/.test(c.image) || /(^|-)(proxy|traefik|caddy)$/.test(c.name), // losing the reverse proxy takes every site down
};
export const pill = ([k, t]) => h("span", { class: "pill " + k }, h("i"), t);

/* ---------- messages, menus, dialogs ---------- */
const over = () => document.getElementById("over");
export function toast(text, kind = "", act) {
  const box = document.querySelector(".toasts") || over().appendChild(h("div", { class: "toasts", role: "status" }));
  const t = h("div", { class: "toast " + kind }, kind && icon(kind === "bad" ? "warn" : "check"), h("span", text), act && h("button", { onclick: () => { t.remove(); act[1](); } }, act[0]), h("button", { "aria-label": "Close", onclick: () => t.remove() }, icon("x", 13)));
  box.append(t); setTimeout(() => t.remove(), kind === "bad" ? 9000 : 3800);
}
export const oops = (e) => toast(String(e?.message || e), "bad");
export function menu(at, items) {
  document.querySelector(".pop.menu")?.remove();
  const close = () => { m.remove(); removeEventListener("pointerdown", out, true); removeEventListener("keydown", key, true); removeEventListener("blur", close); };
  const out = (e) => { if (!m.contains(e.target)) close(); }, bs = () => [...m.querySelectorAll("button:not(:disabled)")];
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } const l = bs(), i = l.indexOf(document.activeElement); if (e.key === "ArrowDown") { e.preventDefault(); l[(i + 1) % l.length]?.focus(); } if (e.key === "ArrowUp") { e.preventDefault(); l[(i - 1 + l.length) % l.length]?.focus(); } };
  const m = h("div", { class: "pop menu", role: "menu" }, items.filter(Boolean).map((i) => i === "-" ? h("div", { class: "msep" }) : i.head ? h("div", { class: "mh" }, i.head) : h("button", { class: "mi" + (i.bad ? " bad" : ""), role: "menuitem", disabled: i.disabled, onclick: () => { close(); i.run(); } }, icon(i.icon || "right"), h("span", i.label), i.on && icon("check", 14), i.k && h("span", { class: "k" }, K(i.k)))));
  over().append(m);
  const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.clientX, right: at.clientX, bottom: at.clientY, top: at.clientY }, w = m.offsetWidth, H = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, at.getBoundingClientRect && r.left + w > innerWidth - 8 ? r.right - w : r.left)) + "px";
  m.style.top = (r.bottom + 4 + H > innerHeight - 8 ? Math.max(8, r.top - H - 4) : r.bottom + 4) + "px";
  setTimeout(() => { addEventListener("pointerdown", out, true); addEventListener("keydown", key, true); addEventListener("blur", close); });
  return close;
}
export function dialog(title, body, buttons, { wide } = {}) {
  return new Promise((done) => {
    const end = (v) => { d.close(); d.remove(); done(v); };
    const d = h("dialog", { class: "dlg" + (wide ? " wide" : ""), oncancel: (e) => { e.preventDefault(); end(null); } }, h("h3", title), h("div", { class: "dlg-b" }, body), h("div", { class: "dlg-f" }, buttons.map((b) => b.el = btn(b.label, () => { const v = b.value ? b.value() : true; if (v !== undefined) end(v); }, { kind: b.kind }))));
    d.addEventListener("keydown", (e) => { if (e.key === "Enter" && !/TEXTAREA|BUTTON/.test(e.target.tagName)) { e.preventDefault(); const b = buttons.at(-1).el; if (!b.disabled) b.click(); } });
    over().append(d); d.showModal(); (d.querySelector("[autofocus]") || buttons[0].el).focus();
  });
}
/* Asks first. `type` makes the person type a word, for things that can't be undone. */
export const sure = (title, text, label, { kind = "danger", type } = {}) => {
  const i = type && h("input", { class: "in", autofocus: true, "aria-label": "Type " + type, oninput: () => { b[1].el.disabled = i.value.trim() !== type; } });
  const b = [{ label: "Cancel", value: () => null }, { label, kind }];
  const p = dialog(title, [text && h("p", text), type && h("p", { class: "mut" }, "Type ", h("b", type), " to go on."), i], b); if (type) b[1].el.disabled = true; return p;
};
export const ask = (title, fields, label = "Save") => {
  const el = fields.map((f) => f.options ? h("select", { class: "in" }, f.options.map((o) => h("option", { value: o[0] ?? o, selected: (o[0] ?? o) === f.value }, o[1] ?? o))) : h("input", { class: "in" + (f.mono ? " mono" : ""), type: f.type || "text", value: f.value ?? "", placeholder: f.hint || "", autofocus: f === fields[0], spellcheck: "false" }));
  return dialog(title, h("div", { class: "form" }, fields.map((f, i) => h("label", h("span", f.label), el[i]))), [{ label: "Cancel", value: () => null }, { label, kind: "primary", value: () => { const v = Object.fromEntries(fields.map((f, i) => [f.key, el[i].value.trim()])); const miss = fields.findIndex((f) => !f.optional && !v[f.key]); if (miss >= 0) { el[miss].focus(); return undefined; } return v; } }]);
};
export const copy = (t) => navigator.clipboard.writeText(t).then(() => toast("Copied", "ok"));
/* Runs an action, says how it went, and stops the button being pressed twice. */
export async function act(name, args, done, el) {
  if (inPast()) return false; if (el) { if (el.disabled) return; el.disabled = true; el.classList.add("busy"); }
  try { const r = await gc.op(name, args); if (done) toast(done, "ok"); return r === "" ? true : r ?? true; } catch (e) { oops(e); return false; } finally { if (el) { el.disabled = false; el.classList.remove("busy"); } }
}
/* A longer job: its output in a panel, live. */
export async function job(title, name, args) {
  if (inPast()) return false;
  const pre = h("pre", { class: "out" }), st = h("span", { class: "mut" }, "Working…"), spin = h("i", { class: "spin" }), b = [{ label: "Hide" }];
  let id, end, buf = []; const off = live.on("job", (m) => {
    if (!id) return buf.push(m); if (m.id !== id) return;
    if (m.d) { const low = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40; pre.append(strip(m.d)); if (pre.textContent.length > 4e5) pre.textContent = pre.textContent.slice(-2e5); if (low) pre.scrollTop = 1e9; }
    if (m.end) { off(); spin.remove(); st.textContent = m.code ? "Failed. " + (m.err || "") : "Done"; st.className = m.code ? "bad-t" : "ok-t"; b[0].el.lastChild.textContent = "Close"; if (!st.isConnected) toast(title + (m.code ? " failed" : " finished"), m.code ? "bad" : "ok"); end(!m.code); }
  });
  const done = new Promise((r) => (end = r));
  dialog(title, [h("div", { class: "row" }, spin, st), pre], b, { wide: true });
  try { id = await gc.job(name, args, title); const e = buf; buf = []; e.forEach((m) => live.fire("job", m)); } catch (e) { off(); spin.remove(); st.textContent = e.message; st.className = "bad-t"; end(false); }
  return done;
}
export const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "").replace(/[^\n]*\r(?!\n)/g, "");

/* ---------- table: keeps its rows between updates, so hovering and selecting stay put ---------- */
/* empty: a line, or [line, { text, go }]. With `src` ("ctr") and `w` it waits for those live readings by itself; without, call wait() and fail(). */
export function table({ cols, key, open, menu: mk, sort, empty = "Nothing here", rowClass, select, src, w }) {
  let rows = [], shown = [], q = "", by = sort || [0, 1]; const trs = new Map();
  const body = h("tbody"), none = h("div"), sk = h("tbody", { class: "tsk", hidden: true }), W = ["62%", "44%", "56%", "70%", "38%", "50%"]; let bad = null, hold = !src, now;
  sk.append(...Array.from({ length: 14 }, (_, r) => h("tr", cols.map((c, i) => h("td", { class: c.r ? "r" : null }, bar(c.r ? 38 : W[(r + i * 2) % 6], 10))), mk && h("td"))));
  const head = h("tr", cols.map((c, i) => h("th", { class: c.r ? "r" : null, style: c.w ? { width: c.w } : null }, c.val ? h("button", { onclick: () => { by = [i, by[0] === i ? -by[1] : c.r ? -1 : 1]; draw(); } }, c.name) : c.name)), mk && h("th", { style: { width: "44px" } }));
  const el = h("div", { class: "tw" }, h("table", { class: "t" }, h("thead", head), body, sk), none);
  function draw() {
    [...head.children].forEach((t, i) => t.setAttribute("aria-sort", by[0] === i ? (by[1] > 0 ? "ascending" : "descending") : "none"));
    const v = cols[by[0]].val, l = rows.filter((r) => !q || cols.some((c) => c.val && String(c.find ? c.find(r) : c.val(r)).toLowerCase().includes(q)));
    if (v) l.sort((a, b) => { const x = v(a), y = v(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true, sensitivity: "base" })) * by[1]; });
    shown = l; const seen = new Set();
    l.forEach((r, i) => {
      const k = key(r); seen.add(k); let t = trs.get(k);
      if (!t) {
        t = { tr: h("tr", { tabindex: open ? "0" : null }), sig: [] }; t.tds = cols.map((c) => h("td", { class: (c.r ? "r " : "") + (c.cls || "") })); t.tr.append(...t.tds);
        if (mk) t.tr.append(h("td", h("button", { class: "ib more", "aria-label": "More", onclick: (e) => { e.stopPropagation(); menu(e.currentTarget, mk(t.r)); } }, icon("dots"))));
        if (open) { t.tr.addEventListener("click", (e) => { if (!e.target.closest("button,a,input") && !String(getSelection())) select ? select(t.r, e) : open(t.r); }); if (select) t.tr.addEventListener("dblclick", (e) => { if (!e.target.closest("button,a,input")) open(t.r); });
          t.tr.addEventListener("keydown", (e) => { if (e.target !== t.tr) return; if (e.key === "Enter") open(t.r); const to = e.metaKey || e.altKey ? null : e.key === "ArrowDown" ? t.tr.nextSibling : e.key === "ArrowUp" ? t.tr.previousSibling : null; if (to) { e.preventDefault(); to.focus(); select?.(shown[[...body.children].indexOf(to)], e); } }); }
        if (mk) t.tr.addEventListener("contextmenu", (e) => { e.preventDefault(); menu(e, mk(t.r)); });
        trs.set(k, t);
      }
      t.r = r; if (rowClass) t.tr.className = rowClass(r) || "";
      cols.forEach((c, n) => { const s = c.sig ? c.sig(r) : c.show ? null : c.val(r); if (s !== null && t.sig[n] === s) return; t.sig[n] = s; const x = c.show ? c.show(r) : s; if (x?.nodeType || Array.isArray(x)) fill(t.tds[n], x); else if (t.tds[n].textContent !== String(x ?? "")) t.tds[n].textContent = x ?? ""; });
      if (body.children[i] !== t.tr) body.insertBefore(t.tr, body.children[i] || null);
    });
    for (const [k, t] of trs) if (!seen.has(k)) { t.tr.remove(); trs.delete(k); }
    const st = l.length ? "" : bad ? bad : q && rows.length ? "match" : hold ? "wait" : (src && waits(src)) || "empty", id = st === "away" ? st + live.conn.state : st === "empty" && typeof empty === "function" ? st + empty()[0] : st; sk.hidden = st !== "wait"; if (id === now) return; now = id; none.hidden = !st || st === "wait";
    if (!none.hidden) fill(none, bad ? fail(bad.e, bad.again) : st === "match" ? nothing("No match", { small: true }) : st === "away" ? away() : nothing(...[typeof empty === "function" ? empty() : empty].flat()));
  }
  if (w && src) w.on("conn", draw);
  return { el, set(r) { rows = r; bad = null; hold = false; draw(); }, wait() { rows = []; bad = null; hold = true; draw(); }, fail(e, again) { rows = []; bad = { e, again }; draw(); }, find(t) { q = t.trim().toLowerCase(); draw(); }, get rows() { return rows; }, get shown() { return shown; }, focus: (r) => trs.get(key(r))?.tr.focus(), draw };
}
export const finder = (fn, ph = "Search") => { const i = h("input", { type: "search", placeholder: ph, "aria-label": ph, spellcheck: "false", oninput: () => fn(i.value) }); return Object.assign(h("label", { class: "srch" }, icon("search", 14), i), { input: i }); };
export function tabs(list, pick, now = 0) {
  const el = h("div", { class: "seg", role: "tablist" }, list.map((t, i) => h("button", { role: "tab", onclick: () => set(i) }, t)));
  const set = (i) => { [...el.children].forEach((b, n) => b.setAttribute("aria-selected", n === i)); pick(i); };
  [...el.children].forEach((b, n) => b.setAttribute("aria-selected", n === now)); el.set = set; return el;
}
export const sw = (on, fn, label) => { const b = h("button", { class: "tog", role: "switch", "aria-checked": String(!!on), "aria-label": label, onclick: () => { const v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", v); fn(v, b); } }, h("i")); return b; };
export const meter = (v, warn = 80, bad = 92) => h("span", { class: "meter " + (v >= bad ? "bad" : v >= warn ? "warn" : "") }, h("i", { style: { width: Math.min(100, Math.max(0, v)) + "%" } }));

/* ---------- a chart over time, with a line that follows the mouse ---------- */
export function chart({ title, series, max, fmt, height = 120 }) {
  const NS = "http://www.w3.org/2000/svg", mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const W = 600, H = height, svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", role: "img", "aria-label": title }), tip = h("div", { class: "ctip", hidden: true }), rule = h("i", { class: "crule", hidden: true });
  for (const y of [0, .5, 1]) svg.append(mk("line", { x1: 0, x2: W, y1: 1 + y * (H - 2), y2: 1 + y * (H - 2), class: "grid" }));
  const ps = series.map((s, i) => { const a = series.length === 1 ? mk("path", { class: "area s" + i }) : null, l = mk("path", { class: "line s" + i }); if (a) svg.append(a); svg.append(l); return [a, l]; });
  const top = h("span", { class: "cmax" }), now = h("b"), box = h("div", { class: "cbox", style: { height: H + "px" } }, svg, top, rule, tip); let data = [], m = 1;
  const el = h("section", { class: "card chart" }, h("header", h("h4", title), series.length > 1 ? h("span", { class: "leg" }, series.map((s, i) => h("span", h("i", { class: "s" + i }), s.name, h("b")))) : now), box);
  box.addEventListener("pointermove", (e) => { if (data.length < 2) return; const r = box.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, i = Math.max(0, Math.min(data.length - 1, Math.round(f * (data.length - 1)))), x = i / (data.length - 1); rule.hidden = tip.hidden = false; rule.style.left = x * 100 + "%"; fill(tip, h("small", new Date(data[i].at * 1000).toLocaleTimeString()), series.map((s) => h("div", series.length > 1 ? s.name + " " : "", h("b", fmt(s.get(data[i])))))); tip.style.left = `clamp(0px, calc(${x * 100}% - ${tip.offsetWidth / 2}px), calc(100% - ${tip.offsetWidth}px))`; });
  box.addEventListener("pointerleave", () => { rule.hidden = tip.hidden = true; });
  return { el, set(d) {
    data = d.length > 400 ? d.filter((_, i) => (d.length - 1 - i) % Math.ceil(d.length / 400) === 0) : d; if (!data.length) return;
    m = max || Math.max(1, ...data.flatMap((x) => series.map((s) => s.get(x)))) * 1.1; top.textContent = fmt(m);
    series.forEach((s, i) => { const pt = data.map((x, n) => `${(data.length < 2 ? W : (n / (data.length - 1)) * W).toFixed(1)},${(1 + (1 - Math.min(1, s.get(x) / m)) * (H - 2)).toFixed(1)}`), l = "M" + pt.join("L"); ps[i][1].setAttribute("d", l); ps[i][0]?.setAttribute("d", l + `L${W},${H}L0,${H}Z`); });
    const last = data.at(-1); if (series.length > 1) el.querySelectorAll(".leg b").forEach((b, i) => (b.textContent = fmt(series[i].get(last)))); else now.textContent = fmt(series[0].get(last));
  } };
}
export const saveSettings = (o) => { Object.assign(live.settings, o); pickDemo(); return gc.save(o).catch(oops); };
