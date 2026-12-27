/* The genie: a picture of the window, bent row by row into its dock icon (or out of it). A window that was never on screen has no
   picture yet, so an empty one in the same colours is drawn for it, and the real window takes over at the end. */
import { gc } from "./core.js";
const still = matchMedia("(prefers-reduced-motion: reduce)"), shots = new Map(), BAR = 38;
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), mix = (a, b, t) => a + (b - a) * t, lim = (t) => Math.max(0, Math.min(1, t));
export const shoot = async (w) => { try { const r = w.el.getBoundingClientRect(), b = await gc.shot({ x: r.x, y: r.y, width: r.width, height: r.height }); if (b) shots.set(w.id, await createImageBitmap(new Blob([b], { type: "image/jpeg" }))); } catch {} return shots.get(w.id); };
function blank(w, r) {
  const k = devicePixelRatio, c = new OffscreenCanvas(r.width * k, r.height * k), x = c.getContext("2d"), s = getComputedStyle(document.documentElement), v = (n) => { x.fillStyle = "#888"; x.fillStyle = s.getPropertyValue(n).trim() || "#888"; };
  x.scale(k, k); v("--bg"); x.globalAlpha = .86; x.fillRect(0, 0, r.width, r.height); x.globalAlpha = 1; v("--surface-2"); x.fillRect(0, 0, r.width, 42); ["#ff5f57", "#febc2e", "#28c840"].forEach((f, i) => { x.fillStyle = f; x.beginPath(); x.arc(20 + i * 20, 21, 6, 0, 7); x.fill(); }); v("--ink"); x.font = "650 13.5px " + s.getPropertyValue("--f-body"); x.fillText(w.app.name, 82, 26); return c;
}
/* way 1: into the dock. way -1: out of it. */
export function genie(w, way, img) {
  if (still.matches || document.hidden) return Promise.resolve();
  const r = w.el.getBoundingClientRect(), d = document.querySelector(`#dock [data-app="${w.id}"] .dt, #dock [data-in~="${w.id}"] .dt`)?.getBoundingClientRect(), D = document.getElementById("dock").getBoundingClientRect(), hid = D.top > innerHeight - 20;
  const tx = d ? d.left + d.width / 2 : innerWidth / 2, ty = hid || !d ? innerHeight : d.top + d.height * .45, tw = 34; img ||= blank(w, r); if (ty - r.top < 60) return Promise.resolve();
  const k = Math.min(2, devicePixelRatio), cv = document.createElement("canvas"); cv.className = "genie"; cv.width = innerWidth * k; cv.height = innerHeight * k; document.body.append(cv); const x = cv.getContext("2d"); x.scale(k, k); x.imageSmoothingQuality = "medium"; const T = way > 0 ? 460 : 400, R = parseFloat(getComputedStyle(w.el).borderTopLeftRadius) || 0;
  const draw = (p) => {
    x.clearRect(0, 0, innerWidth, innerHeight); const a = ease(lim(p / .5)), b = ease(lim((p - .22) / .78)), top = mix(r.top, ty, b), tall = mix(r.height, Math.max(r.height, ty - r.top), a) * mix(1, .35, b), end = Math.min(ty, top + tall), step = 1.5;
    x.globalAlpha = p > .9 ? (1 - p) * 10 : 1;
    for (let y = top; y < end; y += step) { const v = (y - top) / tall, f = lim((y - r.top) / (ty - r.top)), s = f * f * (3 - 2 * f), L = mix(r.left, mix(r.left, tx - tw / 2, s), a), Rr = mix(r.right, mix(r.right, tx + tw / 2, s), a), e = Math.min(y - top, end - y), c = a < .3 && e < R ? R - Math.sqrt(R * R - (R - e) ** 2) : 0; const W = Rr - L, cs = (c / W) * img.width; x.drawImage(img, cs, v * img.height, img.width - 2 * cs, Math.max(1, (step / tall) * img.height), L + c, y, W - 2 * c, step + .6); }
  };
  return new Promise((ok) => { let t0; draw(way > 0 ? 0 : 1); const go = (t) => { t0 ??= t; const q = lim((t - t0) / T); draw(way > 0 ? q : 1 - q); if (q < 1) requestAnimationFrame(go); else { ok(); requestAnimationFrame(() => cv.remove()); } }; requestAnimationFrame(go); setTimeout(() => { cv.remove(); ok(); }, T + 500); });
}
export const kept = (id) => shots.get(id);
