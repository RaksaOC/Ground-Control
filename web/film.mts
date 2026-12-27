/* Records the film on the MacBook's screen: the app itself, on its made-up server, used by a drawn pointer.
     npm run build, serve ../site (the demo in it is what gets filmed), then:  node film.mts http://127.0.0.1:4180 [--try]
   Needs Chrome, ffmpeg and playwright-core (PLAYWRIGHT=its folder). Time in the page runs SLOW times slower, so every frame can be taken. */
import { createRequire } from 'node:module';
import type { Locator } from 'playwright-core';
import type { Film } from './src/models/demo.js';
import type { Story } from './film-story.mts';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core') as typeof import('playwright-core'),
  here = path.dirname(fileURLToPath(import.meta.url)),
  base = process.argv[2],
  dry = process.argv.includes('--try');
const FPS = 30,
  SLOW = dry ? 1 : 6,
  dir = path.join(os.tmpdir(), 'gc-film');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] }),
  p = await (await b.newContext({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 1.25, locale: 'en-GB' })).newPage(),
  errs: string[] = [];
p.setDefaultTimeout(dry ? 9000 : 45000);
p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(
  ({ S, day }) => {
    const real = performance.now.bind(performance),
      t0 = real(),
      D = Date,
      now = () => t0 + (real() - t0) / S,
      date = () => Math.round(day + (real() - t0) / S);
    performance.now = now;
    window.Date = class extends D {
      constructor(...a: []) {
        a.length ? super(...a) : super(date());
      }
      static now() {
        return date();
      }
    } as DateConstructor;
    const raf = requestAnimationFrame.bind(window),
      st = setTimeout.bind(window),
      si = setInterval.bind(window);
    window.requestAnimationFrame = (f: FrameRequestCallback) => raf(() => f(now()));
    window.setTimeout = ((f: TimerHandler, ms = 0, ...a: unknown[]) => st(f, ms * S, ...a)) as typeof setTimeout;
    window.setInterval = ((f: TimerHandler, ms = 0, ...a: unknown[]) => si(f, ms * S, ...a)) as typeof setInterval;
    addEventListener('DOMContentLoaded', () => {
      const c = document.createElement('div');
      c.id = 'ptr';
      c.popover = 'manual';
      const top = () => {
        c.togglePopover(false);
        c.togglePopover(true);
      };
      new MutationObserver(
        (l) =>
          l.some((m) =>
            m.type === 'attributes'
              ? (m.target as HTMLDialogElement).open
              : ([...m.addedNodes] as HTMLElement[]).some((n) => n.popover || n.matches?.('dialog')),
          ) && top(),
      ).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
      c.innerHTML =
        '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M5 2.500v17l4.300-4 2.700 6.300 3-1.300-2.700-6.100h6z" fill="#0b0c0d" stroke="#fff" stroke-width="1.500" stroke-linejoin="round"/></svg>';
      c.style.cssText =
        'position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;transform-origin:7px 4px;filter:drop-shadow(0 3px 5px #0008)';
      document.documentElement.append(c);
      top();
      let x = 0,
        y = 0,
        d = 1;
      const put = () => (c.style.transform = `translate(${x - 7}px,${y - 4}px) scale(${d})`);
      addEventListener(
        'pointermove',
        (e) => {
          x = e.clientX;
          y = e.clientY;
          put();
        },
        true,
      );
      addEventListener(
        'pointerdown',
        () => {
          d = 0.8;
          put();
        },
        true,
      );
      addEventListener(
        'pointerup',
        () => {
          d = 1;
          put();
        },
        true,
      );
    });
  },
  { S: SLOW, day: new Date('2026-12-27T10:42:00').getTime() },
);
const cdp = await p.context().newCDPSession(p);
await cdp.send('Animation.enable');
await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
await p.goto(base + '/demo/?os=mac&mode=dark');
await p.waitForSelector('#dock [data-app]');
let mx = 640,
  my = 420;
await p.mouse.move(mx, my);
await p.waitForTimeout(1600 * SLOW);

let n = 0,
  t0 = Date.now();
const at = () => +(n / FPS).toFixed(3),
  lines: Film['lines'] = [],
  keys: Film['keys'] = [],
  cues: Film['cues'] = [],
  say = (s: string) => lines.push([at(), s]),
  cue = (s: Film['cues'][number][1]) => cues.push([at(), s]);
const frame = async () => {
  const due = t0 + (n * 1000 * SLOW) / FPS,
    w = due - Date.now();
  if (w < -500) t0 -= w;
  if (w > 0) await new Promise((r) => setTimeout(r, w));
  if (!dry) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true });
    writeFileSync(path.join(dir, String(n).padStart(5, '0') + '.jpg'), Buffer.from(data, 'base64'));
  }
  n++;
};
const hold = async (s: number) => {
    for (let i = Math.round(s * FPS); i > 0; i--) await frame();
  },
  io = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const go = async (x: number, y: number, s = 0.6) => {
  const [ax, ay] = [mx, my],
    N = Math.round(s * FPS),
    bend = Math.min(40, Math.hypot(x - ax, y - ay) * 0.08);
  for (let i = 1; i <= N; i++) {
    const k = io(i / N);
    mx = ax + (x - ax) * k;
    my = ay + (y - ay) * k - Math.sin(k * Math.PI) * bend;
    await p.mouse.move(mx, my);
    await frame();
  }
};
const mid = async (sel: string | Locator): Promise<[number, number]> => {
  const l = typeof sel === 'string' ? p.locator(sel).first() : sel;
  await l.waitFor();
  const r = (await l.boundingBox())!;
  return [r.x + r.width / 2, r.y + r.height / 2];
};
const press = async (sel: string | Locator, s = 0.6) => {
    await go(...(await mid(sel)), s);
    await hold(0.1);
    await p.mouse.down();
    cue('press');
    await hold(0.1);
    await p.mouse.up();
    await frame();
  },
  type = async (s: string) => {
    for (const c of s) {
      await p.keyboard.type(c);
      keys.push([at(), c]);
      await hold(c === ' ' ? 0.1 : 0.066);
    }
  };
const pic = async (k: string) => dry && p.screenshot({ path: path.join(dir, k + '.png') }),
  dock = async (id: string, s: number) => {
    const [x, y] = await mid(`#dock [data-app="${id}"]`);
    await go(x, y + 4, s);
    await press(`#dock [data-app="${id}"]`, 0.12);
    cue('open');
  },
  W = (id: string) => `.win[data-app="${id}"]`;
try {
  const story = await import('./film-story.mts');
  await story.default({ p, say, cue, hold, go, press, type, pic, dock, W } satisfies Story);
} catch (e) {
  errs.push((e as Error).message.slice(0, 500));
  await p.screenshot({ path: path.join(dir, 'error.png') });
}
console.log('seconds', at(), 'lines', JSON.stringify(lines), 'errors', errs, dir);
if (!dry && !errs.length) {
  writeFileSync(path.join(here, 'src/content/film.json'), JSON.stringify({ len: at(), lines, keys, cues }) + '\n');
  const out = path.join(here, 'public/assets'),
    enc = (w: number, h: number, crf: number, f: string) =>
      execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-framerate',
        String(FPS),
        '-i',
        path.join(dir, '%05d.jpg'),
        '-loop',
        '1',
        '-framerate',
        String(FPS),
        '-t',
        '0.5',
        '-i',
        path.join(dir, '00000.jpg'),
        '-filter_complex',
        `[0]scale=${w}:${h}:flags=lanczos,setsar=1,format=yuv420p[a];[1]scale=${w}:${h}:flags=lanczos,setsar=1,format=yuv420p[b];[a][b]xfade=duration=0.45:offset=${(n / FPS - 0.46).toFixed(2)}`,
        '-c:v',
        'libx264',
        '-preset',
        'veryslow',
        '-crf',
        String(crf),
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-g',
        '60',
        '-movflags',
        '+faststart',
        '-an',
        path.join(out, f),
      ]);
  enc(1440, 936, 25, 'film.mp4');
  enc(880, 572, 27, 'film-s.mp4');
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    path.join(dir, '00000.jpg'),
    '-vf',
    'scale=1440:936',
    '-q:v',
    '4',
    path.join(out, 'film.jpg'),
  ]);
}
process.exit(errs.length ? 1 : 0);
