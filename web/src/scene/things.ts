/* What stands on the stage: a server that opens, shipping containers for Docker's, a dock for deploys and the hills of a day's numbers. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { grilleTexture } from './macbook.js';
import type { Cargo, CargoParts, CradleParts, HillParts, Model, Place, Point, ServerParts } from '../models/scene.js';

const box = (w: number, h: number, d: number, r = 0.1) => new RoundedBoxGeometry(w, h, d, 3, r),
  O = new THREE.Object3D();
const many = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Place[]) => {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach(([x, y, z, sx = 1, sy = 1, sz = 1], i) => {
    O.position.set(x, y, z);
    O.scale.set(sx, sy, sz);
    O.rotation.set(0, 0, 0);
    O.updateMatrix();
    m.setMatrixAt(i, O.matrix);
  });
  return m;
};

/* ---------- the server: two units high, twelve drives, a lid that comes off ---------- */
export const SRV = { W: 36, H: 7, D: 40 };
export function server(): Model<ServerParts> {
  const { W, H, D } = SRV,
    g = new THREE.Group() as Model<ServerParts>,
    std = (c: number, metalness = 0.85, roughness = 0.4) => new THREE.MeshStandardMaterial({ color: c, metalness, roughness });
  const shell = std(0x2b2e33, 0.9, 0.38),
    dark = std(0x0b0c0e, 0.4, 0.7),
    steel = std(0x9a9ea5, 1, 0.32),
    board = std(0x0c1a17, 0.2, 0.7),
    tang = new THREE.MeshBasicMaterial({ color: '#ff5a1f' });
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  part(box(W, 0.3, D), shell, 0, -H / 2 + 0.15, 0);
  for (const s of [-1, 1]) part(box(0.35, H, D), shell, s * (W / 2 - 0.17), 0, 0);
  part(box(W, H, 0.4), shell, 0, 0, -D / 2 + 0.2);
  part(box(W + 0.1, H, 1.2, 0.18), dark, 0, 0, D / 2 - 0.7);
  for (const s of [-1, 1]) {
    part(box(1.7, H + 0.2, 0.7, 0.2), shell, s * (W / 2 + 0.5), 0, D / 2 - 0.1);
    part(box(0.5, H * 0.62, 1.1, 0.24), steel, s * (W / 2 + 0.6), 0, D / 2 + 0.7);
  }
  // the drives, each with a handle and two lights
  const bays: Place[] = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) bays.push([-13.6 + c * 5.1, r ? 1.62 : -1.62, D / 2 + 0.05]);
  g.add(
    many(box(4.8, 2.95, 0.8, 0.16), std(0x34383e, 0.85, 0.42), bays),
    many(
      box(0.42, 2.3, 0.35, 0.12),
      steel,
      bays.map(([x, y, z]) => [x - 1.95, y, z + 0.45]),
    ),
  );
  const gt = grilleTexture(3.1, 2.1),
    gm = new THREE.MeshBasicMaterial({ map: gt, transparent: true, opacity: 0.8, depthWrite: false });
  g.add(
    many(
      new THREE.PlaneGeometry(3.1, 2.1),
      gm,
      bays.map(([x, y, z]) => [x + 0.35, y + 0.1, z + 0.42]),
    ),
  );
  const leds = many(
    new THREE.CircleGeometry(0.11, 12),
    new THREE.MeshBasicMaterial(),
    bays.flatMap(([x, y, z]): Place[] => [
      [x + 1.75, y - 1.18, z + 0.43],
      [x + 1.4, y - 1.18, z + 0.43],
    ]),
  );
  leds.instanceMatrix.needsUpdate = true;
  g.add(leds);
  const ring = part(new THREE.RingGeometry(0.62, 0.86, 40), tang, 16.4, 1.3, D / 2 + 0.12);
  part(new THREE.CircleGeometry(0.2, 20), tang, 16.4, 1.3, D / 2 + 0.12);
  part(box(0.9, 0.36, 0.1, 0.04), steel, 16.4, -0.9, D / 2 + 0.05);
  part(box(0.9, 0.36, 0.1, 0.04), steel, 16.4, -1.7, D / 2 + 0.05);
  // the socket at the side, where the cable goes in
  part(box(0.3, 1.3, 1.6, 0.1), steel, -W / 2 - 0.02, -0.4, D / 2 - 5);
  // inside: board, coolers, memory, fans, power
  part(box(W - 1, 0.2, D - 3), board, 0, -H / 2 + 0.5, -0.8);
  const fins: Place[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) fins.push([s * 7.4 - 3.5 + i * 0.5, -0.4, -4]);
  g.add(many(box(0.16, 4.6, 8, 0.03), steel, fins));
  const ram: Place[] = [];
  for (let i = 0; i < 16; i++) ram.push([(i < 8 ? -1.75 : -15.4) + (i % 8) * 0.5 + (i < 8 ? 0 : 0), -0.9, -4]);
  g.add(
    many(box(0.2, 3.8, 11, 0.04), std(0x1d5b46, 0.3, 0.5), ram),
    many(
      box(0.24, 0.5, 11, 0.04),
      tang,
      ram.filter((_, i) => i % 2 === 0).map(([x, , z]) => [x, 1.1, z]),
    ),
  );
  const fans: THREE.Group[] = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Group();
    f.position.set(-13.6 + i * 6.8, -0.1, 8.5);
    f.add(
      new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.22, 8, 40), dark),
      new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 20).rotateX(Math.PI / 2), dark),
    );
    const b = new THREE.Group();
    for (let k = 0; k < 7; k++) {
      const m = new THREE.Mesh(box(0.95, 2.1, 0.14, 0.05), steel);
      m.position.y = 1.6;
      m.rotation.y = 0.6;
      const h = new THREE.Group();
      h.add(m);
      h.rotation.z = (k / 7) * Math.PI * 2;
      b.add(h);
    }
    f.add(b);
    fans.push(b);
    g.add(f);
  }
  part(box(8, 5, 9, 0.2), steel, 12.5, -0.5, -14.6);
  part(box(8, 5, 9, 0.2), steel, -12.5, -0.5, -14.6);
  const lid = new THREE.Group(),
    top = new THREE.Mesh(box(W, 0.35, D - 1.4), shell);
  lid.add(top);
  const lines: Place[] = [];
  for (let i = 0; i < 16; i++) lines.push([-W / 2 + 6 + i * 1.6, 0.19, 6]);
  lid.add(many(box(0.5, 0.06, 13, 0.02), dark, lines));
  lid.position.set(0, H / 2, -0.7);
  g.add(lid);
  const on = new THREE.Color(),
    pal = ['#36d67c', '#ffb020', '#6cc4ff'];
  Object.assign(g.userData, {
    lid,
    fans,
    ring,
    step(t, busy = 1, bad = 0) {
      fans.forEach((f, i) => (f.rotation.z = -t * (7 + i * 0.3)));
      for (let i = 0; i < 24; i++) {
        const act = i % 2,
          v = act ? (Math.sin(t * (9 + (i % 5) * 3) + i * 7) * Math.sin(t * 2.3 + i) > 0.2 ? busy : 0.08) : 1;
        on.set(act ? pal[1] : bad ? '#ff3b1f' : pal[0]).multiplyScalar(0.12 + v * 0.88);
        leds.setColorAt(i, on);
      }
      leds.instanceColor!.needsUpdate = true;
      tang.color.set('#ff5a1f');
    },
  } satisfies ServerParts);
  leds.setColorAt(0, on);
  return g;
}

/* ---------- a container: ribbed walls, a frame, its name on the side and a light ---------- */
export const BOX = { L: 7.4, H: 3, D: 3 };
let cargo: { wall: THREE.BufferGeometry; frame: THREE.BufferGeometry } | undefined;
function cargoGeo() {
  if (cargo) return cargo;
  const { L, H, D } = BOX,
    s = new THREE.Shape(),
    N = 14,
    r = 0.1,
    half = D / 2 - 0.12,
    x0 = -L / 2 + 0.3,
    step = (L - 0.6) / N,
    side = (dir: number): Point[] => {
      const o: Point[] = [];
      for (let i = 0; i < N; i++) {
        const x = x0 + i * step;
        o.push([x + step * 0.1, half], [x + step * 0.3, half - r], [x + step * 0.6, half - r], [x + step * 0.8, half]);
      }
      return dir > 0 ? o : o.reverse().map(([x, y]): Point => [x, -y]);
    };
  const P: Point[] = [[-L / 2 + 0.2, -half], [-L / 2 + 0.2, half], ...side(1), [L / 2 - 0.2, half], [L / 2 - 0.2, -half], ...side(-1)];
  P.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const wall = new THREE.ExtrudeGeometry(s, { depth: H - 0.3, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -H / 2 + 0.15, 0),
    bits: THREE.BufferGeometry[] = [];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      bits.push(
        box(0.34, H, 0.34, 0.06).translate(a * (L / 2 - 0.17), 0, b * (D / 2 - 0.17)),
        box(L, 0.3, 0.3, 0.06).translate(0, a * (H / 2 - 0.15), b * (D / 2 - 0.15)),
        box(0.3, 0.3, D, 0.06).translate(a * (L / 2 - 0.15), b * (H / 2 - 0.15), 0),
      );
    }
  for (const z of [-0.62, 0.62]) bits.push(box(0.1, H - 0.4, 0.1, 0.03).translate(L / 2 - 0.14, 0, z));
  return (cargo = { wall, frame: mergeGeometries(bits) });
}
const sign = (name: string, sub: string, ink: string) => {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 260;
  const x = c.getContext('2d')!;
  x.fillStyle = ink;
  x.textBaseline = 'alphabetic';
  let z = 128;
  do {
    x.font = `900 ${z}px Archivo`;
    x.letterSpacing = `${-z * 0.035}px`;
    z -= 4;
  } while (x.measureText(name).width > 690 && z > 40);
  x.fillText(name, 8, 128);
  x.letterSpacing = '0px';
  x.font = '600 52px "JetBrains Mono"';
  x.globalAlpha = 0.72;
  x.fillText(sub, 12, 212, 690);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** o: { name, sub, col } */
export function container({ name, sub = '', col = '#ff5a1f' }: { name: string; sub?: string; col?: string }): Cargo {
  const g = new THREE.Group() as Cargo,
    geo = cargoGeo(),
    base = new THREE.Color(col),
    pale = base.r * 0.4 + base.g * 0.5 + base.b * 0.1 > 0.32,
    wall = new THREE.MeshStandardMaterial({ color: col, metalness: 0.25, roughness: 0.5, emissive: col, emissiveIntensity: 0.12 }),
    frame = new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.55), metalness: 0.5, roughness: 0.45 });
  const face = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    plate = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.31), face);
  plate.position.set(0.05, 0, BOX.D / 2 - 0.05);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: '#36d67c' }));
  lamp.position.set(BOX.L / 2 - 0.78, BOX.H / 2 - 0.68, BOX.D / 2 + 0.03);
  g.add(new THREE.Mesh(geo.wall, wall), new THREE.Mesh(geo.frame, frame), plate, lamp);
  const red = new THREE.Color('#d92a10'),
    dim = new THREE.Color('#17181b'),
    lit = new THREE.Color('#ff3b1f'),
    ok = new THREE.Color('#36d67c'),
    c = new THREE.Color();
  Object.assign(g.userData, {
    name,
    say(n, s) {
      if (face.map && this.now === n + s) return;
      this.now = n + s;
      face.map?.dispose();
      face.map = sign(n, s, pale ? '#0b0c0d' : '#fff');
      face.needsUpdate = true;
    },
    /** bad and off run from 0 to 1 */
    mood(bad = 0, off = 0, beat = 1) {
      c.copy(base)
        .lerp(red, bad)
        .lerp(dim, off * 0.86);
      wall.color.copy(c);
      wall.emissive.copy(c);
      wall.emissiveIntensity = 0.12 + bad * 0.35 * beat;
      frame.color.copy(c).multiplyScalar(0.55);
      lamp.material.color.copy(ok).lerp(lit, bad);
      face.opacity = 1 - off * 0.72;
    },
  } satisfies CargoParts as CargoParts);
  g.userData.say(name, sub);
  return g;
}

/* ---------- the dock a version is lowered into, and the ring that checks it ---------- */
export function cradle(): Model<CradleParts> {
  const g = new THREE.Group() as Model<CradleParts>,
    m = new THREE.MeshStandardMaterial({ color: 0x3a3e45, metalness: 0.9, roughness: 0.35 }),
    t = new THREE.MeshBasicMaterial({ color: '#ff5a1f' }),
    { L, H, D } = BOX;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(geo, mat);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  add(box(L + 2.6, 0.5, D + 2, 0.2), m, 0, -H / 2 - 0.35, 0);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      add(box(0.4, 1.5, 0.4, 0.1), m, a * (L / 2 + 0.45), -H / 2 + 0.5, b * (D / 2 + 0.3));
      add(box(0.42, 0.14, 0.42, 0.05), t, a * (L / 2 + 0.45), -H / 2 + 1.28, b * (D / 2 + 0.3));
    }
  add(box(L + 2.7, 0.08, 0.1, 0.03), t, 0, -H / 2 - 0.35, D / 2 + 1.02);
  const bar = mergeGeometries([
      box(0.14, H + 1.2, 0.14, 0.05).translate(0, 0, D / 2 + 0.55),
      box(0.14, H + 1.2, 0.14, 0.05).translate(0, 0, -D / 2 - 0.55),
      box(0.14, 0.14, D + 1.2, 0.05).translate(0, H / 2 + 0.6, 0),
      box(0.14, 0.14, D + 1.2, 0.05).translate(0, -H / 2 - 0.05, 0),
    ]),
    scan = new THREE.Mesh(bar, new THREE.MeshBasicMaterial({ color: '#6cc4ff', transparent: true }));
  g.add(scan);
  g.userData.scan = scan;
  return g;
}

/* ---------- a day of numbers as hills: a row each for processor, memory and network ---------- */
export const HILL = { N: 96, R: 5, W: 62, D: 17 };
export function hills(): Model<HillParts> {
  const { N, R, W, D } = HILL,
    g = new THREE.Group() as Model<HillParts>,
    dx = W / N,
    dz = D / R,
    h: number[] = [],
    m = new THREE.InstancedMesh(
      box(dx * 0.74, 1, dz * 0.78, 0.08),
      new THREE.MeshStandardMaterial({ metalness: 0.15, roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0 }),
      N * R,
    ),
    c = new THREE.Color(),
    pal = ['#6cc4ff', '#ffe7c4', '#ffb020', '#ff8a3a', '#ff5a1f'].map((x) => new THREE.Color(x)),
    ink = new THREE.Color('#1c1d20'),
    hot = new THREE.Color('#ff2f12');
  const wave = (i: number, r: number) => {
    const x = i / N,
      day = Math.pow(Math.max(0, Math.sin((x - 0.12) * Math.PI * 1.15)), 1.5),
      n = Math.sin(i * 0.9 + r * 2.1) * 0.5 + Math.sin(i * 0.37 + r * 5.3) * 0.8 + Math.sin(i * 2.3 + r) * 0.3;
    const spike = Math.exp(-Math.pow((i - 66) / 1.9, 2)) * (r > 2 ? 9 : 4);
    return Math.max(0.35, [1.6, 2.4, 2.2, 3, 3.6][r] * (0.55 + day) + n * [0.4, 0.25, 0.6, 0.7, 0.9][r] + spike);
  };
  for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) h.push(wave(i, r));
  g.add(m);
  m.frustumCulled = false;
  const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(D + 2.4, 16),
      new THREE.MeshBasicMaterial({ color: '#ffe7c4', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    ),
    edge = new THREE.Mesh(box(0.12, 0.12, D + 2.4, 0.04), new THREE.MeshBasicMaterial({ color: '#ffe7c4' })),
    post = new THREE.Mesh(box(0.14, 16, 0.14, 0.05), edge.material);
  pane.rotation.y = Math.PI / 2;
  pane.position.y = 8;
  post.position.set(0, 8, D / 2 + 1.2);
  const mark = new THREE.Group();
  mark.add(pane, edge, post);
  g.add(mark);
  /** up: how far they have risen, at: where in the day we stand, 0 to 1 */
  g.userData.step = (up, at, t) => {
    mark.position.x = (at - 0.5) * W;
    mark.visible = up > 0.5;
    for (let r = 0; r < R; r++)
      for (let i = 0; i < N; i++) {
        const k = r * N + i,
          x = i / N,
          y = Math.max(0.02, h[k] * Math.min(1, Math.max(0, up * 1.8 - x * 0.8)) * (1 + 0.03 * Math.sin(t * 2 + i * 0.4 + r))),
          past = x > at ? 1 : 0,
          near = Math.exp(-Math.pow((x - at) * 26, 2));
        O.position.set((x - 0.5) * W + dx / 2, y / 2, (r - (R - 1) / 2) * dz);
        O.scale.set(1, y, 1);
        O.rotation.set(0, 0, 0);
        O.updateMatrix();
        m.setMatrixAt(k, O.matrix);
        c.copy(pal[r]);
        if (Math.abs(i - 66) < 3.5 && r > 1) c.lerp(hot, 0.85);
        c.lerp(ink, past * 0.86).multiplyScalar(0.8 + near * 0.9);
        m.setColorAt(k, c);
      }
    m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
  };
  g.userData.step(0, 1, 0);
  return g;
}
