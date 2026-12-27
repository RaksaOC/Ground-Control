/* The sounds of the page. */

export type SoundName =
  | 'key'
  | 'whoosh'
  | 'slide'
  | 'slam'
  | 'thunk'
  | 'clang'
  | 'alarm'
  | 'plug'
  | 'fixed'
  | 'tick'
  | 'pop'
  | 'buzz'
  | 'lock'
  | 'stamp'
  | 'roll'
  | 'hover'
  | 'press'
  | 'ignite';
/** The light of the sky; the hum under everything follows it. */
export type Mood = 'dawn' | 'alarm' | 'night' | 'amber';

/** One voice: when it starts, its rise and length, how loud, where it stands, and how much of the room it gets. */
export interface Voice {
  at?: number;
  a?: number;
  len?: number;
  vol?: number;
  pan?: number;
  to?: number;
  wet?: number;
}
export interface Tone extends Voice {
  lp?: number;
  bend?: number;
}
/** A press of the recorded switch. */
export interface KeyPress {
  at?: number;
  rate: number;
  vol: number;
  pan: number;
}
