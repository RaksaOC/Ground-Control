/* The page: one scroll through what the app does, and under it what it needs and how to connect. */
import Lenis from 'lenis';
import { $, $$, calm } from './lib/dom.js';
import { page } from './page/page.js';
import { steps } from './page/steps.js';
import { run } from './scene/show.js';
import { Stage } from './scene/world.js';

page();
let stage: Stage | undefined;
try {
  stage = new Stage($<HTMLCanvasElement>('#stage'));
} catch (e) {
  console.warn(e);
  document.documentElement.classList.add('nogl');
}
const lenis = calm ? null : new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
if (lenis) {
  const f = (t: number) => {
    lenis.raf(t);
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
$$('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const x = $(a.getAttribute('href')!);
    if (!x) return;
    e.preventDefault();
    const to = x.id === 'download' ? document.documentElement.scrollHeight - innerHeight : x;
    lenis ? lenis.scrollTo(to, { duration: 1.6 }) : to === x ? x.scrollIntoView() : scrollTo(0, to as number);
  }),
);
if (!stage) {
  const f = $<HTMLVideoElement>('#film-i');
  f.src = '/assets/film.mp4';
  if (!calm) f.play().catch(() => {});
}
steps(lenis, calm || !stage);
if (stage)
  document.fonts
    .load('900 40px Archivo')
    .then(() => document.fonts.load('600 20px "JetBrains Mono"'))
    .then(() => run(stage, lenis));
else window.__open?.();
