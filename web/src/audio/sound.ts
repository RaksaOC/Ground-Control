/* The keys are a recorded switch (NovelKeys Cream, see CREDITS.md); every other sound is made here: thunks, bells, a room around them and a low hum under it all. Silent until the speaker is pressed. */
import type { KeyPress, Mood, SoundName, Tone, Voice } from '../models/sound.js';

/* Everything but `on` is there once the speaker has been pressed; nothing below runs before that. */
let ctx: AudioContext = null!,
  on = false,
  out: GainNode,
  room: ConvolverNode,
  white: AudioBuffer,
  hum: OscillatorNode[] = [],
  last: Partial<Record<SoundName, number>> = {};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/* one voice: a source, its shape over time, where it stands, and how much of the room it gets */
const voice = (src: AudioNode, { at = 0, a = 0.004, len = 0.2, vol = 0.1, pan = 0, to = pan, wet = 0.25 }: Voice) => {
  const t = ctx.currentTime + at,
    g = ctx.createGain(),
    p = ctx.createStereoPanner(),
    w = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + len);
  p.pan.setValueAtTime(pan, t);
  p.pan.linearRampToValueAtTime(to, t + a + len);
  w.gain.value = wet;
  src.connect(g).connect(p);
  p.connect(out);
  p.connect(w).connect(room);
  return [t, t + a + len + 0.05];
};
const osc = (type: OscillatorType, f0: number, f1: number, o: Tone) => {
  const s = ctx.createOscillator();
  s.type = type;
  let n: AudioNode = s;
  if (o.lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    n = s.connect(f);
  }
  const [t, e] = voice(n, o);
  s.frequency.setValueAtTime(f0, t);
  s.frequency.exponentialRampToValueAtTime(f1, t + (o.bend || o.len || 0.2));
  s.start(t);
  s.stop(e);
};
const hiss = (type: BiquadFilterType, fs: number[], q: number, o: Voice) => {
  const s = ctx.createBufferSource(),
    f = ctx.createBiquadFilter();
  s.buffer = white;
  s.loop = true;
  f.type = type;
  f.Q.value = q;
  const [t, e] = voice(s.connect(f), o),
    d = (e - t) / Math.max(1, fs.length - 1);
  f.frequency.setValueAtTime(fs[0], t);
  fs.slice(1).forEach((x, i) => f.frequency.exponentialRampToValueAtTime(x, t + d * (i + 1)));
  s.start(t, rnd(0, 1.5));
  s.stop(e);
};
const bell = (f: number, at: number, vol = 0.07, len = 1.1, pan = 0) =>
  [
    [1, 1],
    [2, 0.34],
    [3.01, 0.2],
    [5.42, 0.09],
  ].forEach(([k, v], i) => osc('sine', f * k, f * k, { at, len: len / (1 + i * 0.7), vol: vol * v, pan, wet: 0.7 }));
/* the switch: a sound every 0.3 seconds, down on the five rows, Enter, Backspace, Space, then up again. off: the silence some browsers put before an mp3 */
let cream: AudioBuffer | null = null,
  off = 0;
const ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'],
  SPACE = 7,
  UP = 8,
  SPACE_UP = 11;
const record = () =>
  fetch('/assets/keys.mp3')
    .then((r) => r.arrayBuffer())
    .then((a) => ctx.decodeAudioData(a))
    .then((b) => {
      const d = b.getChannelData(0);
      let i = 0;
      while (i < d.length && Math.abs(d[i]) < 0.03) i++;
      off = i / b.sampleRate - 0.0214;
      cream = b;
    })
    .catch(() => {});
const press = (n: number, o: KeyPress) => {
  const s = ctx.createBufferSource(),
    g = ctx.createGain(),
    p = ctx.createStereoPanner(),
    t = ctx.currentTime + (o.at || 0);
  s.buffer = cream;
  s.playbackRate.value = o.rate;
  g.gain.value = o.vol;
  p.pan.value = o.pan;
  s.connect(g).connect(p).connect(out);
  s.start(t, Math.max(0, n * 0.3 + 0.0205 + off), 0.27);
};
const SCALE = [196, 220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784, 880, 1046.5];
const KEYS = 0.6; // how loud
const KIT = {
  key: (c?: string) => {
    const p = rnd(-0.35, 0.35);
    if (cream) {
      const row = ROWS.findIndex((r) => r.includes(String(c ?? '').toLowerCase())),
        big = c === ' ',
        o = { rate: rnd(0.975, 1.025), pan: p };
      press(big ? SPACE : c && row >= 0 ? row : 1 + Math.floor(rnd(0, 3)), { ...o, vol: rnd(0.85, 1.1) * KEYS });
      press(big ? SPACE_UP : UP, { ...o, at: rnd(0.07, 0.1), vol: 0.45 * KEYS });
      return;
    }
    hiss('bandpass', [rnd(2200, 3400), 1500], 1.4, { len: 0.028, vol: 0.2, pan: p, a: 0.001, wet: 0.08 });
    osc('sine', rnd(190, 230), 95, { len: 0.055, vol: 0.13, pan: p, a: 0.001, wet: 0.08 });
  },
  whoosh: (d = 1) => hiss('bandpass', [240, 1700, 320], 0.9, { a: 0.12, len: 0.36, vol: 0.16, pan: -0.7 * d, to: 0.7 * d, wet: 0.5 }),
  slide: () => {
    KIT.tick();
    osc('sine', 150, 74, { at: 0.2, len: 0.14, vol: 0.24 });
  },
  slam: () => {
    osc('sine', 130, 36, { len: 0.7, vol: 0.5, a: 0.002, wet: 0.35 });
    hiss('lowpass', [2600, 180], 0.6, { len: 0.3, vol: 0.28, a: 0.001, wet: 0.6 });
  },
  thunk: (i = 0) => {
    osc('triangle', 105 + (i % 5) * 13, 52, { len: 0.17, vol: 0.24, a: 0.001, pan: ((i * 0.37) % 1) * 1.2 - 0.6 });
    hiss('bandpass', [900, 380], 1.2, { len: 0.05, vol: 0.12, a: 0.001 });
  },
  clang: () => {
    [1, 1.58, 2.24, 2.92, 4.13].forEach((k, i) =>
      osc('triangle', 174 * k, 170 * k, { len: 1.5 / (1 + i * 0.5), vol: 0.13 / (1 + i * 0.6), a: 0.001, wet: 0.8 }),
    );
    KIT.slam();
  },
  alarm: () =>
    [0, 0.34].forEach((at) => {
      osc('triangle', 466, 466, { at, len: 0.13, vol: 0.12, lp: 1500 });
      osc('triangle', 349, 349, { at: at + 0.15, len: 0.15, vol: 0.12, lp: 1500 });
    }),
  plug: () => {
    hiss('highpass', [5200, 2600], 0.8, { len: 0.05, vol: 0.14, a: 0.001 });
    osc('square', 84, 58, { at: 0.03, len: 0.12, vol: 0.14, lp: 420 });
    osc('sine', 120, 480, { at: 0.08, a: 0.1, len: 0.5, vol: 0.06, wet: 0.7 });
  },
  fixed: () => [523.3, 659.3, 784, 1046.5].forEach((f, i) => bell(f, i * 0.075, 0.075, 1.3, i * 0.2 - 0.3)),
  tick: () => {
    hiss('bandpass', [4200, 3000], 5, { len: 0.016, vol: 0.13, a: 0.001, wet: 0.1 });
  },
  pop: (i = 0) => {
    const f = SCALE[i % SCALE.length];
    osc('sine', f, f * 1.02, { len: 0.26, vol: 0.14, a: 0.002, pan: (i % SCALE.length) / 7 - 0.85, wet: 0.45 });
    osc('sine', f * 4, f * 4, { len: 0.05, vol: 0.04, a: 0.001 });
  },
  buzz: () => {
    osc('sawtooth', 118, 62, { len: 0.5, vol: 0.17, lp: 620 });
    osc('sawtooth', 124, 65, { len: 0.5, vol: 0.12, lp: 620 });
  },
  lock: () => {
    KIT.tick();
    osc('square', 210, 160, { at: 0.07, len: 0.04, vol: 0.09, lp: 1400, a: 0.001 });
    osc('sine', 130, 62, { at: 0.09, len: 0.16, vol: 0.26, a: 0.001 });
  },
  stamp: () => {
    osc('sine', 165, 48, { len: 0.2, vol: 0.42, a: 0.001, wet: 0.2 });
    hiss('lowpass', [3600, 500], 0.7, { len: 0.09, vol: 0.24, a: 0.001 });
  },
  roll: () => {
    for (let i = 0; i < 9; i++)
      hiss('bandpass', [2400 - i * 130, 1800], 4, { at: 0.03 * i + 0.004 * i * i, len: 0.018, vol: 0.26, a: 0.001 });
  },
  hover: () => hiss('bandpass', [5200, 4200], 6, { len: 0.012, vol: 0.06, a: 0.001, wet: 0.05 }),
  press: () => {
    osc('sine', 320, 150, { len: 0.07, vol: 0.18, a: 0.001 });
    hiss('bandpass', [3000, 1800], 2, { len: 0.02, vol: 0.1, a: 0.001 });
  },
  ignite: () => {
    hiss('lowpass', [70, 520, 260, 90], 0.8, { a: 0.9, len: 3.4, vol: 0.95, wet: 0.35 });
    hiss('bandpass', [900, 3200, 1200], 0.7, { at: 0.35, a: 0.7, len: 2.2, vol: 0.05 });
    osc('sawtooth', 32, 74, { a: 0.8, len: 3, bend: 2.6, vol: 0.2, lp: 190 });
  },
};
export const play = (name: SoundName, x?: number | string) => {
  if (!on || document.hidden) return;
  const t = ctx.currentTime;
  if (t - (last[name] ?? -1) < (name === 'key' ? 0.03 : 0.045)) return;
  last[name] = t;
  (KIT[name] as (x?: number | string) => void)(x);
};
/* the hum follows the scene */
const CHORD: Record<Mood, number[]> = {
  dawn: [55, 82.4, 164.8, 246.9],
  alarm: [51.9, 73.4, 155.6, 220],
  night: [49, 73.4, 146.8, 233.1],
  amber: [58.3, 87.3, 174.6, 220],
};
let mood: Mood = 'dawn';
export const scene = (m: Mood) => {
  if (m === mood) return;
  mood = m;
  if (ctx) hum.forEach((o, i) => o.frequency.setTargetAtTime(CHORD[m][i], ctx.currentTime, 0.5));
};
const setup = () => {
  ctx = new AudioContext();
  record();
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -14;
  lim.ratio.value = 6;
  out = ctx.createGain();
  out.gain.value = 0;
  out.connect(lim).connect(ctx.destination);
  const n = ctx.sampleRate * 2;
  white = ctx.createBuffer(1, n, ctx.sampleRate);
  const w = white.getChannelData(0);
  for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1;
  const len = Math.round(ctx.sampleRate * 1.9),
    ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let y = 0;
    for (let i = 0; i < len; i++) {
      y += (Math.random() * 2 - 1 - y) * 0.45;
      d[i] = y * Math.pow(1 - i / len, 3.2);
    }
  }
  room = ctx.createConvolver();
  room.buffer = ir;
  const rg = ctx.createGain();
  rg.gain.value = 0.5;
  room.connect(rg).connect(out);
  const pad = ctx.createBiquadFilter(),
    pg = ctx.createGain(),
    lfo = ctx.createOscillator(),
    lg = ctx.createGain();
  pad.type = 'lowpass';
  pad.frequency.value = 420;
  lfo.frequency.value = 0.07;
  lg.gain.value = 170;
  lfo.connect(lg).connect(pad.frequency);
  lfo.start();
  pg.gain.value = 0.026;
  pad.connect(pg).connect(out);
  pg.connect(room);
  hum = CHORD[mood].map((f, i) => {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = i < 2 ? 'triangle' : 'sawtooth';
    o.frequency.value = f;
    o.detune.value = [0, 5, -6, 7][i];
    g.gain.value = [0.9, 0.55, 0.16, 0.1][i];
    o.connect(g).connect(pad);
    o.start();
    return o;
  });
  document.addEventListener('visibilitychange', () => (document.hidden || !on ? ctx.suspend() : ctx.resume()));
};
export const toggle = () => {
  if (!ctx) setup();
  on = !on;
  if (on) ctx.resume();
  out.gain.setTargetAtTime(on ? 1.2 : 0, ctx.currentTime, 0.08);
  if (on) {
    KIT.plug();
    KIT.fixed();
  } else setTimeout(() => !on && ctx.suspend(), 500);
  return on;
};
