/* The sideways parts: scrolling down moves a row of steps, one at a time, along a cable. Each step plays when it arrives. */
import type Lenis from 'lenis';
import { play } from '../audio/sound.js';
import { $, $$ } from '../lib/dom.js';
import { clamp, inOut as ease } from '../lib/math.js';
import type { StepCue } from '../models/demo.js';

/** One sideways row: its steps, where it is on the page, and the cable that runs along it. */
interface Row {
  sec: HTMLElement;
  list: HTMLElement[];
  track: HTMLElement;
  pin: HTMLElement;
  /* the step that shows (-1: none), how far along we are, the sounds still to come, the cable's length, how many steps */
  cur: number;
  x: number;
  later: number[];
  len: number;
  n: number;
  top: number;
  h: number;
  w: number;
  stops: number[];
  f: number;
  mid: boolean;
  in: boolean;
  y(i: number): number;
  go(i: number): void;
  size(): void;
  set(y: number): void;
  enter(c: number): void;
}
const FP = 'SHA256:q7Vd3kLw0mXe9RtYb2HsUcA5nPfJ8gZiQ1oT6xKvEhM';
const NEED: Record<string, [what: string, command: string]> = {
  ssh: ['Files, terminal, processes', 'ssh you@203.0.113.10'],
  py: ['Live numbers and history', 'sudo apt install -y python3'],
  docker: ['Apps, containers, deploys, databases', 'curl -fsSL https://get.docker.com | sudo sh'],
  group: ['Docker without sudo', 'sudo usermod -aG docker $USER'],
  sysd: ['Services and the system log', 'systemctl --version'],
  traefik: ['Web addresses for new apps', 'docker ps --filter name=traefik'],
};
/* what each step sounds like: [seconds after it arrives, sound, value] */
const CUES: Record<string, StepCue[]> = {
  sign: [...Array(20)].map((_, i): StepCue => [0.35 + i * 0.055, 'key']).concat([[1.75, 'plug']]),
  key: [
    [0.5, 'tick'],
    [1.65, 'lock'],
    [1.95, 'fixed'],
  ],
  compare: [...Array(11)].map((_, i): StepCue => [0.5 + i * 0.12, 'tick']).concat([[1.95, 'fixed']]),
  check: [0, 1, 2, 3, 4, 5].map((i): StepCue => [0.35 + i * 0.13, i === 2 ? 'buzz' : 'pop', i * 2]),
  flow: [0, 1, 2, 3, 4].map((i): StepCue => [0.4 + i * 0.42, i === 4 ? 'thunk' : 'pop', 2 + i * 2]).concat([[2.6, 'fixed']]),
  zero: [
    [0.3, 'roll'],
    [0.55, 'roll'],
    [0.8, 'roll'],
    [1.5, 'slam'],
  ],
  no: [0, 1, 2, 3].map((i): StepCue => [0.5 + i * 0.38, 'stamp']),
  open: [[0.2, 'fixed']],
};

/** flat: every step under the last one, for calm motion and no 3D */
export function steps(lenis: Lenis | null, flat: boolean) {
  $$('.fp').forEach((e) => {
    e.innerHTML = [...FP].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('');
    e.setAttribute('aria-label', FP);
  });
  $$('.step h3').forEach((h) => {
    const t = h.textContent;
    h.setAttribute('aria-label', t);
    h.innerHTML = t
      .split(' ')
      .map(
        (w, k, all) =>
          `<span aria-hidden="true">${[...w].map((c, i) => `<i style="--i:${i + all.slice(0, k).join('').length}">${c}</i>`).join('')}</span>`,
      )
      .join(' ');
  });
  const need = $$('#needs button'),
    tell = (b: HTMLElement) => {
      need.forEach((x) => x.setAttribute('aria-pressed', x === b));
      const [what, cmd] = NEED[b.dataset.n!];
      $('#need-w').textContent = what;
      $('#need-c code').textContent = cmd;
    };
  need.forEach((b, i) =>
    b.addEventListener('click', () => {
      tell(b);
      play('pop', i * 2);
    }),
  );
  tell(need[2]);
  if (flat) {
    document.documentElement.classList.add('flat');
    $$('.step').forEach((s) => s.classList.add('on'));
    return;
  }

  const rows = $$('.side-w').map((sec) => {
    const list = $$('.step', sec),
      track = $('.track', sec),
      pin = $('.pin', sec),
      svg = $<SVGSVGElement>('.cable', sec),
      [back, front] = $$<SVGPathElement>('path', svg),
      dot = $<SVGCircleElement>('circle', svg),
      bar = document.createElement('div');
    bar.className = 'stepper';
    bar.innerHTML = `<button type="button" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>${list.map((s, i) => `<button type="button" class="dot" aria-label="${i + 1}: ${$('h3', s).getAttribute('aria-label')}"></button>`).join('')}<button type="button" aria-label="Next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
    pin.append(bar);
    const r = { sec, list, track, pin, cur: -1, x: 0, later: [] as number[], len: 1, n: list.length } as Row,
      b = $$<HTMLButtonElement>('button', bar),
      dots = b.slice(1, -1);
    r.y = (i) => r.top + (i / (r.n - 1)) * (r.h - innerHeight);
    r.go = (i) => {
      i = clamp(i, 0, r.n - 1);
      lenis ? lenis.scrollTo(r.y(i), { duration: 0.95 }) : scrollTo({ top: r.y(i), behavior: 'smooth' });
    };
    b[0].onclick = () => r.go(r.cur - 1);
    b.at(-1)!.onclick = () => r.go(r.cur + 1);
    dots.forEach((d, i) => (d.onclick = () => r.go(i)));
    r.size = () => {
      r.top = sec.offsetTop;
      r.h = sec.offsetHeight;
      const w = pin.clientWidth,
        h = pin.clientHeight,
        W = w * r.n,
        low = innerWidth / innerHeight < 0.8 || sec.id === 'inside',
        at = (i: number) => (low || !i ? 0.5 : 0.72);
      r.w = w;
      svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
      svg.style.width = W + 'px';
      let d = `M${-w * 0.1} ${h * 0.86}`,
        px = -w * 0.1,
        py = h * 0.86;
      for (let i = 0; i < r.n; i++) {
        const x = w * (i + at(i)),
          y = h * (low ? 0.855 : i ? 0.5 : 0.8);
        d += ` C${px + (x - px) * 0.55} ${py} ${x - (x - px) * 0.55} ${y} ${x} ${y}`;
        px = x;
        py = y;
        if (i < r.n - 1) {
          const x2 = w * (i + 1.04),
            y2 = h * (low ? (i % 2 ? 0.9 : 0.815) : i % 2 ? 0.16 : 0.88);
          d += ` C${px + (x2 - px) * 0.6} ${py} ${x2 - (x2 - px) * 0.5} ${y2} ${x2} ${y2}`;
          px = x2;
          py = y2;
        }
      }
      back.setAttribute('d', d);
      front.setAttribute('d', d);
      r.len = front.getTotalLength();
      front.style.strokeDasharray = r.len + ' ' + r.len;
      r.stops = list.map((_, i) => {
        const want = w * (i + at(i));
        let a = 0,
          z = r.len;
        for (let k = 0; k < 22; k++) {
          const m = (a + z) / 2;
          front.getPointAtLength(m).x < want ? (a = m) : (z = m);
        }
        return a;
      });
      r.x = -1;
    };
    r.set = (y) => {
      const near = y > r.top - innerHeight && y < r.top + r.h;
      if (!near) {
        if (r.cur >= 0) r.enter(-1);
        return;
      }
      const f = clamp((y - r.top) / (r.h - innerHeight), 0, 1) * (r.n - 1),
        i = Math.min(r.n - 2, Math.floor(f)),
        k = clamp((f - i - 0.3) / 0.4, 0, 1),
        x = i + ease(k);
      r.f = f;
      r.mid = k > 0 && k < 1;
      r.in = y >= r.top - 4 && y <= r.top + r.h - innerHeight + 4;
      if (Math.abs(x - r.x) > 0.0004) {
        r.x = x;
        track.style.transform = `translate3d(${-x * r.w}px,0,0)`;
        const l = r.stops[i] + (r.stops[i + 1] - r.stops[i]) * ease(k);
        front.style.strokeDashoffset = String(r.len - l);
        const pt = front.getPointAtLength(l);
        dot.setAttribute('cx', pt.x);
        dot.setAttribute('cy', pt.y);
      }
      const c = y > r.top - innerHeight * 0.45 ? Math.round(x) : -1;
      if (c !== r.cur) r.enter(c);
    };
    r.enter = (c) => {
      const was = r.cur;
      r.cur = c;
      r.later.forEach(clearTimeout);
      r.later = [];
      list.forEach((s, i) => {
        s.classList.toggle('on', i === c);
        s.inert = i !== c;
      });
      dots.forEach((d, i) => d.setAttribute('aria-current', i === c));
      b[0].disabled = c <= 0;
      b.at(-1)!.disabled = c === r.n - 1;
      if (c < 0) return;
      if (was >= 0) play('slide', Math.sign(c - was));
      (CUES[list[c].dataset.k!] || []).forEach(([s, n, v]) => r.later.push(setTimeout(() => play(n, v), s * 1000)));
    };
    list.forEach((s) => (s.inert = true));
    return r;
  });
  const size = () => rows.forEach((r) => r.size());
  size();
  addEventListener('resize', size);
  new ResizeObserver(size).observe(document.body);
  /* let go halfway between two steps and it finishes the move */
  let oy = -1,
    still = 0,
    touch = false;
  addEventListener('touchstart', () => (touch = true), { passive: true });
  for (const e of ['touchend', 'touchcancel'])
    addEventListener(
      e,
      () => {
        touch = false;
        still = performance.now();
      },
      { passive: true },
    );
  const tick = (ms: number) => {
    requestAnimationFrame(tick);
    const y = scrollY;
    if (Math.abs(y - oy) > 0.5) {
      oy = y;
      still = ms;
    }
    rows.forEach((r) => {
      r.set(y);
      if (r.in && r.mid && !touch && ms - still > 130) {
        still = ms + 900;
        r.go(Math.round(r.f));
      }
    });
  };
  requestAnimationFrame(tick);
  addEventListener('keydown', (e) => {
    const s = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key],
      r = rows.find((x) => x.in);
    if (!s || !r || $('dialog[open]') || (e.target as Element).closest?.('[role=tablist]')) return;
    e.preventDefault();
    r.go(r.cur + s);
  });
}
