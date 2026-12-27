/* A made-up server, for trying the app without one. It answers everything the real one would, and it reacts: stop a container and what
   depends on it gets sick. In a browser (the website's demo) it also stands in for the desktop app itself. Nothing here leaves the page. */
const GB = 2 ** 30,
  MB = 2 ** 20,
  T0 = Date.now(),
  DAY = 864e5,
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  range = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  hex = (n: number) => range(n, () => "0123456789abcdef"[(rnd() * 16) | 0]).join("");
import type { Bridge, BridgeEvents, DemoBridge } from "../../models/bridge.js";
import type { Container, LiveMessage, Tick } from "../../models/live.js";
import type { OpArgs, OpName, OpResult, JobName, FollowName, Unit, Jobs, Follows } from "../../models/ops.js";
import type { Moment, PastEvent, ActivityEntry, Forecast } from "../../models/record.js";
import type { ServerConfig } from "../../models/server.js";
import type { BackupOverview } from "../../models/settings.js";
/** A made-up container, with how much it uses at rest: processor % and bytes of memory. */
type DemoContainer = Container & { use: [number, number]; vols: number };
interface Shell {
  line: string;
  old: string[];
  i: number;
  prompt: string;
}
type Answers = { [K in OpName]?: (args: OpArgs<K>) => OpResult<K> | Promise<OpResult<K>> };
type Emit = <K extends keyof BridgeEvents>(kind: K, message: BridgeEvents[K]) => void;
export const DEMO: ServerConfig = {
  id: "demo",
  name: "Demo server",
  host: "demo",
  demo: true,
  can: {
    os: "Ubuntu 26.04 LTS",
    user: "demo",
    python: "3.14",
    docker: "1",
    talk: "1",
    compose: "2.40",
    sudo: "1",
    systemd: "1",
    ufw: "1",
    apt: "1",
    cron: "1",
    fail2ban: "1",
    at: 4e12,
  },
  proxy: { name: "traefik", net: "web", web: "web", secure: "websecure", resolver: "letsencrypt" },
};
const SITES = ["shop", "blog", "notes", "tasks", "studio", "portfolio", "wiki", "forms", "status"],
  APPS = [...SITES, "mailer", "search"],
  TAG = Object.fromEntries(APPS.map((n) => [n, range(9, () => hex(40))])),
  at = Object.fromEntries(APPS.map((n) => [n, 0]));
const img = (n: string) => `ghcr.io/demo/${n}:${TAG[n][at[n]]}`,
  ports = {};
const make = (
  name: string,
  image: string,
  o: { p?: string; s?: string | false; o?: string[]; v?: number; c?: number; m?: number } = {},
): DemoContainer => ({
  id: hex(12),
  name,
  image,
  state: "running",
  status: "Up 6 days (healthy)",
  project: o.p || name,
  service: name,
  dir: "/home/demo/apps/" + (o.p || name),
  rules: o.s ? [`Host(\`${o.s}.example.com\`)`] : [],
  ports: o.o || ["3000/tcp"],
  vols: o.v || 0,
  created: T0 / 1000 - 9e5,
  full: hex(64),
  use: [o.c ?? 1 + rnd() * 5, (o.m ?? 80 + rnd() * 220) * MB],
});
const C = [
  make("traefik", "traefik:v3.5", { o: ["0.0.0.0:443->443/tcp", "0.0.0.0:80->80/tcp"], c: 3, m: 96 }),
  ...APPS.map((n) => make(n, img(n), { s: SITES.includes(n) && n })),
  make("shop-worker", img("shop"), { p: "shop", c: 9 }),
  make("shop-db", "postgres:17", { p: "shop", o: ["5432/tcp"], v: 1, m: 410 }),
  make("postgres", "postgres:17", { p: "data", o: ["5432/tcp"], v: 1, m: 720, c: 6 }),
  make("redis", "redis:8", { p: "data", o: ["6379/tcp"], v: 1, m: 60 }),
  make("minio", "minio/minio:latest", { p: "data", o: ["9000/tcp"], v: 1, m: 260 }),
  make("mongo", "mongo:8", { p: "notes", o: ["27017/tcp"], v: 1, m: 540 }),
  make("grafana", "grafana/grafana:12.1", { s: "stats", v: 1 }),
  make("prometheus", "prom/prometheus:v3.5", { p: "grafana", v: 1, m: 380 }),
  make("old-site", "nginx:1.27", { m: 10 }),
];
const NEEDS: [string, string, string][] = [
  ["shop", "shop-db", "DATABASE_URL"],
  ["shop", "redis", "REDIS_URL"],
  ["shop", "minio", "S3_ENDPOINT"],
  ["shop-worker", "shop-db", "DATABASE_URL"],
  ["shop-worker", "redis", "REDIS_URL"],
  ["blog", "postgres", "DATABASE_URL"],
  ["tasks", "postgres", "DATABASE_URL"],
  ["tasks", "search", "SEARCH_HOST"],
  ["studio", "postgres", "DATABASE_URL"],
  ["studio", "minio", "S3_ENDPOINT"],
  ["studio", "redis", "REDIS_URL"],
  ["wiki", "postgres", "DATABASE_URL"],
  ["forms", "postgres", "DATABASE_URL"],
  ["forms", "mailer", "MAIL_HOST"],
  ["mailer", "redis", "QUEUE_URL"],
  ["notes", "mongo", "MONGO_URL"],
  ["notes", "search", "SEARCH_HOST"],
  ["grafana", "prometheus", "PROMETHEUS_URL"],
];
const get = (n: string | Uint8Array<ArrayBufferLike> | undefined) => C.find((c) => c.name === n || c.id === n || c.dir === n),
  SICK = ["mailer", "shop-worker"];
Object.assign(get("old-site")!, { state: "exited", status: "Exited (0) 9 days ago" });
Object.assign(get("redis")!, { state: "exited", status: "Exited (137) 12 minutes ago" });
for (const n of SICK) get(n)!.status = "Up 6 days (unhealthy)";

let fire: Emit = () => {},
  clock = 0,
  n = 0,
  timers: ReturnType<typeof setTimeout>[] = [];
const send = () => fire("live", { t: "ctr", list: C.map(({ use, ...c }) => ({ ...c })) }),
  later = (ms: number, f: () => void) => {
    const t = setTimeout(f, ms);
    timers.push(t);
  };
const wave = (i: number, a: number, b: number, k: number, o = 0) =>
  a + b * Math.sin(i / k + o) + b * 0.35 * Math.sin(i / (k * 0.37) + o * 3);
const tick = (i: number, when: number): Tick & { t: "tick" } => {
  const run = C.filter((c) => c.state === "running");
  return {
    t: "tick",
    at: when / 1000,
    cpu: Math.max(2, wave(i, 31, 11, 9)),
    cores: range(8, (c) => Math.max(1, wave(i, 30, 18, 4 + c, c))),
    io: 1.2,
    steal: 0.3,
    load: [1.42, 1.31, 1.18],
    mem: { total: 16 * GB, avail: wave(i, 6.2, 0.7, 17) * GB, cache: 4 * GB, swapTotal: 4 * GB, swapFree: 3.4 * GB },
    disk: { total: 240 * GB, used: 149 * GB, avail: 79 * GB },
    net: [Math.abs(wave(i, 1.9, 1.2, 5)) * MB, Math.abs(wave(i, 3.1, 1.8, 6)) * MB],
    rw: [Math.abs(wave(i, 2.2, 2, 7)) * MB, Math.abs(wave(i, 3.4, 2.4, 5)) * MB],
    up: 52 * 86400 + i * 3,
    ctr: Object.fromEntries(
      run.map((c, k) => [
        c.id,
        [Math.max(0.1, wave(i, c.use[0], c.use[0] * 0.6, 3 + (k % 5), k)), Math.round(c.use[1] * (1 + 0.04 * Math.sin(i / 9 + k)))],
      ]),
    ),
  };
};
/* What hangs off a container notices when it goes away, and gets better when it's back. */
const ripple = (name: string, up: boolean) =>
  later(up ? 2600 : 1800, () => {
    for (const [a, b] of NEEDS)
      if (b === name) {
        const c = get(a);
        if (c!.state === "running") c!.status = up ? "Up 6 days (healthy)" : "Up 6 days (unhealthy)";
      }
    send();
  });
const act = (c: DemoContainer, a: string) => {
  const stop = ["stop", "kill", "pause"].includes(a);
  if (a === "rm") C.splice(C.indexOf(c), 1);
  else
    Object.assign(
      c,
      a === "pause"
        ? { state: "paused", status: "Up 6 days (Paused)" }
        : stop
          ? { state: "exited", status: "Exited (0) 1 second ago" }
          : { state: "running", status: "Up 1 second (health: starting)" },
    );
  LOG.unshift({ t: Date.now() / 1000, kind: "you", op: "container.act", what: `id: ${c.name}  act: ${a}`, ok: true });
  send();
  if (!stop && a !== "rm")
    later(1600, () => {
      c.status = "Up 2 seconds (healthy)";
      send();
    });
  ripple(c.name, !stop && a !== "rm");
};

const now = T0 / 1000,
  LOG: PastEvent[] = [
    { t: now - 730, kind: "bad", who: "redis", title: "redis stopped", why: "It ran out of memory." },
    { t: now - 690, kind: "bad", who: "mailer", title: "mailer became unhealthy" },
    { t: now - 9200, kind: "deploy", who: "shop", title: "shop deployed " + TAG.shop[0].slice(0, 7) },
    { t: now - 20100, kind: "you", op: "container.act", what: "id: blog  act: restart", ok: true },
    { t: now - 31000, kind: "ok", who: "blog", title: "blog started" },
    { t: now - 47000, kind: "bad", who: "forms", title: "Deploy of forms failed", why: "did not become healthy, rolled back" },
    { t: now - 61000, kind: "deploy", who: "studio", title: "studio deployed " + TAG.studio[0].slice(0, 7) },
    { t: now - 79000, kind: "deploy", who: "tasks", title: "tasks deployed " + TAG.tasks[0].slice(0, 7) },
  ];
const compose = (n: string) =>
  `# ${n}: made with Ground Control.\nname: ${n}\nservices:\n  ${n}:\n    image: ${img(n) || n}\n    container_name: ${n}\n    restart: unless-stopped\n    init: true\n    mem_limit: 512m\n    env_file:\n    - .env\n    networks:\n    - web\n    labels:\n    - traefik.enable=true\n    - traefik.http.routers.${n}.rule=Host(\`${n}.example.com\`)\n    - traefik.http.routers.${n}.tls.certresolver=letsencrypt\nnetworks:\n  web:\n    external: true\n`;
const FS: Record<string, string[]> = {
    "/": ["etc/", "home/", "opt/", "srv/", "var/"],
    "/home": ["demo/"],
    "/home/demo": ["apps/", "backups/", "scripts/", ".bashrc", ".profile", "notes.md", "todo.txt"],
    "/home/demo/apps": [...APPS, "data", "grafana", "traefik"].map((x) => x + "/"),
    "/home/demo/scripts": ["backup.sh", "warm-cache.sh"],
    "/home/demo/backups": ["shop-2026-12-24.dump", "shop-2026-12-25.dump"],
    "/etc": ["hosts", "hostname", "os-release", "ssh/"],
    "/var": ["log/", "lib/"],
  },
  EDIT: Record<string, string> = {};
const dir = (p: string) => FS[p] || (p.startsWith("/home/demo/apps/") ? ["compose.yaml", ".env", "data/"] : []),
  file = (p: string) =>
    EDIT[p] ??
    (/compose\.yaml$/.test(p)
      ? compose(p.split("/").at(-2)!)
      : /\.env$/.test(p)
        ? "NODE_ENV=production\nPORT=3000\nSESSION_SECRET=not-a-real-one\nDATABASE_URL=postgres://demo:demo@postgres:5432/demo\n"
        : /\.sh$/.test(p)
          ? "#!/bin/bash\n# Every night at 3\nset -e\ndocker exec postgres pg_dumpall -U postgres | gzip > ~/backups/all.sql.gz\n"
          : /hostname$/.test(p)
            ? "demo\n"
            : "# Notes\n\n- This server is made up. Break anything you like.\n- Start with the red one.\n");
const PEOPLE = ["Ana", "Ben", "Chloe", "Dev", "Emi", "Femi", "Gus", "Hana"],
  MSG = [
    "Fix the cart total on phones",
    "Faster product page",
    "Add gift cards",
    "Clearer error when a card is refused",
    "Update dependencies",
    "Dark mode for receipts",
    "Search by colour",
    "Smaller pictures",
    "First version of wish lists",
  ];
const unit = (u: string, d: string, a = "active", x: Partial<Unit> = {}): Unit => ({
  load: "loaded",
  locked: false,
  unit: u,
  active: a,
  sub: a === "active" ? "running" : a === "failed" ? "failed" : "dead",
  boot: "enabled",
  description: d,
  ...x,
});
const OP: Answers = {
  "container.act": ({ id, act: a }) => {
    act(get(id)!, a);
    return "";
  },
  "container.inspect": ({ id }) => {
    const c = get(id),
      dead = c!.state !== "running";
    return {
      Config: { Image: c!.image, Env: ["NODE_ENV=production", "PORT=3000", "TZ=UTC"] },
      State: {
        StartedAt: new Date(T0 - 6 * DAY).toISOString(),
        FinishedAt: new Date(T0 - 73e4).toISOString(),
        ExitCode: dead ? 137 : 0,
        OOMKilled: c!.name === "redis" && dead,
        Error: "",
        Health: dead
          ? null
          : {
              FailingStreak: /unhealthy/.test(c!.status) ? 24 : 0,
              Log: [{ ExitCode: /unhealthy/.test(c!.status) ? 1 : 0, Output: "connect ECONNREFUSED redis:6379" }],
            },
      },
      RestartCount: 0,
      HostConfig: { RestartPolicy: { Name: "unless-stopped" }, Memory: 512 * MB },
      Path: "node",
      Args: ["server.js"],
      NetworkSettings: { Networks: { web: { IPAddress: "172.20.0." + (5 + C.indexOf(c!)) } } },
      Mounts: c!.vols ? [{ Destination: "/data", Name: c!.name + "-data", RW: true }] : [],
    };
  },
  "ctr.tail": ({ id }) =>
    id === "redis"
      ? "Background saving started\nCan't save in background: fork: Cannot allocate memory\nKilled"
      : /unhealthy/.test(get(id)?.status!)
        ? "error: connect ECONNREFUSED redis:6379\nretrying in 5 s\nerror: connect ECONNREFUSED redis:6379"
        : "ready",
  "app.list": () => ({
    deploy: "own",
    apps: APPS.map((n) => ({
      name: n,
      dir: "/home/demo/apps/" + n,
      image: img(n),
      prev: `ghcr.io/demo/${n}:${TAG[n][at[n] + 1]}`,
      paused: false,
      last: ["2026-12-26 14:05:10", "deployed " + TAG[n][at[n]].slice(0, 7)],
    })),
  }),
  "app.pause": () => "",
  "app.history": ({ name }) =>
    LOG.filter((e) => e.who === name && e.kind === "deploy").map(
      (e) => new Date(e.t * 1000).toISOString().slice(0, 19).replace("T", " ") + ` ${name}: deployed ` + TAG[name][at[name]],
    ),
  "app.versions": ({ image }) => {
    const n = image.split("/").pop()!;
    return (TAG[n] || []).slice(0, 4).map((t, i) => [t, i * 2 + 1 + " days ago", 180 + i * 3 + "MB"]);
  },
  "app.save": ({ dir: d, file: f, text }) => {
    EDIT[d + "/" + f] = text;
    return "saved";
  },
  "app.preview": (a) => compose(a.name),
  "app.create": (a) => {
    APPS.push(a.name);
    TAG[a.name] = range(9, () => hex(40));
    at[a.name] = 0;
    const c = make(a.name, a.image, { s: a.host && a.name });
    c.state = "exited";
    c.status = "Created";
    C.push(c);
    send();
    return c.dir;
  },
  "app.errors": () => 0,
  "map.read": () => NEEDS,
  "store.kinds": () => ({ "Docker images": 31 * GB, "database and app data": 22 * GB }),
  "rec.status": () => ["on", "184320"],
  "rec.on": () => "on",
  "rec.off": () => "off",
  "rec.since": () => "",
  "files.list": ({ path: p }) => {
    p = p === "~" ? "/home/demo" : p;
    const l = dir(p);
    return {
      path: p,
      total: l.length,
      list: l.map((x, i) => ({
        n: x.replace(/\/$/, ""),
        k: x.endsWith("/") ? "dir" : "file",
        s: x.endsWith("/") ? 4096 : 420 + i * 733,
        m: now - i * 86400 * 2,
        p: x.endsWith("/") ? "drwxr-xr-x" : "-rw-r--r--",
        o: x.endsWith("/") ? "755" : "644",
        u: "demo",
        g: "demo",
      })),
    };
  },
  "files.read": ({ path: p }) => {
    if (/\/(docker-compose\.ya?ml|compose\.yml)$/.test(p)) throw new Error("That isn't a file.");
    return { text: file(p) };
  },
  "files.write": ({ path: p, text }) => {
    EDIT[p] = text;
    return "saved";
  },
  "files.size": () => 48 * MB,
  "files.trashInfo": () => 0,
  "pg.dbs": ({ c }) =>
    c === "shop-db"
      ? [
          ["shop", 184 * MB],
          ["postgres", 7 * MB],
        ]
      : [
          ["blog", 41 * MB],
          ["forms", 12 * MB],
          ["studio", 96 * MB],
          ["tasks", 63 * MB],
          ["wiki", 28 * MB],
          ["postgres", 7 * MB],
        ],
  "pg.tables": () => [
    ["public", "customers", 9 * MB, 4210, "r"],
    ["public", "orders", 71 * MB, 38120, "r"],
    ["public", "products", 3 * MB, 640, "r"],
    ["public", "reviews", 12 * MB, 9034, "r"],
    ["public", "top_sellers", 0, 0, "v"],
  ],
  "pg.columns": () => [
    ["id", "bigint", "no", ""],
    ["name", "text", "no", ""],
    ["email", "text", "yes", ""],
    ["created_at", "timestamptz", "no", "now()"],
  ],
  "pg.rows": ({ table, offset }) =>
    offset
      ? [["id"]]
      : table === "orders"
        ? [
            ["id", "customer", "total", "status", "created_at"],
            ...range(60, (i) => [
              String(38120 - i),
              PEOPLE[i % 8],
              (12 + ((i * 37) % 160)).toFixed(2),
              ["paid", "sent", "paid", "refunded"][i % 4],
              new Date(T0 - i * 41e5).toISOString().slice(0, 16).replace("T", " "),
            ]),
          ]
        : [
            ["id", "name", "email", "created_at"],
            ...range(40, (i) => [
              String(i + 1),
              PEOPLE[i % 8],
              PEOPLE[i % 8].toLowerCase() + i + "@example.com",
              "2026-0" + (1 + (i % 9)) + "-14 09:20",
            ]),
          ],
  "pg.query": () => ({
    rows: [
      ["status", "orders", "total"],
      ["paid", "31204", "1802311.50"],
      ["sent", "5871", "331870.20"],
      ["refunded", "1045", "58202.00"],
    ],
    more: false,
    ms: 18,
  }),
  "pg.write": () => ({ rows: [], more: false, ms: 9 }),
  "mongo.dbs": () => [["notes", 58 * MB]],
  "mongo.tables": () => [
    ["notes", 8120],
    ["users", 312],
  ],
  "mongo.rows": () =>
    range(12, (i) => ({ _id: hex(24), title: ["Groceries", "Ideas", "Trip"][i % 3], by: PEOPLE[i % 8], pinned: i % 4 === 0 })),
  "redis.keys": () => ["cart:41", "cart:42", "queue:mail", "session:9f2", "session:a71"],
  "redis.info": () => "used_memory_human:2.41M\nconnected_clients:7",
  "redis.get": ({ key }) => ({ type: "string", ttl: key.startsWith("session") ? 3600 : -1, value: '{"items":3,"total":84.5}' }),
  "units.list": ({ type }) =>
    (type === "timer"
      ? [
          ["apt-daily.timer", "Daily apt download"],
          ["certbot.timer", "Renew certificates"],
          ["logrotate.timer", "Rotate logs"],
          ["fstrim.timer", "Tidy the disk weekly"],
        ]
      : [
          ["docker.service", "Docker"],
          ["ssh.service", "Secure Shell", "active", { locked: true }],
          ["cron.service", "Scheduled jobs"],
          ["fail2ban.service", "Bans repeated failed sign-ins"],
          ["ufw.service", "Firewall"],
          ["unattended-upgrades.service", "Security updates by themselves"],
          ["systemd-resolved.service", "Name lookups", "active", { locked: true }],
          ["rsyslog.service", "System log"],
          ["snapd.service", "Snap", "inactive"],
          ["multipathd.service", "Multipath disks", "inactive"],
        ]
    ).map((a) => unit(...(a as Parameters<typeof unit>))),
  "units.act": () => "",
  "units.status": ({ unit: u }) =>
    `● ${u}\n     Loaded: loaded (/usr/lib/systemd/system/${u}; enabled)\n     Active: active (running) since Thu 2026-11-05 04:12:33 UTC; 7 weeks ago\n   Main PID: 812\n      Tasks: 14\n     Memory: 48.2M`,
  "cron.read": () => ({
    mine: "# Every night at 3\n0 3 * * * ~/scripts/backup.sh\n*/10 * * * * ~/scripts/warm-cache.sh\n",
    system: "17 * * * * root run-parts /etc/cron.hourly\n",
  }),
  "cron.write": () => "",
  "store.docker": () => ({
    images: [...C.map((c) => c.image), "node:22", "python:3.13", "ghcr.io/demo/shop:old"]
      .filter((x, i, l) => l.indexOf(x) === i)
      .map((x, i) => ({
        id: hex(12),
        name: x.replace(/:([0-9a-f]{7})[0-9a-f]{33}$/, ":$1"),
        size: 90 + ((i * 71) % 480) + "MB",
        age: 1 + i * 2 + " days ago",
        used: C.filter((c) => c.image === x).map((c) => ({ name: c.name, running: c.state === "running" })),
      })),
    volumes: C.filter((c) => c.vols)
      .map((c) => ({ name: c.name + "-data", used: [c.name] }))
      .concat({ name: "old-site-data", used: [] }),
    cache: "4.1GB",
  }),
  "store.sizes": () => C.filter((c) => c.vols).map((c, i) => [c.name + "-data", 0.4 + i * 1.7 + "GB"]),
  "store.junk": () => [310 * MB, 220 * MB, 1.4 * GB],
  "store.df": () => [["/dev/sda1", "ext4", 240 * GB, 149 * GB, 79 * GB, "/"]],
  "store.du": ({ path: p }) => {
    const d: [string, number][] =
        p === "/"
          ? [
              ["var", 88],
              ["home", 34],
              ["usr", 14],
              ["opt", 9],
              ["srv", 3],
            ]
          : [
              ["lib", 40],
              ["data", 21],
              ["cache", 9],
              ["log", 4],
            ],
      k = p === "/" ? 1 : 0.4;
    return [[149 * GB * k, p], ...d.map(([n, g]): [number, string] => [g * GB * k, (p === "/" ? "" : p) + "/" + n])];
  },
  "image.rm": () => "",
  "volume.rm": () => "",
  "sec.read": () => ({
    on: true,
    rules: [
      { n: 1, to: "OpenSSH", from: "Anywhere", act: "ALLOW" },
      { n: 2, to: "80/tcp", from: "Anywhere", act: "ALLOW" },
      { n: 3, to: "443/tcp", from: "Anywhere", act: "ALLOW" },
    ],
    jails: [{ name: "sshd", now: 2, total: 1204, ips: ["203.0.113.9", "198.51.100.24"] }],
    ports: [
      { at: "0.0.0.0:22", by: "sshd", proto: "tcp" },
      { at: "0.0.0.0:80", by: "traefik", proto: "tcp" },
      { at: "0.0.0.0:443", by: "traefik", proto: "tcp" },
    ],
    sshd: { passwordauthentication: "no", permitrootlogin: "no", pubkeyauthentication: "yes" },
    failed: 38,
    logins: ["demo  pts/0  203.0.113.50"],
  }),
  "sec.updates": () => [
    { name: "openssl", from: "3.5.1", to: "3.5.2", safe: true },
    { name: "curl", from: "8.14.1", to: "8.15.0", safe: false },
  ],
  "sites.check": async ({ host }) => {
    await wait(200 + rnd() * 500);
    return { host, code: 200, ms: Math.round(90 + rnd() * 260), until: T0 + 61 * DAY, trusted: true, issuer: "Let's Encrypt" };
  },
  "gh.repos": () =>
    APPS.slice(0, 9).map((n, i) => ({
      nameWithOwner: "demo/" + n,
      description: "The " + n,
      pushedAt: new Date(T0 - i * 7e6).toISOString(),
    })),
  "gh.look": () => ({ private: false, dockerfile: "Dockerfile", port: 3000, branch: "main", builds: true }),
  "gh.head": () => hex(40),
  "gh.addBuild": () => ({ sha: hex(40) }),
  "gh.commits": ({ repo }) => {
    const n = repo.split("/")[1];
    return (TAG[n] || []).map((sha, i) => ({
      sha,
      msg: MSG[(i + n.length) % 9],
      by: PEOPLE[i % 8],
      at: T0 - 9e6 - i * 6.1e7,
      build: i === 4 ? "bad" : "ok",
      url: "https://example.com",
    }));
  },
  "gh.compare": () => ({
    ahead: 2,
    behind: 0,
    url: "https://example.com",
    commits: [
      ["e41f09c", MSG[0]],
      ["7be2210", MSG[1]],
    ],
    files: [
      {
        n: "src/cart.js",
        a: 12,
        d: 5,
        s: "modified",
        p: "@@ -18,7 +18,9 @@\n export function total(items) {\n-  return items.reduce((s, i) => s + i.price, 0);\n+  const sum = items.reduce((s, i) => s + i.price * i.count, 0);\n+  return Math.round(sum * 100) / 100;\n }",
      },
      { n: "src/cart.css", a: 3, d: 1, s: "modified", p: "" },
    ],
  }),
};
const LINES = [
    "GET / 200 12ms",
    "GET /api/items 200 31ms",
    "GET /assets/app.css 200 2ms",
    "POST /api/session 201 44ms",
    "GET /api/items/42 200 18ms",
    "GET /favicon.ico 304 1ms",
  ],
  stamp = (t = Date.now()) => new Date(t).toISOString();
const says = (c: string, i: number, t?: number) =>
  `${stamp(t)} ${/unhealthy/.test(get(c)?.status!) && i % 3 === 0 ? "error: connect ECONNREFUSED redis:6379" : i % 23 === 7 ? "warn: slow query (412 ms)" : LINES[(i * 7 + (i >> 2)) % 6]}\n`;

/* ---------- a small shell ---------- */
const PROMPT = "\x1b[1;32mdemo@demo\x1b[0m:\x1b[1;34m~\x1b[0m$ ";
/** A made-up shell: the line being typed, the lines before it and which of those is shown. */
interface DemoShell {
  line: string;
  old: string[];
  i: number;
  prompt: string;
}
/** The open shells, and the timers of the logs being followed. */
const shells = new Map<string, DemoShell | ReturnType<typeof setInterval>>();
const CMD: Record<string, (a: string[] | [string, Uint8Array<ArrayBufferLike>]) => string | null> = {
  help: () =>
    "This server is made up, but these work:\nls, cat, docker ps, docker logs NAME, docker stop|start|restart NAME, uptime, free, df, whoami, uname, clear",
  ls: (a) =>
    dir(a[0] ? "/home/demo/" + a[0].replace(/^~?\/?|\/$/g, "") : "/home/demo")
      .filter((x) => x[0] !== ".")
      .map((x) => (x.endsWith("/") ? `\x1b[1;34m${x.slice(0, -1)}\x1b[0m` : x))
      .join("  "),
  cat: (a) => file(a[0] || ""),
  pwd: () => "/home/demo",
  whoami: () => "demo",
  hostname: () => "demo",
  uname: () => "Linux demo 6.17.0-9-generic x86_64 GNU/Linux",
  uptime: () => " 09:41:07 up 52 days,  4:18,  1 user,  load average: 1.42, 1.31, 1.18",
  free: () =>
    "               total        used        free      shared  buff/cache   available\nMem:            15Gi       9.1Gi       1.9Gi       212Mi       4.0Gi       6.2Gi\nSwap:          4.0Gi       614Mi       3.4Gi",
  df: () => "Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda1       240G  149G   79G  66% /",
  echo: (a) => a.join(" "),
  sudo: () => "Nice try.",
  exit: () => null,
  docker: ([v, ...a]) => {
    const c = get(a.at(-1));
    if (v === "ps")
      return (
        "NAMES".padEnd(16) +
        "STATUS".padEnd(32) +
        "IMAGE\n" +
        C.filter((x) => x.state === "running" || a.includes("-a"))
          .map((x) => x.name.padEnd(16) + x.status.padEnd(32) + x.image.slice(0, 34))
          .join("\n")
      );
    if (v === "logs" && c)
      return range(12, (i) => says(c.name, i, Date.now() - (12 - i) * 900))
        .join("")
        .trimEnd();
    if (["stop", "start", "restart"].includes(v) && c) {
      act(c, v);
      return c.name;
    }
    return a.length && !c ? "Error response from daemon: No such container: " + a.at(-1) : "Try: docker ps";
  },
};
function type(id: string, d: string) {
  const s = shells.get(id) as DemoShell | undefined;
  if (!s) return;
  const out = (x: string) => fire("term", { id, d: x });
  for (const ch of d.replace(/\x1b\[([ABCD])/g, (_, k) => (({ A: "\x01", B: "\x02" }) as Record<string, string>)[k] || "")) {
    if (ch === "\r") {
      out("\r\n");
      const [c, ...a] = s.line.trim().split(/\s+/);
      if (c) s.old.unshift(s.line);
      s.i = -1;
      s.line = "";
      if (c === "clear") out("\x1b[2J\x1b[H");
      else if (c) {
        const r = CMD[c] ? CMD[c](a) : c + ": command not found. Try: help";
        if (r === null) {
          shells.delete(id);
          return fire("term", { id, end: true, code: 0 });
        }
        if (r) out(r.trimEnd().replace(/\n/g, "\r\n") + "\r\n");
      }
      out(s.prompt);
    } else if (ch === "\x7f") {
      if (s.line) {
        s.line = s.line.slice(0, -1);
        out("\b \b");
      }
    } else if (ch === "\x15" || ch === "\x03") {
      s.line = "";
      out(ch === "\x03" ? "^C\r\n" + s.prompt : "\r\x1b[K" + s.prompt);
    } else if (ch === "\x01" || ch === "\x02") {
      s.i = Math.max(-1, Math.min(s.old.length - 1, s.i + (ch === "\x01" ? 1 : -1)));
      s.line = s.old[s.i] || "";
      out("\r\x1b[K" + s.prompt + s.line);
    } else if (ch >= " ") {
      s.line += ch;
      out(ch);
    }
  }
}

/* ---------- the same calls the desktop app answers ---------- */
const past = (t: number): Moment => ({
  at: t,
  v: [
    Math.max(2, wave(t / 300, 34, 14, 9)),
    wave(t / 300, 58, 5, 17),
    (149 - ((T0 / 1000 - t) / 86400) * 0.9) * GB,
    (79 + ((T0 / 1000 - t) / 86400) * 0.9) * GB,
    1.3,
    15,
    2 * MB,
    3 * MB,
    2 * MB,
    3 * MB,
    16 * GB,
    4 * GB,
  ],
  c: Object.fromEntries(
    C.map((c) => [
      c.name,
      [
        c.name === "old-site" ? "x" : t > now - 730 && c.name === "redis" ? "x" : t > now - 690 && SICK.includes(c.name) ? "u" : "r",
        c.use[0],
        Math.round(c.use[1] / MB),
      ],
    ]),
  ),
});
let list: LiveMessage[] = [];
const live = {
  op: async (name, a) => {
    await wait(60 + rnd() * 160);
    if (!OP[name]) throw new Error("The demo can't do that.");
    return OP[name](a || {});
  },
  job: async (name: JobName, args: object) => {
    const a = args as Jobs["app.deploy"] & Jobs["app.compose"];
    const id = "j" + ++n,
      say = (d: string) => fire("job", { id, d: d + "\n" }),
      end = () => fire("job", { id, end: true, code: 0 }),
      L = C.filter((c) => c.dir === a.dir);
    let l = ["Working…"];
    if (name === "app.deploy")
      l = [
        ` ${a.name} Pulling`,
        ` ${a.name} Pulled`,
        ` Container ${a.name}  Recreate`,
        ` Container ${a.name}  Started`,
        ` Container ${a.name}  Healthy`,
        "deployed " + a.sha,
      ];
    else if (name === "app.compose")
      l = L.flatMap((c) => [
        ` Container ${c.name}  ${a.act === "stop" ? "Stopping" : "Starting"}`,
        ` Container ${c.name}  ${a.act === "stop" ? "Stopped" : "Healthy"}`,
      ]);
    else if (name === "clean") l = ["Unused images", "Total reclaimed space: 3.2GB"];
    l.forEach((x, i) => later(200 + i * 420, () => say(x)));
    later(260 + l.length * 420, () => {
      if (name === "app.compose") L.forEach((c) => act(c, a.act === "stop" ? "stop" : "restart"));
      if (name === "app.deploy") {
        at[a.name] = Math.max(0, TAG[a.name].indexOf(a.sha));
        const c = get(a.name);
        c!.image = img(a.name);
        LOG.unshift({ t: Date.now() / 1000, kind: "deploy", who: a.name, title: a.name + " deployed " + a.sha.slice(0, 7) });
        act(c!, "restart");
      }
      end();
    });
    return id;
  },
  follow: async (kind: FollowName, args: object) => {
    const a = args as Partial<Follows["container"] & Follows["unit"]>;
    const id = "f" + ++n,
      c = a.id || a.unit || "web";
    later(80, () => fire("follow", { id, d: range(80, (i) => says(c, i, Date.now() - (80 - i) * 1400)).join("") }));
    let i = 80;
    shells.set(
      id,
      setInterval(() => fire("follow", { id, d: says(c, i++) }), 1300),
    );
    return id;
  },
  unfollow: async (id) => {
    clearInterval(shells.get(id) as number);
    shells.delete(id);
  },
  term: async ({ container } = {}) => {
    const id = "t" + ++n,
      s: DemoShell = { line: "", old: [], i: -1, prompt: container ? `root@${container}:/# ` : PROMPT };
    shells.set(id, s);
    later(60, () =>
      fire("term", {
        id,
        d: container ? s.prompt : "Welcome to Ubuntu 26.04 LTS. This server is made up; type help to see what works.\r\n\r\n" + PROMPT,
      }),
    );
    return id;
  },
  termWrite: type,
  termSize() {},
  termKill: (id) => shells.delete(id),
  upload: async () => {
    throw new Error("The demo has nowhere to put files.");
  },
  download: async () => {
    throw new Error("The demo has nothing to download.");
  },
  retry: async () => {},
  sync: async () => {},
  connect: null,
  watch: (o) => {
    if (typeof o.procs === "boolean") live.procs = o.procs;
    if (live.procs) procs();
  },
  activity: async () => LOG.filter((e) => e.kind === "you").map((e) => ({ ...e, t: e.t * 1000 }) as ActivityEntry),
  replay: async () => list,
  range: async (a, b) => ({
    pts: range(300, (i) => {
      const t = a + (i * (b - a)) / 299,
        v = past(t).v;
      return [t, v[0], v[1], v[2], v[3]];
    }),
    step: (b - a) / 299,
    first: now - 31 * 86400,
  }),
  frame: async (t) => ({ ...past(t), hist: range(120, (i) => past(t - (120 - i) * 60)) }),
  events: async (a, b) => LOG.filter((e) => e.t >= a && e.t <= b).sort((x, y) => x.t - y.t),
  forecast: async () => ({ left: 86, day: 0.9 * GB, by: "Docker images" }),
  ask: async (id, q) => {
    for (const s of ["Looking at the containers", "Reading redis's last lines"]) {
      fire("ask", { id, step: s });
      await wait(700);
    }
    return {
      text:
        get("redis")?.state === "running"
          ? "Everything looks fine now. **redis** is back, and mailer and shop-worker recovered with it."
          : "**redis** ran out of memory about 12 minutes ago and nobody started it again.\n\nTwo things need it: **mailer** and **shop-worker**. That's why they are unhealthy. Start redis and they recover by themselves.",
      do: [],
    };
  },
  askStop: async () => {},
  have: async () => ({ claude: true, gh: true }),
  backups: async () => ({
    at: "02:00",
    keep: 7,
    dir: "~/Ground Control Backups",
    busy: null,
    items: [
      {
        server: "demo",
        c: "shop-db",
        db: "shop",
        kind: "pg",
        at: T0 - 7 * 36e5,
        tables: 14,
        files: [{ f: "2026-12-26 020000.dump", size: 21 * MB, at: T0 - 7 * 36e5 }],
      },
    ],
  }),
  backupNow: async () => {
    await wait(1500);
  },
  backupTest: async () => 14,
  backupRestore: async () => {
    await wait(1200);
  },
  backupFolder: async () => null,
  setup: { look: async () => DEMO.can!, again: async () => DEMO.can! },
} as Omit<DemoBridge, "stop"> as DemoBridge;
const procs = () =>
  fire("procs", {
    n: 312,
    zombies: 0,
    zby: [],
    list: range(46, (i) => {
      const c = C[i % C.length];
      return {
        pid: 900 + i * 37,
        name: ["node", "postgres", "traefik", "python3", "dockerd", "containerd-shim"][i % 6],
        cmd: [
          "node server.js",
          "postgres: demo shop idle",
          "traefik --providers.docker",
          "python3 worker.py",
          "/usr/bin/dockerd -H fd://",
          "containerd-shim-runc-v2",
        ][i % 6],
        cpu: +Math.max(0, wave(n + i, 14 / (1 + i / 4), 3, 3, i)).toFixed(1),
        mem: Math.round(620 / (1 + i / 5)) * MB,
        user: i % 6 === 4 ? "root" : "demo",
        state: "S",
        ctr: i % 6 < 4 ? c.id : "",
      };
    }),
  });
/* Starts and stops the made-up server. `f` gets what the real one would send. */
export function demo(f: Emit): DemoBridge {
  live.stop();
  fire = f;
  list = [
    { t: "conn", state: "on" },
    {
      t: "info",
      host: "demo",
      os: "Ubuntu 26.04 LTS",
      kernel: "6.17.0",
      cores: 8,
      cpu: "AMD EPYC 9354P",
      arch: "x86_64",
      home: "/home/demo",
      user: "demo",
    },
    { t: "ctr", list: C.map(({ use, ...c }) => ({ ...c })) },
    { t: "sys", failed: [], reboot: false, zombies: [], tz: "UTC", now },
    ...range(240, (i) => tick(i, Date.now() - (240 - i) * 3000)),
  ];
  clock = 240;
  list.forEach((m) => f("live", m));
  timers.push(
    setInterval(() => {
      const m = tick(++clock, Date.now());
      fire("live", m);
      if (live.procs) procs();
    }, 2500),
  );
  return live;
}
live.stop = () => {
  timers.forEach((t) => {
    clearTimeout(t);
    clearInterval(t);
  });
  timers = [];
  for (const [k, s] of shells) {
    if (typeof s === "number") clearInterval(s);
    shells.delete(k);
  }
  fire = () => {};
};

/* In a browser there is no desktop app behind the window, so settings live in the tab and links open in a new one. */
/** Only what works without the desktop app; the demo server fills in the rest. */
export function browser(): Bridge {
  const q = new URLSearchParams(location.search),
    kept = JSON.parse(sessionStorage.gc || "{}"),
    S = {
      servers: [DEMO],
      current: "demo",
      look: "launch",
      mode: "dark",
      wall: "launch",
      rate: 3,
      notify: true,
      tray: false,
      dock: null,
      wins: {},
      widgets: true,
      board: null,
      groups: [],
      assist: true,
      commands: [{ id: "c1", name: "Who is running", cmd: "docker ps" }],
      layouts: [],
      glass: true,
      login: false,
      toured: true,
      backups: { dir: "~/Ground Control Backups", at: "02:00", keep: 7, list: [] },
      paths: { stacks: "~/apps", script: "", log: "" },
      version: "1.0.0",
      platform: /Mac/.test(navigator.platform) ? "darwin" : /Win/.test(navigator.platform) ? "win32" : "linux",
      browser: true,
      ...kept,
    };
  for (const k of ["mode", "look", "wall"]) if (q.has(k)) S[k] = q.get(k);
  if (q.has("tour")) {
    S.toured = false;
    S.servers = [];
    S.current = "";
  }
  if (q.has("os")) S.platform = q.get("os");
  const no = () => {
      throw new Error("Only in the desktop app. This is the demo.");
    },
    off = async () => {};
  let met = q.has("met");
  return {
    settings: async () => S,
    save: async (o) => {
      if (o.servers) o = { ...o, servers: o.servers.map((x) => ({ ...x, demo: true })) };
      Object.assign(S, o);
      Object.assign(kept, o);
      sessionStorage.gc = JSON.stringify(kept);
    },
    on() {},
    open: async (u) => {
      window.open(u, "_blank", "noopener");
    },
    connect: async (id) => {
      S.current = id;
    },
    chrome: off,
    hosts: async () => ["my-vps", "staging"],
    go: off,
    shot: async () => null,
    pathOf: () => "",
    replay: async () => [{ t: "conn", state: "none" }],
    have: async () => ({}) as { claude: boolean; gh: boolean },
    backups: async () => ({ items: [] }) as unknown as BackupOverview,
    forecast: async () => null as unknown as Forecast,
    setup: {
      test: async () => {
        await wait(1300);
        return met ? { state: "ok" } : { state: "unknown", type: "ed25519", print: "SHA256:dGhpcyBpcyBhIG1hZGUgdXAgZmluZ2VycHJpbnQhISE" };
      },
      trust: async () => {
        met = true;
      },
      look: async () => {
        await wait(700);
        return {
          ...DEMO.can!,
          ufw: "0",
          at: Date.now(),
          proxy: DEMO.proxy,
          folders: [
            { dir: "/home/demo/apps", n: 13 },
            { dir: "/opt", n: 2 },
          ],
        };
      },
      letIn: no,
      key: async () => null,
      again: no,
    },
    op: no,
    term: no,
    watch() {},
    termSize() {},
    termWrite() {},
    termKill() {},
    retry: off,
    quit: off,
    full: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
    range: async () => ({ pts: [], step: 60, first: 0 }),
    events: async () => [],
    activity: async () => [],
    sync: off,
    frame: async () => null,
  } as Partial<Bridge> as Bridge;
}
