/* The first connection to a server: can it be reached, is it really that server, does it know this computer's key, and what is on it.
   ssh does all the signing in. A password is only ever typed into ssh itself, in a terminal, and never passes through this code. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { Server, target, SSH, bin, HOST } from "../core/ssh.js";
import type { ServerAbilities, ServerAddress, TestResult, TestState } from "../../models/server.js";
interface Said {
  code?: number | null;
  out: string;
  err: string;
  gone?: boolean;
}
const DOT = path.join(os.homedir(), ".ssh"),
  KEYS = ["id_ed25519", "id_ecdsa", "id_rsa"],
  PRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;

function sh(cmd: string, args: string[], timeout = 25000): Promise<Said> {
  return new Promise((ok) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let out = "",
      err = "";
    const t = setTimeout(() => p.kill(), timeout);
    p.stdout.on("data", (d) => {
      if (out.length < 1e6) out += d;
    });
    p.stderr.on("data", (d) => {
      if (err.length < 2e5) err += d;
    });
    p.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(t);
      ok({ code: -1, out, err: String(e.message), gone: e.code === "ENOENT" });
    });
    p.on("close", (code) => {
      clearTimeout(t);
      ok({ code, out, err });
    });
  });
}

/* What ssh said, as one of a few states the window knows how to explain. */
function read(r: Said): TestResult {
  const e = r.err,
    got = /Server host key: (\S+) (SHA256:\S+)/.exec(e),
    key: { type?: string; print?: string } = got ? { type: got[1].replace(/^ssh-/, ""), print: got[2] } : {};
  const say = (state: TestState, more?: Partial<TestResult>) => ({ state, ...key, ...more });
  if (r.gone) return say("nossh");
  if (/(^|\n)gc-ok/.test(r.out)) return say("ok");
  if (/IDENTIFICATION HAS CHANGED/.test(e)) return say("changed");
  if (/Host key verification failed|host key is known for/i.test(e)) return say(key.print ? "unknown" : "failed", { why: last(e) });
  if (/Permission denied|Too many authentication failures|No more authentication methods/i.test(e))
    return say("denied", { password: /\((?:[^)]*,)?(password|keyboard-interactive)/.test(e) });
  if (/Could not resolve hostname|Name or service not known|nodename nor servname/i.test(e)) return say("name");
  if (/refused/i.test(e)) return say("refused");
  if (/timed out|No route to host|unreachable/i.test(e)) return say("silent");
  return say("failed", { why: last(e) });
}
const last = (e: string) =>
  e
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(debug\d|OpenSSH_|Authenticated|Warning: Permanently)/.test(l))
    .pop()
    ?.slice(0, 240) || "ssh didn't say why.";
const base = (s: ServerAddress) => {
  const t = target(s);
  return { t, args: ["-v", ...t.args, "-o", "BatchMode=yes", "-o", "ConnectTimeout=12"] };
};

async function test(s: ServerAddress) {
  const { t, args } = base(s),
    r = read(await sh(SSH, [...args, "-o", "StrictHostKeyChecking=yes", "-T", t.host, "echo gc-ok"]));
  if (r.state === "denied") {
    const k = mine(s);
    r.key = k.file;
    r.locked = !!k.file && (await locked(k.file));
  }
  return r;
}
/* Remembers the server's own key, but only if it is still the one that was shown. */
async function trust(s: ServerAddress, print: string) {
  if (!PRINT.test(print)) throw new Error("That fingerprint doesn't look right.");
  const { t, args } = base(s),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-")),
    f = path.join(dir, "hosts");
  try {
    await sh(SSH, [
      ...args,
      "-o",
      "StrictHostKeyChecking=accept-new",
      "-o",
      "UserKnownHostsFile=" + f,
      "-o",
      "GlobalKnownHostsFile=" + path.join(dir, "none"),
      "-o",
      "UpdateHostKeys=no",
      "-T",
      t.host,
      "true",
    ]);
    const line =
      fs.existsSync(f) &&
      fs
        .readFileSync(f, "utf8")
        .split("\n")
        .find((l) => fingerprint(l) === print);
    if (!line) throw new Error("The server showed a different fingerprint this time, so nothing was saved.");
    fs.mkdirSync(DOT, { recursive: true, mode: 0o700 });
    const to = path.join(DOT, "known_hosts"),
      had = fs.existsSync(to) ? fs.readFileSync(to, "utf8") : "";
    fs.appendFileSync(to, (had && !had.endsWith("\n") ? "\n" : "") + line.trim() + "\n", { mode: 0o600 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const fingerprint = (line: string) => {
  const k = line.trim().split(/\s+/)[2];
  return k ? "SHA256:" + crypto.createHash("sha256").update(Buffer.from(k, "base64")).digest("base64").replace(/=+$/, "") : "";
};

/* The key this computer would show, and whether it needs its passphrase first. */
const mine = (s?: ServerAddress) => {
  const l = s?.key ? [s.key] : KEYS.map((k) => path.join(DOT, k)),
    file = l.find((f) => fs.existsSync(f));
  return { file: file || "", pub: file && fs.existsSync(file + ".pub") ? fs.readFileSync(file + ".pub", "utf8").trim() : "" };
};
const locked = async (f: string) => /passphrase/i.test((await sh(bin("ssh-keygen"), ["-y", "-P", "", "-f", f], 8000)).err);
async function makeKey() {
  const f = path.join(DOT, "id_ed25519");
  if (fs.existsSync(f)) return;
  fs.mkdirSync(DOT, { recursive: true, mode: 0o700 });
  const r = await sh(bin("ssh-keygen"), ["-q", "-t", "ed25519", "-N", "", "-C", "ground-control", "-f", f]);
  if (r.code) throw new Error(last(r.err));
}
/* The command that puts this computer's public key on the server. It runs in a terminal, where ssh asks for the password. */
async function letIn(s: ServerAddress) {
  let k = mine(s);
  if (!k.file && !s.key) {
    await makeKey();
    k = mine(s);
  }
  if (!/^(ssh|ecdsa|sk)-[a-z0-9@.-]+ [A-Za-z0-9+/=]+( [^'\n]*)?$/.test(k.pub))
    throw new Error("The public half of that key (.pub) isn't beside it.");
  const { t } = base(s);
  return [
    ...t.args,
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "PubkeyAuthentication=no",
    "-o",
    "NumberOfPasswordPrompts=3",
    t.host,
    `umask 077; mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && { grep -qxF '${k.pub}' ~/.ssh/authorized_keys || echo '${k.pub}' >> ~/.ssh/authorized_keys; } && echo "Done. This computer can sign in now."`,
  ];
}

/* What is on the server. It only looks. */
const LOOK = String.raw`
has() { command -v "$1" >/dev/null 2>&1 && echo 1 || echo 0; }
. /etc/os-release 2>/dev/null; echo "os=$PRETTY_NAME"; echo "user=$(id -un)"; echo "root=$([ "$(id -u)" = 0 ] && echo 1 || echo 0)"; echo "arch=$(uname -m)"; echo "kernel=$(uname -s)"
echo "python=$(python3 -c 'import sys;print("%d.%d"%sys.version_info[:2])' 2>/dev/null)"
echo "docker=$(has docker)"; docker info >/dev/null 2>&1 && echo "talk=1"; echo "compose=$(docker compose version --short 2>/dev/null)"
sudo -n true >/dev/null 2>&1 && echo "sudo=1"; echo "systemd=$([ -d /run/systemd/system ] && echo 1 || echo 0)"; echo "ufw=$(has ufw)"; echo "apt=$(has apt-get)"; echo "cron=$(has crontab)"; echo "fail2ban=$(has fail2ban-client)"
echo "home=$HOME"
for d in "$HOME" "$HOME"/* /opt /srv /var/www; do [ -d "$d" ] && n=$(ls -d "$d"/*/compose.yaml "$d"/*/compose.yml "$d"/*/docker-compose.yml "$d"/*/docker-compose.yaml 2>/dev/null | wc -l) && [ "$n" -gt 0 ] && echo "folder=$n $d"; done
docker ps -aq 2>/dev/null | head -300 | xargs -r docker inspect 2>/dev/null | python3 -c '
import json,re,sys,collections
try: cs=json.load(sys.stdin)
except Exception: cs=[]
P=[c for c in cs if re.search(r"(^|/)traefik(:|@|$)",c["Config"]["Image"])]; same=collections.Counter(); keys=collections.defaultdict(set); res=collections.Counter()
for c in cs:
    lb=c["Config"]["Labels"] or {}; p=lb.get("com.docker.compose.project","")
    for k,v in lb.items():
        if k.endswith(".tls.certresolver"): res[v]+=1
        if p and v==p and not k.startswith(("com.docker.","traefik.","org.","coolify.")): keys[k].add(p)
if P:
    c=P[0]; a=" ".join((c["Args"] or [])+[e.replace("TRAEFIK_","--").replace("_",".") for e in (c["Config"]["Env"] or [])]).lower(); nets=[n for n in c["NetworkSettings"]["Networks"] if n not in ("host","bridge","none")]
    e={port:n for n,port in re.findall(r"--entrypoints\.([\w-]+)\.address=\S*?:(\d+)",a)}; r=re.findall(r"--certificatesresolvers\.([\w-]+)\.",a)
    use=collections.Counter(n for x in cs for n in x["NetworkSettings"]["Networks"] if n in nets)
    print("proxy="+json.dumps({"name":c["Name"][1:],"net":(use.most_common(1) or [[""]])[0][0],"web":e.get("80","web"),"secure":e.get("443","websecure"),"resolver":(res.most_common(1) or [[r[0] if r else ""]])[0][0],"label":next((k for k,v in keys.items() if len(v)>1),"")}))' 2>/dev/null
`;
async function look(s: Server | ServerAddress): Promise<ServerAbilities> {
  const srv = s instanceof Server ? s : new Server(s);
  try {
    const o: ServerAbilities & { folders: { n: number; dir: string }[] } = { folders: [], proxy: null, at: Date.now(), talk: "", sudo: "" };
    for (const l of (await srv.need(LOOK, { timeout: 60000 })).split("\n")) {
      const i = l.indexOf("="),
        k = l.slice(0, i),
        v = l.slice(i + 1).trim();
      if (i < 1) continue;
      if (k === "folder") {
        const m = /^(\d+) (.+)$/.exec(v);
        if (m) o.folders.push({ n: +m[1], dir: m[2] });
      } else if (k === "proxy") {
        try {
          o.proxy = JSON.parse(v);
        } catch {}
      } else (o as unknown as Record<string, string>)[k] = v;
    }
    o.folders.sort((a, b) => b.n - a.n);
    if (o.root === "1") o.sudo = "1";
    return o;
  } finally {
    if (srv !== s) srv.close();
  }
}
/* Servers named in ~/.ssh/config, without the patterns. */
const saved = () => {
  try {
    return [...fs.readFileSync(path.join(DOT, "config"), "utf8").matchAll(/^\s*Host\s+(.+)$/gim)]
      .flatMap((m) => m[1].trim().split(/\s+/))
      .filter((h) => HOST.test(h) && !/^(github|gitlab|bitbucket)\./.test(h));
  } catch {
    return [];
  }
};
export { test, trust, letIn, look, saved, read, fingerprint, mine };
