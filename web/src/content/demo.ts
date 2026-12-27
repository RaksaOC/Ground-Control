/* [picture, name, one line, what runs on the server, colour] */
import type { AppRow, DemoBox } from '../models/demo.js';
export const APPS: AppRow[] = [
  ['monitor', 'Monitor', 'Live numbers, a few seconds apart.', 'python3 -u -c "$AGENT"', '#ff5a1f'],
  ['timeline', 'Timeline', 'Everything that happened, in order.', 'sudo -n journalctl -k --since -31d -g "Out of memory"', '#ffb020'],
  ['ask', 'Ask', 'Ask in plain words. It can read, not change.', 'docker logs --timestamps --tail 120 redis', '#6cc4ff'],
  ['app', 'Apps', 'One place per compose folder.', 'docker compose ps', '#ff8f66'],
  ['map', 'Map', 'Who talks to whom.', 'docker ps -aq | xargs docker inspect', '#ffe7c4'],
  ['container', 'Containers', 'State, limits, folders, settings.', 'docker inspect --type container postgres', '#6cc4ff'],
  ['logs', 'Logs', 'Live, searchable, four at a time.', 'docker logs -f --timestamps --tail 300 shop', '#ffe7c4'],
  ['databases', 'Databases', 'Browse, query, back up every night.', 'docker exec shop-db pg_dump -Fc shop', '#ffb020'],
  ['terminal', 'Terminal', 'The real one, in tabs.', 'ssh -tt you@server', '#36d67c'],
  ['files', 'Files', 'Edit, upload, and undo a delete.', 'mv -- notes.md ~/.ground-control-trash/', '#6cc4ff'],
  ['services', 'Services', 'systemd, timers and cron.', 'systemctl list-units --type=service', '#ff8f66'],
  ['storage', 'Storage', 'What fills the disk, and when it is full.', 'docker system df', '#ffb020'],
  ['security', 'Security', 'Firewall, bans, open ports, sign-ins.', 'sudo -n ufw status', '#ff5a1f'],
];
const T = '#ff5a1f',
  A = '#ffb020',
  S = '#3f9fe8',
  C = '#ffe7c4',
  G = '#6f7880';
/* the made-up server of the demo: where each container stands, and what needs what */
type Row = [name: string, sub: string, col: string, x: number, y: number];
export const BOXES: DemoBox[] = (
  [
    ['notes', 'node 22', C, -1.5, 1.9],
    ['tasks', 'node 22', S, -1.5, 0.7],
    ['forms', 'node 22', A, -1.5, -0.5],
    ['grafana', 'grafana 12', T, -1.5, -1.9],
    ['search', 'go', S, -0.5, 1.7],
    ['shop', 'node 22', T, -0.5, 0.6],
    ['studio', 'node 22', C, -0.5, -0.5],
    ['wiki', 'php 8', A, -0.5, -1.6],
    ['shop-worker', 'node 22', T, 0.5, 0.75],
    ['mailer', 'python 3', S, 0.5, -0.4],
    ['blog', 'node 22', C, 0.5, -1.6],
    ['mongo', 'mongo 8', G, 1.5, 2.1],
    ['shop-db', 'postgres 17', T, 1.5, 1.05],
    ['redis', 'redis 8', A, 1.5, 0],
    ['minio', 'minio', C, 1.5, -1.05],
    ['postgres', 'postgres 17', S, 1.5, -2.1],
  ] as Row[]
).map(([name, sub, col, x, y]) => ({ name, sub, col, x, y }));
export const LINKS: [from: string, to: string][] = [
  ['shop', 'shop-db'],
  ['shop', 'redis'],
  ['shop', 'minio'],
  ['shop-worker', 'shop-db'],
  ['shop-worker', 'redis'],
  ['blog', 'postgres'],
  ['tasks', 'postgres'],
  ['tasks', 'search'],
  ['studio', 'postgres'],
  ['studio', 'minio'],
  ['studio', 'redis'],
  ['wiki', 'postgres'],
  ['forms', 'postgres'],
  ['forms', 'mailer'],
  ['mailer', 'redis'],
  ['notes', 'mongo'],
  ['notes', 'search'],
];
