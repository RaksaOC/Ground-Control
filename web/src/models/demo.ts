/* The made-up server of the page, and what the page says about the app. */
import type { SoundName } from './sound.js';

export type AppRow = [picture: string, name: string, line: string, command: string, color: string];
/** One container of the demo, and where it stands on the map. */
export interface DemoBox {
  name: string;
  sub: string;
  col: string;
  x: number;
  y: number;
}

/** The film that plays on the Mac's screen: its length, what is said when, the keys that are typed and the sounds. */
export interface Film {
  len: number;
  lines: [at: number, text: string][];
  keys: [at: number, key: string][];
  cues: [at: number, cue: 'press' | 'open' | 'fixed' | 'back'][];
}
/** A sound of a step: seconds after the step arrives, which sound, and its value. */
export type StepCue = [after: number, sound: SoundName, value?: number];

/** The latest release, as far as the page reads GitHub's answer. */
export interface Release {
  tag_name: string;
  assets: { name: string; size: number; browser_download_url: string }[];
}
export type System = 'mac' | 'win' | 'linux';
