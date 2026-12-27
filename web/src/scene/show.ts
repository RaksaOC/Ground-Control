/* The show: everything on the stage, moved by how far the page is scrolled. */
import type Lenis from 'lenis';
import * as THREE from 'three';
import { play, scene } from '../audio/sound.js';
import { APPS, BOXES, LINKS } from '../content/demo.js';
import film from '../content/film.json';
import { appAt, CMD, WORD } from '../content/script.js';
import { $, $$, calm, fine } from '../lib/dom.js';
import { clamp, ease, inOut, kf, mix, out, span } from '../lib/math.js';
import type { DemoBox, Film } from '../models/demo.js';
import type { CargoParts, MapParts, Model, Picture, ScreenUniforms } from '../models/scene.js';
import type { Mood, SoundName } from '../models/sound.js';
import { CODES, MAC, macbook, materials } from './macbook.js';
import { BOX, container, cradle, HILL, hills, server, SRV } from './things.js';
import { rgb, SKY, Stage, Wire, Word } from './world.js';

const FILM = film as Film;

export function run(stage: Stage, lenis: Lenis | null) {
  const secs = $$('main>section'),
    cmd = $('#cmd'),
    nav = $$('#nav a'),
    tall = () => stage.asp < 0.8,
    v = new THREE.Vector3(),
    v2 = new THREE.Vector3(),
    tint = new THREE.Color();
  /* ---------- the MacBook, with two pictures it can fade between ---------- */
  const m = materials(),
    blank = new THREE.DataTexture(new Uint8Array([11, 12, 13, 255]), 1, 1);
  blank.needsUpdate = true;
  const smat = new THREE.ShaderMaterial({
    uniforms: { a: { value: blank }, b: { value: blank }, k: { value: 0 }, lum: { value: 1 }, dir: { value: 1 } } satisfies ScreenUniforms,
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 v;uniform sampler2D a,b;uniform float k,lum,dir;void main(){float e=smoothstep(0.,1.,k)*1.3-.15;float w=smoothstep(e-.15,e+.15,dir>0.?v.x:1.-v.x);vec3 c=mix(texture2D(b,v).rgb,texture2D(a,v).rgb,w);gl_FragColor=vec4(c*lum,1.);}',
  });
  const mac = macbook(m, smat),
    U = mac.userData,
    rig = new THREE.Group(),
    turn = new THREE.Group();
  turn.add(mac);
  rig.add(turn);
  stage.scene.add(rig);
  mac.position.set(0, -8, 2);
  m.mirror.envMap = stage.scene.environment;
  const black = new THREE.Color('#0a0a0c'),
    hot = new THREE.Color('#ff9a52');
  U.caps.forEach((_, i) => U.keys.setColorAt(i, black));
  const heat = new Float32Array(U.caps.length);
  const tex: Record<string, Picture> = {},
    load = (n: string) =>
      (tex[n] ??= (() => {
        const t: Picture = new THREE.TextureLoader().load(`/assets/shots/${n}.webp`, () => (t.ready = true));
        t.anisotropy = 8;
        return t;
      })());
  /* the film: the app in use, on this screen at the start and again at the end */
  const reel = calm
      ? null
      : Object.assign(document.createElement('video'), {
          src: innerWidth < 700 ? '/assets/film-s.mp4' : '/assets/film.mp4',
          muted: true,
          loop: true,
          playsInline: true,
          preload: 'auto',
        }),
    reelT: Picture | null = reel && new THREE.VideoTexture(reel);
  if (reel) {
    reel.setAttribute('muted', '');
    reel.setAttribute('playsinline', '');
    reel.addEventListener('playing', () => (reelT!.ready = true), { once: true });
    reel.play().catch(() => {});
    addEventListener('pointerdown', () => reel.paused && watching && reel.play().catch(() => {}), { passive: true });
  }
  let watching = true,
    reelAt = 0;
  const watch = (now: boolean, loud: boolean) => {
    if (!reel) return;
    if (now !== watching) {
      watching = now;
      now ? reel.play().catch(() => {}) : reel.pause();
      if (now && loud) reel.currentTime = 0;
    }
    if (!now) return;
    const a = reelAt,
      b = (reelAt = reel.currentTime);
    if (b < a || b - a > 0.5) return;
    for (const [k, c] of FILM.keys)
      if (k > a && k <= b) {
        const i = keyOf(c);
        if (i >= 0) heat[i] = 1;
        if (loud) play('key', c);
      }
    if (loud)
      for (const [k, c] of FILM.cues)
        if (k > a && k <= b) play(({ press: 'press', open: 'pop', fixed: 'fixed', back: 'roll' } as const)[c]);
  };
  const show = (t: THREE.Texture) => {
    if (smat.uniforms.b.value === t) return;
    smat.uniforms.a.value = smat.uniforms.b.value;
    smat.uniforms.b.value = t;
    smat.uniforms.k.value = 0;
  };
  // a terminal, typed on the Mac's own keys
  const tc = document.createElement('canvas');
  tc.width = 1512;
  tc.height = 982;
  const tx = tc.getContext('2d')!,
    tt = new THREE.CanvasTexture(tc);
  tt.anisotropy = 8;
  let typed = '',
    said: string | null = null;
  const LINE = 'ssh deploy@203.0.113.10',
    CODE: Record<string, string> = { ' ': 'Space', '@': 'Digit2', '.': 'Period' },
    keyOf = (c: string) => CODES.indexOf(CODE[c] || (/\d/.test(c) ? 'Digit' + c : 'Key' + c.toUpperCase()));
  const term = (n: number, step: number) => {
    const k = n + '|' + step;
    if (k === said) return;
    said = k;
    tx.fillStyle = '#0b0c0d';
    tx.fillRect(0, 0, 1512, 982);
    const g = tx.createRadialGradient(756, 1250, 100, 756, 1250, 900);
    g.addColorStop(0, '#5a1c06');
    g.addColorStop(1, '#0b0c0d00');
    tx.fillStyle = g;
    tx.fillRect(0, 0, 1512, 982);
    tx.font = '600 58px "JetBrains Mono"';
    tx.textBaseline = 'top';
    const row = (y: number, l: [text: string, color: string][]) => {
      let x = 90;
      for (const [s, c] of l) {
        tx.fillStyle = c;
        tx.fillText(s, x, y);
        x += tx.measureText(s).width;
      }
    };
    row(150, [
      ['~ ', '#6cc4ff'],
      ['$ ', '#ffb020'],
      [LINE.slice(0, n), '#ffe7c4'],
      [step ? '' : '▍', '#ff5a1f'],
    ]);
    if (step > 0)
      row(262, [
        ['host key  ', '#8d877f'],
        ['known', '#36d67c'],
      ]);
    if (step > 1)
      row(352, [
        ['your key  ', '#8d877f'],
        ['accepted', '#36d67c'],
      ]);
    if (step > 2)
      row(494, [
        ['deploy@server ', '#36d67c'],
        ['$ ', '#ffb020'],
        ['▍', '#ff5a1f'],
      ]);
    tt.needsUpdate = true;
  };

  /* ---------- the server, the cable, the containers, the links, the hills, the dock ---------- */
  const srv = server(),
    SU = srv.userData,
    srvG = new THREE.Group();
  srvG.add(srv);
  stage.scene.add(srvG);
  const cable = new Wire({ rad: 0.34, col: '#34373c', hot: '#ff8a3a', many: 5, run: 0.9 });
  stage.scene.add(cable);
  const map = new THREE.Group();
  stage.scene.add(map);
  const cs = BOXES.map((b: DemoBox, i) => {
      const g = container(b) as Model<MapParts>;
      Object.assign(g.userData, {
        i,
        b,
        home: new THREE.Vector3(b.x * 12.6, b.y * 4.9, b.x * b.x * -1.2 + (i % 3) * 0.7),
        seed: (i * 0.618) % 1,
      } satisfies Omit<MapParts, keyof CargoParts>);
      map.add(g);
      return g;
    }),
    by = Object.fromEntries(cs.map((c) => [c.userData.name, c]));
  const links = LINKS.map(([a, b]) => {
    const w = new Wire({ rad: 0.085, col: '#c9b79c', hot: '#ffffff', many: 1.5, run: 0.5 });
    w.renderOrder = -2;
    w.userData = { a, b };
    map.add(w);
    return w;
  });
  const hill = hills(),
    hillG = new THREE.Group();
  hillG.add(hill);
  stage.scene.add(hillG);
  const dock = new THREE.Group(),
    cr = cradle(),
    old = container({ name: 'shop', sub: '0740d68', col: '#ffe7c4' }),
    neu = container({ name: 'shop', sub: 'a91c2ef', col: '#ffb020' });
  dock.add(cr, old, neu);
  stage.scene.add(dock);
  const words = [0, 1, 2].map(() => new Word(stage));
  let word: Word | null = null,
    wkey = '',
    wi = 0;

  /* ---------- pointer, sizes ---------- */
  const ptr = { x: 0.5, y: 0.5, sx: 0, sy: 0, on: false };
  addEventListener(
    'pointermove',
    (e) => {
      ptr.x = e.clientX / stage.w;
      ptr.y = e.clientY / stage.h;
      ptr.on = e.pointerType === 'mouse';
    },
    { passive: true },
  );
  let tops: [top: number, height: number][] = [],
    H = innerHeight;
  const measure = () => {
    stage.resize();
    H = innerHeight;
    tops = secs.map((s) => [s.offsetTop, s.offsetHeight]);
  };
  measure();
  addEventListener('resize', measure);
  new ResizeObserver(() => {
    tops = secs.map((s) => [s.offsetTop, s.offsetHeight]);
  }).observe(document.body);
  const timeOf = (y: number) => {
    let i = 0;
    while (i < tops.length - 1 && y >= tops[i + 1][0]) i++;
    return i + clamp((y - tops[i][0]) / tops[i][1], 0, 0.99999);
  };
  let flash = -1;
  const boom = (x: number, y: number, f = 1) => {
    flash = 0;
    stage.u.ring.value.set((x - 0.5) * stage.asp, 0.5 - y);
    word?.kick(x - 0.5, (0.5 - y) / stage.asp, f);
  };
  addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('a,button,dialog,input,.sheet,pre')) return;
    if (e.clientY / H > 0.12) boom(e.clientX / stage.w, e.clientY / H, 0.8);
  });
  const el = {
      typed: $('#wire-l'),
      open: $('#open-l'),
      fail: $('#fail-card'),
      btn: $('#fail-go'),
      fl: $('#fail-l'),
      clock: $('#clock'),
      ev: $('#clock-e'),
      rl: $('#rew-l'),
      steps: $$('#steps li'),
      dl: $('#dep-l'),
      app: $('#app-l'),
      endL: $('#end-l'),
      end: $('#end-c'),
      dockB: $$('#dock button'),
    },
    text = (n: HTMLElement, s: string) => {
      if (n.textContent !== s) {
        n.textContent = s;
        n.style.animation = 'none';
        void n.offsetWidth;
        n.style.animation = '';
      }
    },
    vis = (n: Element, on: boolean) => n.classList.toggle('on', !!on);
  el.btn.addEventListener('click', () => {
    const [a, h] = tops[3];
    lenis ? lenis.scrollTo(a + h * 0.66, { duration: 1.1 }) : scrollTo(0, a + h * 0.66);
  });
  el.dockB.forEach((b, i) =>
    b.addEventListener('click', () => {
      const [a, h] = tops[6],
        y = a + h * (0.06 + ((i + 0.5) / APPS.length) * 0.79);
      lenis ? lenis.scrollTo(y, { duration: 0.9 }) : scrollTo(0, y);
    }),
  );

  const S = (s: number) => (s * Math.min(stage.vw, stage.vh * 1.62)) / MAC.W;
  let last = performance.now(),
    ot = scrollY,
    st: number | null = null,
    secNow = -1,
    fixed: boolean | null = null,
    opened = 0,
    lidA = 1.57,
    slow = 0,
    frames = 0,
    lastApp = -1,
    failed: boolean | null = null;
  /* what the page around the canvas shows right now: the clock, the deploy, the app, how much of the command is typed */
  const shown: { min?: number; st5?: boolean; okd?: boolean; app?: number; ci: number } = { ci: 0 };
  const cols = SKY.dawn.map(rgb);
  const mood: Record<Mood, THREE.Vector3[]> = {
    dawn: SKY.dawn.map(rgb),
    alarm: SKY.alarm.map(rgb),
    night: SKY.night.map(rgb),
    amber: SKY.amber.map(rgb),
  };

  /* Before the page opens, every scene is drawn once behind the loading screen (#boot), so nothing has to be built while scrolling */
  const WARM = [
    0.05, 0.4, 0.75, 1.1, 1.4, 1.7, 1.95, 2.1, 2.3, 2.6, 2.9, 3.1, 3.3, 3.5, 3.65, 3.9, 4.1, 4.4, 4.7, 4.95, 5.1, 5.3, 5.5, 5.62, 5.8, 6,
    6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.95, 7.2, 7.6, 8, 8.6, 8.9, 9.2, 9.35, 9.5, 9.7,
  ];
  let warm = document.documentElement.classList.contains('boot') ? 0 : -1,
    warmAt = 0,
    lit = 0;
  if (warm === 0) lenis?.stop();
  const wt = () => {
    // the place on the page to draw while warming, or null
    if (warm < 0) return null;
    const n = warm++,
      k = n >> 1;
    if (!n) warmAt = performance.now(); // two frames each: the words are laid out in one and seen in the next
    if (k < WARM.length && performance.now() - warmAt < 5000) {
      opened = 1;
      $('#boot')?.style.setProperty('--p', (0.2 + (0.8 * k) / WARM.length).toFixed(2));
      return WARM[k];
    }
    warm = -1;
    opened = 0;
    lit = 1;
    st = null;
    ot = scrollY;
    frames = 0;
    slow = 0;
    flash = -1;
    stage.u.flash.value = 0;
    lastApp = -1;
    for (const w of words) {
      w.leave(1);
      for (let i = 0; i < 40; i++) w.step(0.05, null);
    }
    word = null;
    wkey = '';
    for (const c in was) delete was[c];
    reel && (reel.currentTime = 0);
    window.__open?.();
    lenis?.start();
    return null;
  };
  function frame(ms: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ms - last) / 1000),
      now = ms / 1000;
    last = ms;
    if (document.hidden) return;
    if (++frames > 40 && frames < 400) {
      slow += dt > 0.026 ? 1 : -0.4;
      if (slow > 26 && stage.q > 0.6) {
        stage.q -= 0.2;
        slow = 0;
        stage.resize();
      }
      slow = Math.max(0, slow);
    }
    const w0 = wt(),
      y = scrollY,
      tq = w0 ?? timeOf(y);
    st = w0 != null || st == null || Math.abs(tq - st) > 1.2 ? tq : st + (tq - st) * Math.min(1, dt * 14);
    const t = st,
      sec = clamp(Math.floor(timeOf(y + H * 0.5)), 0, secs.length - 1),
      p = (i: number) => clamp(t - i, 0, 1);
    const speed = Math.abs(y - ot) / Math.max(dt, 0.001) / H;
    ot = y;
    stage.u.warp.value += (Math.min(1, speed * 0.16) - stage.u.warp.value) * Math.min(1, dt * 6);
    ptr.sx += ((fine && ptr.on ? ptr.x - 0.5 : 0) - ptr.sx) * Math.min(1, dt * 5);
    ptr.sy += ((fine && ptr.on ? ptr.y - 0.5 : 0) - ptr.sy) * Math.min(1, dt * 5);
    const lx = ptr.sx,
      ly = ptr.sy,
      sm = tall();
    stage.u.ptr.value.set(0.5 + lx, 0.5 - ly);

    /* the sky */
    const hy = kf(t, [
        [0, 0.2],
        [0.7, 0.05],
        [1.2, -0.04],
        [2, -0.1],
        [2.6, -0.32],
        [3.05, -0.14],
        [3.55, -0.12],
        [3.75, -0.02],
        [4.1, -0.18],
        [5, -0.08],
        [6, 0.02],
        [6.9, 0.02],
        [7.05, -0.2],
        [8.7, -0.2],
        [9.34, -0.12],
        [9.55, 0.2],
      ]),
      pw = kf(t, [
        [0, 1],
        [0.8, 0.75],
        [1.5, 0.6],
        [2.4, 0.5],
        [3.05, 0.9],
        [4.1, 0.55],
        [5, 0.8],
        [6, 1],
        [6.9, 0.9],
        [7.1, 0.55],
        [8.7, 0.55],
        [9.04, 0.75],
        [9.34, 0.75],
        [9.55, 1.05],
      ]);
    stage.u.t.value = now;
    stage.u.hy.value = hy + (1 - Math.max(lit, out(opened))) * -0.5;
    stage.u.power.value = pw * Math.max(lit, out(opened));
    stage.u.blue.value = kf(t, [
      [0, 1],
      [2, 1],
      [3, 0.3],
      [4, 1.4],
      [5, 0.9],
      [7, 0.8],
      [9, 0.9],
    ]);
    const tone: Mood =
      t < 3.05
        ? 'dawn'
        : t < 3.58
          ? 'alarm'
          : t < 4.02
            ? 'dawn'
            : t < 4.95
              ? 'night'
              : t < 5.02
                ? 'dawn'
                : t > 5.5 && t < 5.66
                  ? 'alarm'
                  : t < 5.9
                    ? 'amber'
                    : 'dawn';
    cols.forEach((c, i) => {
      c.lerp(mood[tone][i], Math.min(1, dt * 5));
      stage.u.c.value[i].copy(c);
    });
    stage.rim.color.setRGB(cols[2].x, cols[2].y, cols[2].z);
    if (flash >= 0) {
      flash += dt * 1.1;
      stage.u.flash.value = flash;
      if (flash >= 1) {
        flash = -1;
        stage.u.flash.value = 0;
      }
    }

    /* the words */
    const w = WORD(t),
      key = w ? w[0] : '';
    if (key !== wkey && opened > 0.1) {
      wkey = key;
      word?.leave(1);
      word = null;
      if (w) {
        word = words[wi++ % 3]
          .set(w[0], sm ? { ...w[1], h: Math.min(0.5, w[1].h!), w: 0.9, ...(t > 5 && t < 5.9 ? { y: 0.3 } : {}) } : w[1])
          .color(w[2]);
        word.enter(w[3]);
        if (w[3] === 'slam') play('slam');
      }
    }
    const wp = fine && ptr.on ? { x: ptr.x - 0.5, y: (0.5 - ptr.y) / stage.asp } : null;
    for (const x of words) x.step(dt, wp);
    if (word) word.shift = t < 0.62 ? t * 0.16 : 0;

    /* the Mac */
    opened = Math.min(1, opened + dt / 1.5);
    const on = t < 2.35 || (t > 5.86 && t < 7.4) || t > 8.76;
    rig.visible = on;
    if (on) {
      const a = sm
        ? kf(t, [
            [0, [0, -0.16, 0.98, 0.17, 0]],
            [0.5, [0, -0.1, 0.95, 0.22, -0.1]],
            [1.12, [-0.06, 0.2, 0.62, 0.34, 0.5]],
            [1.86, [-0.06, 0.2, 0.62, 0.34, 0.5]],
            [2.3, [-1.3, 0.4, 0.55, 0.3, 0.9]],
            [5.86, [0, -1.2, 0.9, 0.5, 0]],
            [6.06, [0, 0.0, 0.94, 0.12, 0]],
            [6.87, [0, 0.0, 0.94, 0.12, 0]],
            [7.0, [0, 1.3, 0.8, 0.2, 0]],
            [7.5, [0, 1.3, 0.8, 0.2, 0]],
            [8.78, [0, -1.2, 0.9, 0.5, 0]],
            [9.04, [0, 0.02, 0.98, 0.14, 0]],
            [9.34, [0, 0.02, 0.98, 0.1, 0]],
            [9.5, [0, 0.06, 0.74, 0.16, 0]],
          ])
        : kf(t, [
            [0, [0, -0.13, 0.5, 0.12, 0]],
            [0.5, [0, -0.1, 0.56, 0.18, -0.12]],
            [1.12, [-0.27, 0.02, 0.32, 0.24, 0.42]],
            [1.8, [-0.27, 0.02, 0.32, 0.24, 0.42]],
            [2.2, [-0.95, 0.12, 0.34, 0.3, 0.9]],
            [5.86, [0, -1.15, 0.6, 0.5, 0]],
            [6.06, [0, -0.045, 0.62, 0.1, 0]],
            [6.87, [0, -0.045, 0.62, 0.1, 0]],
            [7.0, [0, 1.25, 0.6, 0.2, 0]],
            [7.5, [0, 1.25, 0.6, 0.2, 0]],
            [8.78, [0, -1.2, 0.66, 0.5, 0]],
            [9.04, [0, 0.0, 0.68, 0.12, 0]],
            [9.34, [0, 0.0, 0.68, 0.08, 0]],
            [9.5, [0, -0.015, 0.355, 0.16, 0]],
          ]);
      const big = out(opened);
      rig.position.set(a[0] * stage.vw, a[1] * stage.vh - (1 - big) * stage.vh * 0.5 + Math.sin(now * 0.9) * 0.18, 0);
      rig.scale.setScalar(S(a[2]));
      rig.rotation.x = a[3] + ly * 0.12;
      turn.rotation.y = a[4] + lx * 0.28 + Math.sin(now * 0.4) * 0.015;
      const la = mix(1.565, -0.2, inOut(span(opened, 0.25, 1)));
      lidA = la;
      U.lid.rotation.x = la;
      smat.uniforms.lum.value = span(opened, 0.55, 0.9);
    }
    /* what its screen shows */
    const pw1 = p(1);
    watch(t < 0.85 || t > 8.75, t > 8.75);
    if (t < 0.8 || t > 8.5) {
      const d = reelT?.ready ? reelT : load('desk');
      if (d.ready) show(d);
    } else if (t < 2.4) {
      const n = Math.round(span(pw1, 0.04, 0.26) * LINE.length),
        step = pw1 > 0.5 ? 3 : pw1 > 0.44 ? 2 : pw1 > 0.38 ? 1 : 0;
      term(n, step);
      if (typed !== '' && n > typed.length) {
        const i = keyOf(LINE[n - 1]);
        if (i >= 0) heat[i] = 1;
        play('key', LINE[n - 1]);
      }
      typed = LINE.slice(0, n) || ' ';
      const d = load('monitor');
      show(pw1 > 0.64 && d.ready ? d : tt);
    } else if (t > 5.8 && t < 7.4) {
      const i = appAt(t);
      [i, i + 1, i - 1].forEach((k) => APPS[k] && load(APPS[k][0]));
      const d = tex[APPS[i][0]];
      if (i !== lastApp) smat.uniforms.dir.value = i > lastApp ? 1 : -1;
      if (d.ready) {
        show(d);
        lastApp = i;
      }
    }
    smat.uniforms.k.value = Math.min(1, smat.uniforms.k.value + dt * 2.4);
    if (t < 2.4 || t > 8.5) {
      let ch = false;
      heat.forEach((h, i) => {
        if (h > 0) {
          heat[i] = Math.max(0, h - dt * 4);
          U.setKey(i, Math.min(1, heat[i] * 1.6));
          tint.copy(black).lerp(hot, heat[i]);
          U.keys.setColorAt(i, tint);
          ch = true;
        }
      });
      if (ch) U.keys.instanceColor!.needsUpdate = true;
    }

    /* the server and its cable */
    srvG.visible = t > 0.85 && t < 2.8;
    if (srvG.visible) {
      const s = sm
        ? kf(t, [
            [0.9, [1.2, -0.25, 0.62, 0.35, -0.6]],
            [1.2, [0.04, -0.17, 0.62, 0.42, -0.42]],
            [1.86, [0.04, -0.17, 0.62, 0.42, -0.42]],
            [2.12, [0, -0.04, 0.8, 0.72, -0.3]],
            [2.4, [0, -0.1, 0.8, 0.8, -0.2]],
            [2.72, [0, -1.2, 0.8, 0.9, 0]],
          ])
        : kf(t, [
            [0.9, [1.1, -0.1, 0.36, 0.3, -0.7]],
            [1.2, [0.27, -0.05, 0.25, 0.36, -0.42]],
            [1.8, [0.27, -0.05, 0.25, 0.36, -0.42]],
            [2.1, [0, -0.06, 0.4, 0.66, -0.34]],
            [2.36, [0, -0.14, 0.4, 0.78, -0.2]],
            [2.62, [0, -1.25, 0.4, 0.9, 0]],
          ]);
      srvG.position.set(s[0] * stage.vw, s[1] * stage.vh, 0);
      srvG.scale.setScalar((s[2] * Math.min(stage.vw, stage.vh * 1.62)) / SRV.W);
      srvG.rotation.set(s[3] + ly * 0.1, s[4] + lx * 0.3, 0);
      const lift = inOut(span(t, 2.12, 2.34));
      SU.lid.position.y = SRV.H / 2 + lift * 58;
      SU.lid.rotation.z = lift * 0.5;
      SU.lid.rotation.x = -lift * 0.4;
      SU.lid.visible = lift < 1;
      SU.step(now, pw1 > 0.42 || t > 2 ? 1 : 0.15);
    }
    cable.visible = t > 1.2 && t < 2.2;
    if (cable.visible) {
      rig.updateMatrixWorld(true);
      srvG.updateMatrixWorld(true);
      mac.localToWorld(v.set(MAC.W / 2, 0.5, -6.4));
      srv.localToWorld(v2.set(-SRV.W / 2 - 0.1, -0.4, SRV.D / 2 - 5));
      const u = cable.u,
        g = sm ? 7 : 11;
      u.a.value.copy(v);
      u.d.value.copy(v2);
      if (sm) {
        u.b.value.set(v.x + 9, v.y - 1, v.z);
        u.c.value.set(v2.x - 9, v2.y + 3, v2.z);
      } else {
        u.b.value.set(v.x + g, v.y - 5, v.z + 4);
        u.c.value.set(v2.x - g, v2.y - 5, v2.z + 4);
      }
      u.t.value = now;
      u.prog.value = out(span(pw1, 0.24, 0.4));
      u.many.value = pw1 > 0.42 ? 5 : 0.001;
      u.rad.value = sm ? 0.22 : 0.3;
      u.fade.value = 1 - span(t, 1.94, 2.12);
    }

    /* the containers and what hangs on what */
    map.visible = (t > 2.2 && t < 4.12) || t > 9.36;
    if (map.visible) {
      const fail = t > 3.02,
        p3 = p(3),
        fz = ease(span(t, 3.0, 3.16)) * (1 - ease(span(t, 3.7, 3.86))),
        fit = sm ? stage.vw / 49 : Math.min(stage.vw / 57, stage.vh / 33),
        end = t > 9.3,
        red = by.redis.userData.home,
        zoom = sm ? 1.5 : 1.75;
      map.scale.setScalar(fit * mix(1, zoom, fz));
      map.rotation.set(0.16 + ly * 0.14, -0.2 + lx * 0.35 + fz * 0.12, 0);
      map.position.set(
        (sm ? -0.02 : -0.02) * stage.vw * (1 - fz) - red.x * fit * zoom * (sm ? 0.62 : 0.92) * fz,
        (sm ? 0.05 : 0.035) * stage.vh * (1 - fz) - (red.y * fit * zoom - stage.vh * (sm ? 0.12 : 0.02)) * fz,
        0,
      );
      const bad = span(p3, 0.14, 0.2) * (1 - span(p3, 0.575, 0.62)),
        chain = [span(p3, 0.24, 0.29) * (1 - span(p3, 0.6, 0.66)), span(p3, 0.28, 0.33) * (1 - span(p3, 0.63, 0.69))],
        beat = 0.6 + 0.4 * Math.sin(now * 7);
      cs.forEach((c, i) => {
        const d = c.userData,
          h = d.home;
        if (!end && !fail && c.visible && !d.was) play('thunk', i);
        d.was = c.visible;
        if (end) {
          const k = (d.seed + now * 0.012) % 1,
            a = (k - 0.5) * 2.5,
            r = 40 + (i % 4) * 5;
          c.visible = i % 2 === 0;
          c.position.set(Math.sin(a) * r * 1.05, Math.cos(a) * r * 0.5 - 27 + Math.sin(now * 0.5 + i) * 0.6, -16 - (i % 3) * 8);
          c.rotation.set(now * 0.1 + i, now * 0.13 + i * 2, 0);
          c.scale.setScalar(0.62 * span(t, 9.38, 9.52));
          d.mood(0, 0);
          return;
        }
        const e = out(span(t, 2.26 + d.seed * 0.18, 2.52 + d.seed * 0.18)),
          leave = inOut(span(t, 3.86 + d.seed * 0.08, 4.0 + d.seed * 0.08)),
          sick = c === by.redis ? bad : c === by.mailer ? chain[0] : c === by['shop-worker'] ? chain[1] : 0,
          dim = fail ? fz * (['redis', 'mailer', 'shop-worker'].includes(d.name) ? 0 : 1) : 0;
        c.visible = e > 0;
        c.position.set(
          h.x * e,
          mix(-9, h.y, e) + Math.sin(e * Math.PI) * 9 + Math.sin(now * 0.8 + i) * 0.12 - leave * 60 - (c === by.redis ? bad * 1.1 : 0),
          h.z + Math.sin(e * Math.PI) * 14,
        );
        c.rotation.set(
          (1 - e) * 2.2 + leave * 1.4,
          (1 - e) * 1.6 * (i % 2 ? 1 : -1),
          c === by.redis ? -0.16 * bad + Math.sin(now * 38) * 0.02 * bad * (p3 < 0.26 ? 1 : 0) : 0,
        );
        c.scale.setScalar(0.35 + 0.65 * e);
        d.mood(sick, dim, beat);
        if (c === by.redis) d.say('redis', bad > 0.5 ? 'exited (137)' : d.b.sub);
        else if (c === by.mailer || c === by['shop-worker']) d.say(d.name, sick > 0.5 ? 'unhealthy' : d.b.sub);
      });
      links.forEach((l, i) => {
        const { a, b } = l.userData,
          A = by[a],
          B = by[b],
          u = l.u;
        l.visible = !end && t > 2.5 && t < 3.9;
        if (!l.visible) return;
        const flip = A.position.x > B.position.x ? -1 : 1;
        v.copy(A.position);
        v.x += flip * BOX.L * 0.5;
        v2.copy(B.position);
        v2.x -= flip * BOX.L * 0.5;
        l.between(v, v2, 0.45);
        const sick = b === 'redis' ? bad : b === 'mailer' ? chain[0] : 0,
          mine = b === 'redis' && a !== 'shop' && a !== 'studio';
        u.t.value = now;
        u.prog.value = out(span(t, 2.53 + (i / links.length) * 0.1, 2.64 + (i / links.length) * 0.1));
        u.col.value.set(mix(0.79, 1, sick), mix(0.72, 0.23, sick), mix(0.61, 0.12, sick));
        u.dash.value = sick > 0.5 ? 9 : 0;
        u.fade.value = (1 - span(t, 3.84, 3.9)) * (1 - (mine ? 0 : fz * 0.9));
        u.many.value = sick > 0.5 ? 0.001 : 1.5;
        u.rad.value = 0.085 + sick * 0.05;
      });
      if (fail && t < 3.9) {
        const f = p3 > 0.575;
        if (fixed === false && f) {
          boom(0.5, 0.45, 0.7);
          play('fixed');
        }
        fixed = f;
        const d = p3 > 0.14 && p3 < 0.57;
        if (failed === false && d) {
          boom(sm ? 0.5 : 0.45, 0.45, 0.8);
          play('clang');
          play('alarm');
        }
        failed = d;
      }
    }
    vis(el.fail, t > 3.3 && t < 3.8);
    el.fail.classList.toggle('done', p(3) > 0.575);
    text(
      el.fl,
      p(3) < 0.3
        ? 'One container stops.'
        : p(3) < 0.575
          ? 'It shows what broke, what that takes down, and the fix.'
          : 'And everything behind it recovers.',
    );

    /* the hills of a day */
    hillG.visible = t > 3.94 && t < 4.94;
    if (hillG.visible) {
      const p4 = p(4),
        at = p4 < 0.2 ? 1 : mix(1, 0.34, ease(span(p4, 0.22, 0.8))),
        s = sm ? stage.vw / 40 : Math.min(stage.vw / 72, stage.vh / 40);
      hill.userData.step(out(span(t, 3.98, 4.2)) * (1 - inOut(span(t, 4.82, 4.94))), at, now);
      hillG.scale.setScalar(s);
      hillG.position.set(sm ? -(at - 0.55) * HILL.W * s * 0.8 : 0, -stage.vh * (sm ? 0.12 : 0.19), 0);
      hillG.rotation.set(0.42 + ly * 0.12, (sm ? -0.5 : -0.24) + lx * 0.3 + (1 - at) * 0.16, 0);
      const min = (Math.round(((at * 1440 + 1260) % 1440) / 5) * 5) % 1440,
        day = at * 1440 + 1260 >= 1440 * 1;
      text2(el.clock, `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);
      const near = Math.abs(at - 0.6875);
      text(
        el.ev,
        at > 0.995
          ? 'Now'
          : near < 0.035
            ? 'redis ran out of memory'
            : Math.abs(at - 0.5) < 0.03
              ? 'shop deployed 0740d68'
              : day
                ? 'Today'
                : 'Yesterday',
      );
      if (min !== shown.min) {
        shown.min = min;
        if (at < 1) play('tick');
      }
      el.ev.classList.toggle('bad', near < 0.035 && at < 0.995);
    }
    vis($('#clock-w'), t > 4.1 && t < 4.9);

    /* a deploy that goes wrong, and back */
    dock.visible = t > 4.9 && t < 6.1;
    if (dock.visible) {
      const q = clamp(p(5) * 1.07),
        s = sm ? stage.vw / 15.5 : Math.min(stage.vw / 24, stage.vh / 12.5),
        come = out(span(t, 4.94, 5.1)),
        go = inOut(span(t, 5.88, 6.02));
      dock.scale.setScalar(s);
      dock.position.set((sm ? 0 : -0.13) * stage.vw, ((sm ? 0.1 : -0.09) - (1 - come) * 1.1 + go * 1.2) * stage.vh, 0);
      dock.rotation.set(0.3 + ly * 0.12, -0.5 + lx * 0.4 + q * 0.22, 0);
      const up = inOut(span(q, 0.2, 0.3)),
        back = inOut(span(q, 0.64, 0.76)),
        inn = out(span(q, 0.12, 0.24)),
        down = inOut(span(q, 0.27, 0.38)),
        rej = Math.pow(span(q, 0.56, 0.68), 2),
        sick = span(q, 0.5, 0.55);
      old.position.set(0, up * (1 - back) * 4.6, -up * (1 - back) * 6);
      old.rotation.set(up * (1 - back) * -0.1, 0, 0);
      old.userData.mood(0, up * (1 - back) * 0.55);
      neu.visible = q > 0.1 && rej < 1;
      neu.position.set(-(1 - inn) * 26 + rej * 14, 5.4 * (1 - down) - rej * 22 + rej * (1 - rej) * 22, (1 - down) * 2.5 + rej * 6);
      neu.rotation.set(rej * 2.4, (1 - inn) * -0.8, -rej * 3.2 + Math.sin(now * 40) * 0.02 * sick * (1 - rej));
      neu.userData.mood(sick, 0, 1);
      neu.userData.say('shop', sick > 0.5 ? 'not healthy' : 'a91c2ef');
      old.userData.say('shop', '0740d68');
      const sc = cr.userData.scan,
        hunt = (q > 0.38 && q < 0.52) || (q > 0.76 && q < 0.86);
      sc.visible = hunt;
      sc.position.x = Math.sin(now * 2.6) * (BOX.L / 2 + 0.4);
      el.steps.forEach((li, i) => {
        const [a, b] = [
          [0.12, 0.27],
          [0.27, 0.38],
          [0.38, 0.52],
          [0.56, 0.76],
          [0.76, 0.86],
        ][i];
        li.dataset.s = q >= b ? (i === 2 ? 'bad' : 'ok') : q >= a ? 'now' : '';
      });
      const st5 = q > 0.52 && q < 0.6;
      if (st5 && !shown.st5) {
        boom(sm ? 0.5 : 0.4, 0.5, 0.9);
        play('buzz');
        play('alarm');
      }
      shown.st5 = st5;
      const okd = q > 0.86;
      if (okd && shown.okd === false) play('fixed');
      shown.okd = okd;
      cue('in', q > 0.24, 'thunk', 1);
      cue('down', q > 0.37, 'lock');
      cue('off', q > 0.58, 'whoosh', 1);
      cue('back', q > 0.75, 'thunk', 3);
    }
    vis($('#steps'), t > 5.08 && t < 5.92);
    text(
      el.dl,
      p(5) < 0.38
        ? 'The new version goes in.'
        : p(5) < 0.52
          ? 'It gets five minutes to say it is healthy.'
          : 'It didn’t. The old one is put back by itself.',
    );

    cue('plug', t > 1.42 && t < 2, 'plug');
    cue('go', t > 9.42, 'ignite');
    scene(tone);
    /* the page around it */
    text(el.typed, pw1 < 0.42 ? 'If this works,' : pw1 < 0.68 ? 'so does Ground Control.' : 'Nothing is installed on the server.');
    text(el.open, t < 2.5 ? 'See what is inside.' : 'And what needs what.');
    if (t > 5.9 && t < 7) {
      const i = appAt(t);
      text(el.app, APPS[i][2]);
      if (i !== shown.app) {
        shown.app = i;
        play('pop', i);
        el.dockB.forEach((b, j) => b.setAttribute('aria-current', j === i));
      }
    }
    vis($('#dock'), t > 6.02 && t < 6.95);
    vis(el.end, t > 9.45);
    el.endL.hidden = t < 8.98 || t > 9.39;
    if (!el.endL.hidden) text(el.endL, FILM.lines.findLast(([a]) => (reel?.currentTime || 0) >= a - 0.1)![1]);
    const c = CMD(t);
    if (c !== cmd.dataset.c) {
      cmd.dataset.c = c;
      shown.ci = 0;
    }
    if (shown.ci < c.length) {
      shown.ci = Math.min(c.length, shown.ci + dt * 70);
      cmd.textContent = c.slice(0, shown.ci);
    }
    $('#bar').classList.toggle('on', !!c && opened >= 1);
    $('#bar').classList.toggle('up', sec === 6);
    $('.top').classList.toggle('solid', false);
    if (sec !== secNow) {
      secNow = sec;
      nav.forEach((a, i) => a.setAttribute('aria-current', i === sec));
    }
    stage.r.render(stage.scene, stage.cam);
  }
  const was: Record<string, boolean> = {},
    cue = (k: string, now: boolean, n: SoundName, x?: number) => {
      if (now && was[k] === false) play(n, x);
      was[k] = now;
    };
  const text2 = (n: HTMLElement, s: string) => {
    if (n.textContent !== s) n.textContent = s;
  };
  if (location.search.includes('dbg')) window.__t = { stage, tops: () => tops, lenis };
  const first = load('desk'),
    go = () => {
      last = performance.now();
      requestAnimationFrame(frame);
    };
  let gone = false;
  const once = () => {
    if (!gone) {
      gone = true;
      go();
    }
  }; // the pictures of the app first; a slow connection doesn't hold the page for long
  const pics = [...new Set(['desk', 'monitor', ...APPS.map((a) => a[0])])].map(load),
    iv = setInterval(() => {
      const n = pics.filter((t) => t.ready).length;
      $('#boot')?.style.setProperty('--p', (0.05 + (0.15 * n) / pics.length).toFixed(2));
      if (n === pics.length) {
        clearInterval(iv);
        once();
      }
    }, 60);
  setTimeout(() => {
    clearInterval(iv);
    once();
  }, 3500);
}
