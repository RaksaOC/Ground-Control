/* The shapes of what stands on the stage. */
import type * as THREE from 'three';
import type { DemoBox } from './demo.js';

/** A part of the scene that carries its own data and handles. */
export type Model<T, O extends THREE.Object3D = THREE.Group> = O & { userData: T };
export type Place = [x: number, y: number, z: number, sx?: number, sy?: number, sz?: number];
export type Point = [x: number, y: number];
type Uniform<T> = { value: T };
export type Uniforms<T> = { [K in keyof T]: Uniform<T[K]> };

/* ---------- the Mac ---------- */
/** What is printed on a key: a letter, two signs, a word in a corner, or something special. */
export interface Legend {
  c?: string;
  small?: boolean;
  t?: string;
  b?: string;
  text?: string;
  l?: SignName;
  r?: SignName;
  led?: boolean;
  ic?: string;
  fn?: string;
  touch?: boolean;
  globe?: boolean;
  sign?: string;
  word?: string;
  end?: boolean;
  arrows?: boolean;
}
export type KeyRow = [width: number, legend: Legend][];
export type SignName =
  | 'tab'
  | 'shift'
  | 'caps'
  | 'ret'
  | 'del'
  | 'dim'
  | 'bright'
  | 'mission'
  | 'search'
  | 'mic'
  | 'moon'
  | 'rew'
  | 'play'
  | 'ff'
  | 'mute'
  | 'low'
  | 'loud';
export interface KeyCap {
  x: number;
  z: number;
  w: number;
  d: number;
  lg: Legend;
}
export type MacMaterials = Record<'alu' | 'pad' | 'glass', THREE.MeshPhysicalMaterial> &
  Record<'well' | 'key' | 'hinge' | 'lens' | 'port' | 'mirror' | 'cut' | 'feet', THREE.MeshStandardMaterial>;
export interface MacParts {
  well: THREE.Mesh;
  lid: THREE.Group;
  screen: THREE.Mesh;
  pad: THREE.Mesh;
  keys: THREE.InstancedMesh;
  caps: KeyCap[];
  padZ: number;
  padY: number;
  padW: number;
  padD: number;
  /** a key goes down by v, from 0 to 1 */
  setKey(i: number, v: number): void;
  /** which key is at a point of the keyboard, in the Mac's own cm */
  keyAt(x: number, z: number): number;
}
/** Two pictures the Mac's screen can fade between. */
export type ScreenUniforms = Uniforms<{ a: THREE.Texture; b: THREE.Texture; k: number; lum: number; dir: number }>;
/** A picture that says when it has arrived. */
export type Picture = THREE.Texture & { ready?: boolean };

/* ---------- the server and Docker's containers ---------- */
export interface ServerParts {
  lid: THREE.Group;
  fans: THREE.Group[];
  ring: THREE.Mesh;
  step(t: number, busy?: number, bad?: number): void;
}
export interface CargoParts {
  name: string;
  now?: string;
  say(name: string, sub: string): void;
  /** bad and off run from 0 to 1 */
  mood(bad?: number, off?: number, beat?: number): void;
}
export type Cargo = Model<CargoParts>;
/** A container on the map: its place there, and whether it was in view a moment ago. */
export interface MapParts extends CargoParts {
  i: number;
  b: DemoBox;
  home: THREE.Vector3;
  seed: number;
  was?: boolean;
}
export interface CradleParts {
  scan: THREE.Mesh;
}
/** up: how far they have risen, at: where in the day we stand, 0 to 1 */
export interface HillParts {
  step(up: number, at: number, t: number): void;
}

/* ---------- the sky, the words, the cables ---------- */
export type SkyUniforms = Uniforms<{
  t: number;
  asp: number;
  hy: number;
  power: number;
  blue: number;
  warp: number;
  flash: number;
  pix: number;
  ptr: THREE.Vector2;
  ring: THREE.Vector2;
  c: THREE.Vector3[];
}>;
export type WireUniforms = Uniforms<
  Record<'a' | 'b' | 'c' | 'd' | 'col' | 'hot', THREE.Vector3> & Record<'rad' | 'prog' | 't' | 'many' | 'fade' | 'dash' | 'run', number>
>;
export interface WireLook {
  rad?: number;
  col?: string;
  hot?: string;
  many?: number;
  run?: number;
}

export interface Pose {
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
}
/** One letter of a giant word: where it is, how fast it moves, where it goes. */
export interface Letter extends Pose {
  ch: string;
  row: number;
  gap?: undefined;
  m: THREE.Mesh;
  v: Pose;
  to: Pose;
  wait: number;
  near: number;
  /* its place in the row, then on the stage; set when the word is laid out */
  ax: number;
  bx: number;
  by: number;
  em: number;
}
export interface Gap {
  gap: true;
  ch: string;
  row: number;
  ax?: number;
  em?: number;
  bx?: number;
  by?: number;
}
/** How much of the stage a word may fill, and how high it stands. */
export interface WordSize {
  w?: number;
  h?: number;
  y?: number;
}
export type Entrance = 'rise' | 'drop' | 'flat' | 'slam' | 'left';
export type Billing = [text: string, size: WordSize, color: string, how: Entrance];
