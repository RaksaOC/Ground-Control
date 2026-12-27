/* The stage: one fixed canvas with the sky, a planet with the dawn behind it, the giant words, and everything that stands in front.
   Units are centimetres, seen from 100 away, so the MacBook can use its real size. */
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import glyphs from '../content/glyphs.json';
import type { Entrance, Gap, Letter, Pose, SkyUniforms, WireLook, WireUniforms, WordSize } from '../models/scene.js';
import type { Mood } from '../models/sound.js';

/** The letters of the big words, wide and narrow: how far each one advances, and its outline. */
const GLYPHS = glyphs as unknown as { cap: number } & Record<Cut, Record<string, [advance: number, outline: string]>>;
type Cut = 'g' | 'n';

export const FOV = 26,
  DIST = 100;
export const rgb = (h: string) =>
  new THREE.Vector3(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]));
export const SKY: Record<Mood, string[]> = {
  dawn: ['#ffe9c8', '#ffb020', '#ff5a1f', '#7a1206'],
  alarm: ['#ffd2c4', '#ff4a24', '#c91a08', '#3a0503'],
  night: ['#d8f0ff', '#6cc4ff', '#1b6db4', '#0a2036'],
  amber: ['#fff3d6', '#ffc94a', '#ff8a1c', '#5a2106'],
};

const FULL = 'varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const HEAVEN = /* glsl */ `
precision highp float;varying vec2 v;uniform float t,asp,hy,power,blue,warp,flash,pix;uniform vec2 ptr,ring;uniform vec3 c[4];
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float stars(vec2 p,float s,float few){vec2 g=p*vec2(s,s/(1.+warp*7.)),i=floor(g),f=fract(g)-.5;float h=hash(i);if(h<few)return 0.;
  vec2 o=(vec2(hash(i+1.3),hash(i+7.1))-.5)*.7;float d=length(f-o)*pix/s,r=.7+1.5*pow(hash(i+3.7),6.);return smoothstep(r,r*.25,d)*(.55+.45*sin(t*(.4+h*2.)+h*60.));}
void main(){
  vec2 p=(v-.5)*vec2(asp,1.);vec2 q=p+(ptr-.5)*.02;
  vec3 col=vec3(.043,.047,.051);
  col+=vec3(.05,.21,.37)*blue*exp(-dot((p-vec2(asp*.36,.34))*vec2(1.,1.5),(p-vec2(asp*.36,.34))*vec2(1.,1.5))*2.6);
  col+=vec3(.02,.09,.17)*blue*exp(-dot(p-vec2(-asp*.5,-.02),p-vec2(-asp*.5,-.02))*4.);
  float R=1.55+max(0.,asp-1.6)*.6,d=length(p-vec2(0.,hy-.5-R))-R;
  vec3 st=vec3(1.,.95,.88)*(stars(q,26.,.90)+.7*stars(q*1.02+3.1,54.,.93)+.45*stars(q*1.05+7.7,95.,.95));
  float k=max(d,0.)/.62+.02*sin(p.x*5.+t*.25);
  vec3 g=mix(c[0],c[1],smoothstep(.0,.10,k));g=mix(g,c[2],smoothstep(.06,.34,k));g=mix(g,c[3],smoothstep(.24,.62,k));
  float a=power*(1.-smoothstep(.30,1.05,k));
  col+=st*(1.-a*.9);col=mix(col,g,clamp(a,0.,1.));
  vec3 land=vec3(.030,.028,.028)+c[2]*power*.10*exp(d*26.)+c[3]*power*.10*exp(d*7.);
  float e=1.5/pix;float in_=1.-smoothstep(-e,e,d);col=mix(col,land,in_);
  col+=c[0]*power*exp(-abs(d)*pix*.30)*.95;
  if(flash>0.){float r=length(p-ring);float w=exp(-pow((r-flash*1.9)*9.,2.))*(1.-flash);col+=c[1]*w*.8;}
  col+=(hash(gl_FragCoord.xy+fract(t)*91.)-.5)*.022;
  gl_FragColor=vec4(col,1.);
}`;

/* ---------- letters ---------- */
let cut: Cut = 'g'; // wide letters, or the narrow cut on tall screens
const shapes: Record<string, THREE.Shape[]> = {},
  flat: Record<string, THREE.ShapeGeometry> = {};
const glyph = (ch: string) =>
  (shapes[cut + ch] ??= (() => {
    const d = GLYPHS[cut][ch]?.[1];
    if (!d) return [];
    const o: THREE.Shape[] = [];
    for (const p of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths)
      o.push(...SVGLoader.createShapes(p));
    return o;
  })());
export const flatGeo = (ch: string) => (flat[cut + ch] ??= new THREE.ShapeGeometry(glyph(ch), 14));
export const adv = (ch: string) => (ch === ' ' ? 0.24 : (GLYPHS[cut][ch]?.[0] ?? 0.5));
export const CAP = GLYPHS.cap;
const TRACK = -0.035;
const ZERO = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
const spring = (s: Letter, k: keyof Pose, to: number, dt: number, K = 190, C = 15) => {
  s.v[k] += ((to - s[k]) * K - s.v[k] * C) * dt;
  s[k] += s.v[k] * dt;
};

/** A giant word behind everything. Lines are split by "/", and every letter moves on its own. */
export class Word {
  stage: Stage;
  root: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  letters: (Letter | Gap)[];
  state: 'off' | 'on' | 'out';
  shift: number;
  text?: string;
  opt!: Required<WordSize>;
  constructor(stage: Stage) {
    this.stage = stage;
    this.root = new THREE.Group();
    this.mat = new THREE.MeshBasicMaterial({ color: '#ffe7c4', depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.letters = [];
    this.state = 'off';
    this.shift = 0;
    stage.words.add(this.root);
    stage.list.push(this);
    this.root.visible = false;
  }
  set(text: string, o: WordSize = {}) {
    this.text = text;
    this.opt = { w: 0.92, h: 0.42, y: 0, ...o };
    this.root.clear();
    this.letters = [];
    text.split('/').forEach((line, row) => {
      for (const ch of line) {
        if (ch === ' ') {
          this.letters.push({ gap: true, ch, row });
          continue;
        }
        const m = new THREE.Mesh(flatGeo(ch), this.mat);
        m.renderOrder = -500;
        m.frustumCulled = false;
        this.root.add(m);
        this.letters.push({
          ch,
          row,
          m,
          ...ZERO,
          v: { x: 0, y: 0, r: 0, sx: 0, sy: 0 },
          to: { ...ZERO },
          wait: 0,
          near: 0,
          ax: 0,
          bx: 0,
          by: 0,
          em: 0,
        });
      }
    });
    this.layout();
    return this;
  }
  layout() {
    if (!this.letters.length) return;
    const { asp } = this.stage,
      o = this.opt,
      rows = [...new Set(this.letters.map((l) => l.row))],
      wide: number[] = [];
    for (const r of rows) {
      let w = 0;
      const L = this.letters.filter((l) => l.row === r);
      L.forEach((l, i) => {
        l.ax = w;
        w += adv(l.ch) + (i < L.length - 1 ? TRACK : 0);
      });
      wide.push(w);
    }
    // every row fills the width, up to the height there is
    const ems = wide.map((w) => o.w / w),
      LEAD = 1.13,
      tall = ems.reduce((s, e, i) => s + e * CAP * (i ? LEAD : 1), 0),
      k = Math.min(1, o.h / asp / tall);
    let y = (o.y || 0) / asp + (tall * k) / 2;
    rows.forEach((r, i) => {
      const e = ems[i] * k;
      y -= e * CAP;
      for (const l of this.letters)
        if (l.row === r) {
          l.em = e;
          l.bx = -(wide[i] * e) / 2 + (l.ax! + adv(l.ch) / 2) * e;
          l.by = y;
        }
      y -= (ems[i + 1] || 0) * k * CAP * (LEAD - 1);
    });
  }
  color(c: string) {
    this.mat.color.set(c);
    return this;
  }
  enter(mode: Entrance = 'rise', step = 0.035) {
    this.state = 'on';
    this.root.visible = true;
    const H = 1 / this.stage.asp;
    this.letters
      .filter((l): l is Letter => !l.gap)
      .forEach((l, i, a) => {
        const s = { ...ZERO },
          x = Math.random() - 0.5,
          mid = i - (a.length - 1) / 2;
        if (mode === 'rise') {
          s.y = -H * 1.1;
          s.r = x * 0.6;
        }
        if (mode === 'drop') {
          s.y = H * 1.2;
          s.r = x * 1.2;
        }
        if (mode === 'flat') {
          s.sy = 0;
          s.sx = 1.4;
        }
        if (mode === 'slam') {
          s.x = mid < 0 ? -1.2 : 1.2;
          s.sx = 1.6;
        }
        if (mode === 'left') {
          s.x = -1.3;
          s.sx = 1.25;
        }
        Object.assign(l, s, { v: { x: 0, y: 0, r: 0, sx: 0, sy: 0 }, to: { ...ZERO }, wait: i * step });
      });
    return this;
  }
  leave(dir = 1) {
    if (this.state !== 'on') return;
    this.state = 'out';
    const H = 1 / this.stage.asp;
    this.letters.forEach((l, i) => {
      if (!l.gap) {
        l.wait = i * 0.014;
        l.to = { ...ZERO, y: dir * H * 1.3, r: (Math.random() - 0.5) * 0.8 };
      }
    });
  }
  hide() {
    this.state = 'off';
    this.root.visible = false;
  }
  kick(px: number, py: number, f = 1) {
    for (const l of this.letters)
      if (!l.gap) {
        const dx = l.bx - px,
          dy = l.by - py,
          d = Math.hypot(dx, dy) + 0.12;
        l.v.x += ((dx / d) * f) / (0.5 + d);
        l.v.y += (0.4 + Math.random() * 0.7) * f;
        l.v.r += (Math.random() - 0.5) * f * 18;
        l.v.sy += (Math.random() - 0.5) * 7 * f;
      }
  }
  step(dt: number, ptr: { x: number; y: number } | null) {
    if (this.state === 'off') return;
    let far = true;
    for (const l of this.letters) {
      if (l.gap) continue;
      const e = l.em;
      if (l.wait > 0) {
        l.wait -= dt;
        far = false;
      } else {
        const near =
          ptr && this.state === 'on'
            ? Math.max(0, 1 - Math.hypot(ptr.x - l.bx, (ptr.y - l.by - this.shift - CAP * e * 0.5) * 0.8) / (e * 0.75))
            : 0;
        l.near += (near - l.near) * Math.min(1, dt * 12);
        spring(l, 'x', l.to.x, dt);
        spring(l, 'y', l.to.y, dt);
        spring(l, 'r', l.to.r, dt, 150, 11);
        spring(l, 'sx', l.to.sx + l.near * 0.05, dt, 320, 17);
        spring(l, 'sy', l.to.sy - l.near * 0.2, dt, 320, 15);
        if (this.state === 'out' && Math.abs(l.y) < Math.abs(l.to.y) * 0.9) far = false;
      }
      const c = Math.cos(l.r),
        s = Math.sin(l.r),
        sy = Math.max(0.0001, l.sy),
        ox = (-adv(l.ch) / 2) * e * l.sx,
        oy = ((-CAP * e) / 2) * Math.max(0.2, sy);
      l.m.position.set(l.bx + l.x + ox * c - oy * s, l.by + l.y + this.shift + ((CAP * e) / 2) * Math.max(0.2, sy) + ox * s + oy * c, 0);
      l.m.rotation.z = l.r;
      l.m.scale.set(e * l.sx, e * sy, 1);
    }
    if (this.state === 'out' && far) this.hide();
  }
}

/* ---------- a cable or a link: a bend through four points, with packets running along it ---------- */
const LV = /* glsl */ `uniform vec3 a,b,c,d;uniform float rad;varying float u;varying vec3 n;
vec3 bz(float k){float i=1.-k;return i*i*i*a+3.*i*i*k*b+3.*i*k*k*c+k*k*k*d;}
void main(){u=position.x;vec3 o=bz(u),T=normalize(bz(min(u+.01,1.))-bz(max(u-.01,0.))),S=normalize(cross(T,vec3(.013,.021,1.))),B=cross(T,S);vec3 r=cos(position.y)*S+sin(position.y)*B;n=normalize(normalMatrix*r);gl_Position=projectionMatrix*modelViewMatrix*vec4(o+r*rad,1.);}`;
const LF = /* glsl */ `precision highp float;varying float u;varying vec3 n;uniform vec3 col,hot;uniform float prog,t,many,fade,dash,run;
void main(){if(u>prog||fade<=.01)discard;if(dash>0.&&fract(u*dash-t*.4)>.55)discard;float l=.45+.55*clamp(n.z*.6+n.y*.6,0.,1.);vec3 c=col*l;
  float w=fract(u*many-t*run),p=smoothstep(.80,.97,w)*(1.-smoothstep(.97,1.,w));c=mix(c,hot,p);gl_FragColor=vec4(c,fade);}`;
const tube = (() => {
  const N = 72,
    M = 8,
    p: number[] = [],
    ix: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) p.push(i / N, (j / M) * Math.PI * 2, 0);
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = i * (M + 1) + j;
      ix.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  return g;
})();
export class Wire extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  u: WireUniforms;
  constructor({ rad = 0.14, col = '#ffe7c4', hot = '#ff5a1f', many = 3, run = 0.6 }: WireLook = {}) {
    super(
      tube,
      new THREE.ShaderMaterial({
        vertexShader: LV,
        fragmentShader: LF,
        transparent: true,
        side: THREE.DoubleSide,
        uniforms: {
          a: { value: new THREE.Vector3() },
          b: { value: new THREE.Vector3() },
          c: { value: new THREE.Vector3() },
          d: { value: new THREE.Vector3() },
          rad: { value: rad },
          col: { value: rgb(col) },
          hot: { value: rgb(hot) },
          prog: { value: 1 },
          t: { value: 0 },
          many: { value: many },
          fade: { value: 1 },
          dash: { value: 0 },
          run: { value: run },
        },
      }),
    );
    this.frustumCulled = false;
    this.u = this.material.uniforms as WireUniforms;
  }
  between(a: THREE.Vector3, d: THREE.Vector3, bend = 0.5) {
    const w = (d.x - a.x) * bend;
    this.u.a.value.copy(a);
    this.u.d.value.copy(d);
    this.u.b.value.set(a.x + w, a.y, a.z);
    this.u.c.value.set(d.x - w, d.y, d.z);
    return this;
  }
}

export class Stage {
  r: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  key: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  words: THREE.Group;
  list: Word[];
  u: SkyUniforms;
  /* the size of the window, its shape, and what is in view in cm; q: how sharp, from 1 down */
  w!: number;
  h!: number;
  asp!: number;
  vh!: number;
  vw!: number;
  q: number;
  constructor(canvas: HTMLCanvasElement) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }));
    r.toneMapping = THREE.NoToneMapping;
    r.sortObjects = true;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 10, 320);
    this.cam.position.z = DIST;
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    this.key = new THREE.DirectionalLight(0xffffff, 1.6);
    this.key.position.set(-30, 50, 45);
    this.rim = new THREE.DirectionalLight(0xffa060, 2.2);
    this.rim.position.set(20, -30, -30);
    this.scene.add(this.key, this.rim);
    this.words = new THREE.Group();
    this.scene.add(this.words);
    this.list = [];
    this.u = {
      t: { value: 0 },
      asp: { value: 1 },
      hy: { value: 0.1 },
      power: { value: 1 },
      blue: { value: 1 },
      warp: { value: 0 },
      flash: { value: 0 },
      pix: { value: 900 },
      ptr: { value: new THREE.Vector2(0.5, 0.5) },
      ring: { value: new THREE.Vector2() },
      c: { value: SKY.dawn.map(rgb) },
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const sky = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: HEAVEN, uniforms: this.u, depthTest: false, depthWrite: false }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    this.scene.add(sky);
    this.q = 1;
  }
  resize() {
    const w = (this.w = document.documentElement.clientWidth),
      h = (this.h = innerHeight),
      dpr = Math.min(devicePixelRatio || 1, 2) * this.q;
    this.r.setPixelRatio(dpr);
    this.r.setSize(w, h, true);
    this.asp = w / h;
    const was = cut;
    cut = this.asp < 0.8 ? 'n' : 'g';
    this.cam.aspect = this.asp;
    this.cam.updateProjectionMatrix();
    this.vh = 2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.vw = this.vh * this.asp;
    this.words.scale.setScalar(this.vw);
    this.u.asp.value = this.asp;
    this.u.pix.value = h * dpr;
    for (const x of this.list)
      if (x.text) {
        if (was !== cut) x.set(x.text, x.opt);
        else x.layout();
      }
  }
  /** a point of the scene in css pixels */
  project(v: THREE.Vector3) {
    v.project(this.cam);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h };
  }
}
