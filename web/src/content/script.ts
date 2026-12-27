/* The script of the page: at each point of the scroll (one per section), the giant word and the command. */
import { span } from '../lib/math.js';
import type { Billing } from '../models/scene.js';
import { APPS } from './demo.js';

/* what is on the wire at each point: the words are the ones the app really runs */
export const CMD = (t: number) =>
  t < 1
    ? 'ssh -o BatchMode=yes -o ControlMaster=auto you@server'
    : t < 1.55
      ? 'ssh deploy@203.0.113.10'
      : t < 2
        ? 'python3 -u -c "$AGENT"'
        : t < 2.9
          ? 'docker ps -aq | xargs docker inspect'
          : t < 3.56
            ? 'docker inspect --type container redis'
            : t < 3.9
              ? 'docker start redis'
              : t < 4.9
                ? 'python3 -c "$PAST" ~/.ground-control/deploy.log'
                : t < 5.9
                  ? span(t, 5, 6) < 0.3
                    ? 'docker compose pull'
                    : span(t, 5, 6) < 0.55
                      ? 'docker compose up -d --wait --wait-timeout 300'
                      : span(t, 5, 6) < 0.75
                        ? 'cp -p "$old" compose.yaml && docker compose up -d --wait'
                        : 'echo "rolled back" >> ~/.ground-control/deploy.log'
                  : t < 7
                    ? APPS[appAt(t)][3]
                    : '';
export const WORD = (t: number): Billing | null =>
  t < 0.62
    ? ['GROUND/CONTROL', { h: 0.52, w: 0.86, y: 0.17 }, '#ffe7c4', 'rise']
    : t < 0.9
      ? null
      : t < 1.8
        ? ['SSH', { h: 0.62, w: 0.9 }, '#ffb020', 'rise']
        : t < 2.0
          ? null
          : t < 2.42
            ? ['OPEN', { h: 0.6 }, '#ffe7c4', 'drop']
            : t < 3.06
              ? null
              : t < 3.57
                ? ['DOWN', { h: 0.62 }, '#ff3b1f', 'slam']
                : t < 3.84
                  ? ['BACK UP', { h: 0.5 }, '#ffe7c4', 'flat']
                  : t < 4.02
                    ? null
                    : t < 4.84
                      ? ['REWIND', { h: 0.5, y: 0.12 }, '#6cc4ff', 'left']
                      : t < 5.02
                        ? null
                        : t < 5.56
                          ? ['DEPLOY', { h: 0.55, y: 0.08 }, '#ffe7c4', 'drop']
                          : t < 5.86
                            ? ['ROLL BACK', { h: 0.5, y: 0.08 }, '#ffb020', 'slam']
                            : t < 6.04
                              ? null
                              : t < 6.88
                                ? [APPS[appAt(t)][1].toUpperCase(), { h: 0.34, w: 0.94, y: 0.3 }, APPS[appAt(t)][4], 'flat']
                                : t < 9.42
                                  ? null
                                  : ['DOWNLOAD', { h: 0.34, w: 0.92, y: 0.31 }, '#fff3e0', 'rise'];
export const appAt = (t: number) => Math.min(APPS.length - 1, Math.floor(span(t, 6.06, 6.85) * APPS.length));
