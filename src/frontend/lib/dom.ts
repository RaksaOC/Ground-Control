import type { ButtonOptions, Child, Props } from "../models/ui.js";
import { LOGO, SMALL } from "./logo.js";
import { K } from "./platform.js";

/* Building elements, icons and buttons. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props<HTMLElementTagNameMap[K]> | Child,
  ...kids: Child[]
): HTMLElementTagNameMap[K];
export function h(tag: string, props?: any, ...kids: Child[]): HTMLElement {
  const el: any = document.createElement(tag);
  if (props && (typeof props !== "object" || props.nodeType || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries<any>(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") for (const [a, b] of Object.entries<any>(v)) el.style.setProperty(a, b);
    else if (k in el && !["list", "form", "style", "role", "width", "height"].includes(k) && typeof v !== "string") el[k] = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : k === "title" ? K(v) : v);
  }
  add(el, kids);
  return el;
}
const add = <E extends Element>(el: E, kids: Child): E => {
  for (const c of [kids].flat(9) as (Node | string | number | true | null | undefined | false)[])
    if (c != null && c !== false && c !== "") el.append((c as Node).nodeType ? (c as Node) : document.createTextNode(String(c)));
  return el;
};
export const fill = <E extends Element>(el: E, ...kids: Child[]): E => {
  el.replaceChildren();
  return add(el, kids);
};

const P: Record<string, string> = {
  monitor: "M3 12h4l2.5-7 5 14 2.5-7h4",
  apps: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  logs: "M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4",
  term: "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4",
  folder: "M3 6.5h6l2 2.5h10v10H3z",
  db: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  gauge: "M4 18a9 9 0 1 1 16 0M12 14l4-5",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2",
  disk: "M4 13l2.5-8h11L20 13v6H4zM4 13h16M16 16h.01M13 16h.01",
  shield: "M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5.5 5 12.500 0 18M12 3c-5 5.5-5 12.500 0 18",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3 2",
  slide: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  x: "M6 6l12 12M18 6L6 18",
  min: "M6 12h12",
  max: "M6 6h12v12H6z",
  dots: "M6 12h.01M12 12h.01M18 12h.01",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.500 15.500L20 20",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15zM10 20.500h4",
  play: "M8 5.500v13l10-6.500z",
  stop: "M7 7h10v10H7z",
  pause: "M9 6v12M15 6v12",
  redo: "M19 12a7 7 0 1 1-2.200-5.100M19 4v4h-4",
  trash: "M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.500 11v5.500M13.500 11v5.500",
  down: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14",
  up: "M12 16V5M7.500 9L12 4.500 16.500 9M5 20h14",
  edit: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  plus: "M12 5v14M5 12h14",
  check: "M5 12.500l4.500 4.500L19 7.500",
  warn: "M12 4l9 16H3zM12 10v4.500M12 17.500h.01",
  left: "M14.500 6l-6 6 6 6",
  right: "M9.500 6l6 6-6 6",
  home: "M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1",
  spark: "M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900zM18.500 15.500v5M16 18h5",
  map: "M6 3.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM18 3.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM12 15.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM7.200 8.200l3.600 7.500M16.800 8.200l-3.600 7.500",
  mark: "M7 4h10v16l-5-4-5 4z",
  past: "M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4M12 8v4l3 2",
  wrench:
    "M19.500 6.500l-3 3-2-2 3-3a4.500 4.500 0 0 0-5.700 5.700L4.500 17.500a1.600 1.600 0 0 0 2.300 2.300l7.300-7.300a4.500 4.500 0 0 0 5.400-6z",
  panes: "M4 5h16v14H4zM12 5v14M12 12h8",
  send: "M12 19V5M6 11l6-6 6 6",
  eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  power: "M12 4v8M7 6.500a7.500 7.500 0 1 0 10 0",
  rocket: "M12 3c4 3 5 7.500 4 12H8c-1-4.500 0-9 4-12zM8 12l-3 4 3.500 0M16 12l3 4-3.500 0M12 9h.01M10 18l2 3 2-3",
  upd: "M12 19V6M6.500 11.500L12 6l5.500 5.500",
  back: "M9 7l-5 5 5 5M4 12h11a5 5 0 0 1 0 10",
  cpu: "M7 7h10v10H7zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3",
  server: "M4 4h16v7H4zM4 13h16v7H4zM7.500 7.500h.01M7.500 16.500h.01",
  dish: "M4 13a8 8 0 0 0 8 8zM8 17L16 9M16.500 8.500h.01M13 4a8 8 0 0 1 8 8",
};
export function icon(n: string, size?: number) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    p = document.createElementNS(s.namespaceURI, "path");
  for (const [k, v] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": n === "dots" ? 3 : 1.8,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    width: size || 16,
    height: size || 16,
  }))
    s.setAttribute(k, v);
  p.setAttribute("d", P[n] || P.box);
  s.append(p);
  return s;
}
/* The logo (its shapes are in logo.js). */
export function brand(size = 18) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    l = size < 40 ? SMALL : LOGO;
  for (const [k, v] of Object.entries({ viewBox: "0 0 100 100", width: size, height: size, class: "brand", "aria-hidden": "true" }))
    s.setAttribute(k, v);
  for (const [c, d] of [
    ["", l.dish + l.racks.join("")],
    ["bd", l.pointer],
  ]) {
    const e = document.createElementNS(s.namespaceURI, "path");
    e.setAttribute("d", d);
    e.setAttribute("fill", "currentColor");
    if (c) e.setAttribute("class", c);
    s.append(e);
  }
  return s;
}
/* An app's own picture (scripts/icons.mts draws them). */
export const art = (id: string, size: number) =>
  h("img", { class: "ai", src: `icons/${id}.svg`, width: size, height: size, alt: "", draggable: "false" });
export const btn = (label: Child, onclick: Props<HTMLButtonElement>["onclick"], o: ButtonOptions = {}) =>
  h(
    "button",
    {
      class: "btn" + (o.kind ? " " + o.kind : "") + (label ? "" : " sq"),
      type: "button",
      onclick,
      title: o.title || (label ? null : o.name),
      "aria-label": label ? null : o.title || o.name,
      disabled: o.disabled,
    },
    o.icon && icon(o.icon, 15),
    label,
  );
