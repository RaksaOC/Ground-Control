/* What happens in the film: something broke, it is fixed, a version goes back, a command, the day behind it. */
import type { Locator, Page } from 'playwright-core';
import type { Film } from './src/models/demo.js';
/** What the story can do: say a line, mark a sound, wait, move, press, type, take a test picture, open an app from the dock. */
export interface Story {
  p: Page;
  say(line: string): void;
  cue(sound: Film['cues'][number][1]): void;
  hold(seconds: number): Promise<void>;
  go(x: number, y: number, seconds?: number): Promise<void>;
  press(what: string | Locator, seconds?: number): Promise<void>;
  type(text: string): Promise<void>;
  pic(name: string): Promise<unknown>;
  dock(app: string, seconds: number): Promise<void>;
  W(app: string): string;
}
export default async ({ p, say, cue, hold, go, press, type, pic, dock, W }: Story) => {
  say('Something broke.');
  await hold(0.9);
  await press("text=redis isn't running", 0.8);
  cue('open');
  await hold(1.3);
  await pic('a');
  say('One press.');
  await press(W('fix') + ' .fx-r.first', 0.6);
  await hold(1.2);
  await go(690, 560, 0.7);
  await p
    .waitForFunction(() => document.querySelector('.win[data-app="fix"]')?.textContent.match(/Healthy/g)?.length! >= 3, null, {
      timeout: 60000,
      polling: 50,
    })
    .catch(() => {});
  cue('fixed');
  await hold(1.4);
  await pic('b');
  await press(W('fix') + ' .cap.c', 0.6);
  await hold(0.2);
  say('Go back a version.');
  await dock('apps', 0.7);
  await hold(0.8);
  await press(W('apps') + ' >> text=shop >> nth=0', 0.6);
  await hold(0.5);
  await press(W('apps') + ' >> text=Deploys', 0.5);
  await hold(0.9);
  await pic('c');
  await press(W('apps') + ' >> text=Go back to this >> nth=0', 0.6);
  await hold(0.9);
  await pic('d');
  await press(
    p
      .locator('.dlg button, dialog button, .modal button')
      .filter({ hasText: /go back|roll/i })
      .last(),
    0.6,
  );
  await hold(1);
  await pic('e');
  await hold(2.6);
  await pic('f');
  await press(
    p
      .locator('dialog[open] button, .dlg button')
      .filter({ hasText: /^Close$/ })
      .last(),
    0.5,
  );
  await hold(0.4);
  say('Or type it.');
  await dock('terminal', 0.7);
  await hold(0.7);
  await press(W('terminal') + ' .xterm', 0.5);
  await hold(0.2);
  await type('docker ps');
  await hold(0.15);
  await p.keyboard.press('Enter');
  cue('press');
  await hold(1.4);
  await pic('g');
  say('Watch it live.');
  await dock('monitor', 0.7);
  await hold(2.4);
  await pic('h');
  say('Look back at the day.');
  await dock('timeline', 0.6);
  await hold(0.9);
  await press(W('timeline') + ' >> text=redis stopped', 0.6);
  await hold(0.7);
  await pic('i');
  await press('text=See the desktop then', 0.5);
  cue('back');
  await hold(2.2);
  await pic('j');
};
