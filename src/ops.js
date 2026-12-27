/* Every single thing the window may ask for. The window can't send commands of its own: it names one of these and passes values,
   and each value is checked here before it goes into a command. `change` marks what alters the server (it goes in the activity log). */
const { q } = require("./ssh");
const { createReadStream, createWriteStream, statSync, renameSync, rmSync } = require("node:fs");
const https = require("node:https");
const path = require("node:path");

const bad = (m) => { throw new Error(m); };
const like = (re, what) => (v) => (typeof v === "string" && re.test(v) ? v : bad("That " + what + " doesn't look right."));
const V = {
  id: like(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/, "name"),
  image: like(/^[A-Za-z0-9][A-Za-z0-9_./:@-]{0,300}$/, "image"),
  unit: like(/^[A-Za-z0-9][A-Za-z0-9_.@\\:-]{0,200}\.(service|timer|socket)$/, "service"),
  sha: like(/^[0-9a-f]{7,40}$/, "version"), tag: like(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/, "version"), word: like(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/, "proxy setting"),
  db: like(/^[^\0-\x1f'"\\]{1,100}$/, "database name"),
  path: (v) => (typeof v === "string" && v.startsWith("/") && v.length < 4000 && !/[\0\n]/.test(v) ? v : bad("That path doesn't look right.")),
  fname: (v) => (typeof v === "string" && v && v.length < 250 && !/[\0\n/]/.test(v) && v !== "." && v !== ".." ? v : bad("That name can't be used.")),
  ip: like(/^[0-9a-fA-F:.]{3,45}$/, "address"),
  int: (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : bad("That number is out of range.")),
  one: (v, list) => (list.includes(v) ? v : bad("That isn't something this app can do.")),
  text: (v, max = 4e6) => (typeof v === "string" && Buffer.byteLength(v) <= max ? v : bad("That's too long.")),
};
const S = (root) => (root ? "sudo -n " : "");
const json = async (srv, script, o) => JSON.parse(await srv.need(script, o));
const lines = (s) => s.split("\n").filter(Boolean);
const py = (code) => "python3 -c " + q(code);
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
const LOCKED = /^(ssh|sshd|systemd-.*|dbus|networkd-dispatcher|user@\d+|getty@.*|serial-getty@.*|polkit)\.(service|socket)$/; // stopping these can lock everybody out

function csv(text) { // rows from psql --csv
  const rows = []; let row = [], f = "", inq = false, any = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else inq = false; } else f += c; }
    else if (c === '"') { inq = true; any = true; } else if (c === ",") { row.push(f); f = ""; any = true; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; any = false; } else if (c !== "\r") { f += c; any = true; }
  }
  if (any || f) { row.push(f); rows.push(row); }
  return rows;
}

/* Puts text in a file: a dated copy of the old one is kept beside it, and owner and permissions stay as they were. */
const saveScript = (p, root, check = "") => `set -e; f=${q(p)}; t=$(mktemp); trap 'rm -f "$t"' EXIT; cat > "$t"; b="$f.gc-${stamp()}.bak"; had=0
if ${S(root)}test -e "$f"; then ${S(root)}cp -p -- "$f" "$b"; had=1; fi
${root ? 'sudo -n tee -- "$f" < "$t" >/dev/null' : 'cat "$t" > "$f"'}
${check ? `if ! m=$(${check} 2>&1); then if [ $had = 1 ]; then ${S(root)}cp -p -- "$b" "$f"; ${S(root)}rm -f -- "$b"; fi; printf '%s' "$m" >&2; exit 9; fi` : ""}
echo saved`;

const PSQL = (c, db, ro) => `docker exec -i ${ro ? "-e PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=20000'" : "-e PGOPTIONS='-c statement_timeout=60000'"} ${V.id(c)} sh -c ${q(`exec psql -X -q -v ON_ERROR_STOP=1 --csv -P null=NULL -U "\${POSTGRES_USER:-postgres}" -d ${db ? q(V.db(db)) : '"${POSTGRES_DB:-${POSTGRES_USER:-postgres}}"'} -f -`)}`;
const MONGO = (c, db) => `docker exec -i ${V.id(c)} sh -c ${q(`exec mongosh --quiet --norc \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} ${q(like(/^[A-Za-z0-9_-]{1,60}$/, "database name")(db))} --file /dev/stdin`)}`;
const REDIS = (c, args) => `docker exec -i ${V.id(c)} sh -c ${q(`REDISCLI_AUTH="\${REDIS_PASSWORD:-}"; [ -n "$REDISCLI_AUTH" ] && export REDISCLI_AUTH || unset REDISCLI_AUTH; exec redis-cli --no-auth-warning ${args}`)}`;

/* Any Postgres or Mongo program inside a database's own container. Its password never leaves that container. */
const PG = (c, cmd) => `docker exec -i ${V.id(c)} sh -c ${q("exec " + cmd)}`;
const MG = (c, prog, args) => `docker exec -i ${V.id(c)} sh -c ${q(`exec ${prog} \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} ${args}`)}`;

/* The compose file for a new app. With a Traefik on the server it gets a web address and a certificate, in the words that Traefik uses
   (setup.js reads them from the server). Without one it opens a port. */
const APP = like(/^[a-z][a-z0-9-]{1,40}$/, "name"), HOSTN = like(/^(?=.{4,200}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/, "address");
function compose({ name, image, host, port, out, mem, env, proxy: p }) {
  APP(name); V.image(image); const l = [`# ${name}: made with Ground Control.`, `name: ${name}`, "services:", `  ${name}:`, `    image: ${image}`, `    container_name: ${name}`, "    restart: unless-stopped", "    init: true"];
  if (mem) l.push(`    mem_limit: ${V.int(mem, 32, 65536)}m`); if (env) l.push("    env_file:", "    - .env");
  const net = p?.net && V.word(p.net); if (net) l.push("    networks:", "    - " + net);
  if (host) {
    if (!net) bad("There is no Traefik on this server to give the app a web address."); HOSTN(host); V.int(port, 1, 65535); const web = V.word(p.web), secure = V.word(p.secure);
    l.push("    labels:", "    - traefik.enable=true", ...[`middlewares.${name}-https.redirectscheme.scheme=https`, `routers.${name}-http.entryPoints=${web}`, `routers.${name}-http.middlewares=${name}-https`, `routers.${name}-http.rule=Host(\`${host}\`)`, `routers.${name}-http.service=${name}`, `routers.${name}.entryPoints=${secure}`, `routers.${name}.rule=Host(\`${host}\`)`, `routers.${name}.service=${name}`, `routers.${name}.tls=true`, ...(p.resolver ? [`routers.${name}.tls.certresolver=${V.word(p.resolver)}`] : []), `services.${name}.loadbalancer.server.port=${port}`].map((x) => "    - traefik.http." + x), ...(p.label ? [`    - ${V.word(p.label)}=${name}`] : []), "    expose:", `    - '${port}'`);
  } else if (out) l.push("    ports:", `    - "${V.int(out, 1, 65535)}:${V.int(port, 1, 65535)}"`);
  return l.concat(net ? ["networks:", `  ${net}:`, "    external: true", `    name: ${net}`] : [], "").join("\n");
}
/* Deploying without a script of your own: put the version in the compose file, pull it, start it, and go back by itself when it doesn't become healthy. */
const DEPLOY = ({ name, sha, dir, log }) => `set -u; n=${V.id(name)}; tag=${V.tag(sha)}; L=${q(V.text(log || "~/.ground-control/deploy.log", 300))}; L="\${L/#\\~/$HOME}"; mkdir -p "$(dirname "$L")"; say() { echo "$1"; echo "$(date '+%F %T') $n: $1" >> "$L"; }
cd ${q(V.path(dir))} || exit 1; for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do [ -f "$f" ] && break; done; [ -f "$f" ] || { echo "There is no compose file here."; exit 1; }
[ -n "$(find .gc-lock -maxdepth 0 -mmin +30 2>/dev/null)" ] && rmdir .gc-lock; mkdir .gc-lock 2>/dev/null || { echo "Another deploy of $n is running."; exit 1; }; trap 'rmdir .gc-lock 2>/dev/null' EXIT
old=$(mktemp); cp -p "$f" "$old"
python3 - "$f" "$tag" <<'PY' || { rm -f "$old"; exit 1; }
import re,sys
f,tag=sys.argv[1:];t=open(f).read();m=re.search(r"^\\s*image:\\s*[\\"']?([^\\s\\"'#]+)",t,re.M)
if not m: sys.exit("The compose file names no image.")
i=m[1].split("@")[0];b=i[:i.rfind(":")] if i.rfind(":")>i.rfind("/") else i
open(f,"w").write(re.sub(r"(?m)^(\\s*image:\\s*[\\"']?)"+re.escape(b)+r"(?:[:@][^\\s\\"'#]+)?(?=[\\s\\"'#]|$)",lambda x:x[1]+b+":"+tag,t))
PY
if ! docker compose pull; then cp -p "$old" "$f"; rm -f "$old"; say "pull of $tag failed"; exit 1; fi
if docker compose up -d --wait --wait-timeout 300; then mv "$old" "$f.prev"; say "deployed $tag"; docker compose ps; exit 0; fi
docker compose logs --tail 40; cp -p "$old" "$f"; rm -f "$old"; echo "It did not start properly. Going back…"; docker compose up -d --wait --wait-timeout 300 && say "$tag did not become healthy, rolled back" || say "$tag FAILED, and so did going back"; exit 1`;
const TROUBLE = "error|exception|fatal|panic|critical";
const REC = "$HOME/.ground-control", MARK = "# ground-control-recorder";

const ops = {
  /* ---------- containers ---------- */
  "container.act": { change: true, run: (s, { id, act }) => s.need(`docker ${V.one(act, ["start", "stop", "restart", "pause", "unpause", "kill", "rm"])} ${V.id(id)}`, { timeout: 90000 }) },
  "container.inspect": { run: async (s, { id }) => (await json(s, `docker inspect --type container ${V.id(id)}`))[0] },

  /* ---------- apps: compose folders ---------- */
  "app.list": {
    run: (s, { stacks, script, log }) => json(s, py(`
import os,json,re,sys,subprocess
root=os.path.expanduser(sys.argv[1]);out=[]
last={}
try:
    for l in open(os.path.expanduser(sys.argv[3]),errors="replace"):
        m=re.match(r"(\\S+ \\S+) ([a-z0-9-]+): (.*)",l)
        if m and re.match("deployed|rolled back|ROLLBACK|pull of|PAUSED",m[3]): last[m[2]]=[m[1],m[3].strip()[:140]]
except OSError: pass
dirs=[os.path.join(root,n) for n in sorted(os.listdir(root))] if os.path.isdir(root) else []
try: near=subprocess.run(["docker","ps","-a","--format","{{.Label \\"com.docker.compose.project.working_dir\\"}}"],capture_output=True,text=True,timeout=20).stdout.split("\\n")
except Exception: near=[]
dirs+=[d for d in sorted(set(near)) if d and d not in dirs]
for i,d in enumerate(dirs):
    n=os.path.basename(d);f=next((p for p in (os.path.join(d,x) for x in ("compose.yaml","compose.yml","docker-compose.yaml","docker-compose.yml")) if os.path.isfile(p)),None)
    if not f or (d in near and not d.startswith(root+"/") and not os.access(f,os.W_OK)): continue
    img=lambda p:(re.search(r"^\\s*image:\\s*[\\"']?([^\\s\\"']+)",open(p,errors="replace").read(),re.M) or [0,""])[1] if os.path.isfile(p) else ""
    out.append({"name":n,"dir":d,"image":img(f),"prev":img(f+".prev"),"paused":os.path.exists(os.path.join(d,"PAUSED")),"last":last.get(n)})
print(json.dumps({"apps":out,"deploy":("script" if os.access(os.path.expanduser(sys.argv[2]),os.X_OK) else "") if sys.argv[2] else "own"}))`) + ` ${q(stacks)} ${q(script)} ${q(log)}`),
  },
  "app.pause": { change: true, run: (s, { dir, on }) => s.need(`cd ${q(V.path(dir))} && ${on ? "touch PAUSED" : "rm -f PAUSED"}`) },
  "app.history": { run: async (s, { name, log }) => lines(await s.need(`p=${q(log)}; p="\${p/#\\~/$HOME}"; grep -F -- ${q(" " + V.id(name) + ": ")} "$p" 2>/dev/null | tail -n 60 || true`)) },
  "app.versions": { run: async (s, { image }) => lines(await s.need(`docker images ${q(V.image(image))} --format '{{.Tag}}\t{{.CreatedSince}}\t{{.Size}}'`)).map((l) => l.split("\t")) },
  "app.save": { change: true, run: (s, { dir, file, text }) => {
    const d = V.path(dir), f = V.one(file, ["compose.yaml", "docker-compose.yml", "docker-compose.yaml", "compose.yml", ".env"]);
    return s.need(saveScript(d + "/" + f, false, `(cd ${q(d)} && docker compose config -q)`), { input: V.text(text) });
  } },

  "app.preview": { local: true, run: (_, a) => compose(a) },
  "app.create": { change: true, run: (s, a) => { const y = compose(a), env = V.text(a.env || "", 200000);
    return s.need(`set -e; r=${q(a.stacks)}; d="\${r/#\\~/$HOME}/${a.name}"; [ -e "$d" ] && { echo "There is already an app with that name." >&2; exit 1; }; mkdir -p "$d"; cd "$d"; printf %s ${q(y)} > compose.yaml; umask 077; cat > .env; if ! m=$(docker compose config -q 2>&1); then rm -f compose.yaml .env; cd ..; rmdir "$d"; printf '%s' "$m" >&2; exit 9; fi; echo "$d"`, { input: env }); } },
  /* How often its containers logged trouble since a moment. */
  "app.errors": { run: async (s, { dir, since }) => +(await s.need(`n=0; for c in $(docker ps -q --filter label=com.docker.compose.project.working_dir=${q(V.path(dir))}); do n=$((n + $(timeout 20 docker logs --since ${V.int(since, 1, 4e9)} "$c" 2>&1 | head -c 20000000 | grep -ciE ${q(TROUBLE)}))); done; echo $n`)) },

  /* ---------- how things hang together, and what happened ---------- */
  /* Who uses whom, read from the host names in each container's settings. Only the names of the settings are sent back, never their values. */
  "map.read": { run: (s) => json(s, py(`
import json,re,subprocess
ids=subprocess.run(["docker","ps","-aq"],capture_output=True,text=True).stdout.split()
cs=json.loads(subprocess.run(["docker","inspect",*ids],capture_output=True,text=True).stdout or "[]") if ids else []
idx={};web={};out=[]
for c in cs:
    n=c["Name"][1:]
    for net,v in (c["NetworkSettings"]["Networks"] or {}).items():
        for a in {n,c["Id"][:12],*(v.get("Aliases") or []),*(v.get("DNSNames") or [])}: idx.setdefault((net,a.lower()),n)
    for k,v in (c["Config"]["Labels"] or {}).items():
        if k.startswith("traefik.http.routers.") and k.endswith(".rule"):
            for h in re.findall(r"\x60([^\x60]+)\x60",v): web.setdefault(h.lower(),n)
for c in cs:
    n=c["Name"][1:];nets=list(c["NetworkSettings"]["Networks"] or {});seen={}
    for e in (c["Config"]["Env"] or [])+["COMMAND="+a for a in c["Args"]]:
        k,_,v=e.partition("=")
        if len(v)>4000: continue
        v=re.sub(r"//[^/@\\s]*@","//",v)
        if not("://" in v or re.search(r":\\d{2,5}\\b",v) or re.search("HOST|URL|URI|ADDR|SERVER|ENDPOINT|BROKER",k)): continue
        for h in re.findall(r"(?:^|//|[,\\s=])([A-Za-z0-9][A-Za-z0-9_.-]*)(?=[:/,\\s]|$)",v):
            h=h.lower();t=next((idx[(x,h)] for x in nets if (x,h) in idx),None) or web.get(h)
            if t and t!=n: seen.setdefault(t,k)
    # an API that lets a website in (CORS_ORIGIN, FRONTEND_URL) is used by that website, not the other way round
    out+=[[t,n,k] if re.search("CORS|ORIGIN|FRONTEND",k) else [n,t,k] for t,k in seen.items()]
print(json.dumps(out))`)) },
  /* What the server itself remembers of the last 31 days: deploys, containers stopping, memory running out, restarts, failed services. */
  "past.read": { run: (s, { log = "~/.ground-control/deploy.log" }) => json(s, py(`
import json,re,subprocess,os,time,sys,datetime
out=[];T0=time.time()-31*86400
def run(*a):
    try: return subprocess.run(a,capture_output=True,text=True,timeout=25).stdout
    except Exception: return ""
def ts(x):
    x=re.sub(r"\\.\\d+","",x).replace("Z","+00:00")
    try: return datetime.datetime.fromisoformat(x).timestamp()
    except ValueError: return 0
def add(t,**k):
    if t>T0: out.append({"t":round(t),**k})
try:
    for l in open(os.path.expanduser(sys.argv[1]),errors="replace"):
        m=re.match(r"(\\S+ \\S+) ([a-z0-9-]+): (.*)",l)
        if not m: continue
        try: t=time.mktime(time.strptime(m[1],"%Y-%m-%d %H:%M:%S"))
        except ValueError: continue
        if m[3].startswith("deployed"): add(t,kind="deploy",who=m[2],title=m[2]+" "+m[3].strip())
        elif re.search("not become|FAILED|failed",m[3]): add(t,kind="bad",who=m[2],title="Deploy of "+m[2]+" failed",why=m[3].strip()[:200])
except OSError: pass
ids=run("docker","ps","-aq").split()
for c in json.loads(run("docker","inspect",*ids) or "[]") if ids else []:
    n=c["Name"][1:];s=c["State"];f=ts(s["FinishedAt"]);b=ts(s["StartedAt"])
    if s["Status"]!="running" or f>b: add(f,kind="bad",who=n,state="x",title=n+" stopped",why=(s.get("Error") or ("It ran out of memory." if s.get("OOMKilled") else "" if s["ExitCode"] in (0,143) else "It ended with code "+str(s["ExitCode"])+"."))[:300])
    add(b,kind="ok",who=n,title=n+" started")
for l in run("journalctl","--list-boots","--no-pager","-o","json").splitlines()[:1]:
    try:
        for b in json.loads(l)[1:]: add(b["first_entry"]/1e6,kind="info",who="",title="The server started")
    except (ValueError,KeyError,TypeError): pass
for l in run("sudo","-n","journalctl","-k","--since","-31d","-g","Out of memory: Killed process|oom-kill:","--no-pager","-o","short-unix","-n","60").splitlines():
    m=re.match(r"([\\d.]+) .*Killed process \\d+ \\(([^)]+)\\)",l)
    if m: add(float(m[1]),kind="bad",who="",title="The server ran out of memory",why="It stopped "+m[2]+" to free some.")
for l in run("sudo","-n","journalctl","--since","-31d","_PID=1","-p","4","-g","Failed with result","--no-pager","-o","short-unix","-n","80").splitlines():
    m=re.match(r"([\\d.]+) .*?: (\\S+): Failed with result '([^']+)'",l)
    if m and not re.match(r"(docker-|run-|user@)",m[2]): add(float(m[1]),kind="bad",who=m[2],title=m[2]+" failed",why=m[3])
print(json.dumps(sorted(out,key=lambda e:e["t"])[-600:]))`) + " " + q(log), { timeout: 90000 }) },
  "ctr.tail": { run: async (s, { id, n = 60 }) => (await s.run(`docker logs --tail ${V.int(n, 1, 400)} ${V.id(id)} 2>&1 | cut -c1-600`)).out },
  "store.kinds": { run: async (s) => { const u = { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 }, N = { Images: "Docker images", Containers: "container files", "Local Volumes": "database and app data", "Build Cache": "build cache" }; return Object.fromEntries((await s.need("nice -n 19 docker system df --format '{{.Type}}\t{{.Size}}'", { timeout: 180000 })).trim().split("\n").map((l) => { const [n, z] = l.split("\t"), m = /([\d.]+)\s*([kKMGT]?)B/.exec(z || ""); return [N[n] || n, m ? Math.round(m[1] * u[m[2]]) : 0]; })); } },
  "rec.status": { run: async (s) => (await s.need(`crontab -l 2>/dev/null | grep -qF ${q(MARK)} && echo on || echo off; du -sb "${REC}/rec" 2>/dev/null | cut -f1`)).trim().split("\n") },
  "rec.on": { change: true, run: (s) => s.need(`set -e; mkdir -p "${REC}"; chmod 700 "${REC}"; cat > "${REC}/rec.py"; python3 "${REC}/rec.py"; (crontab -l 2>/dev/null | grep -vF ${q(MARK)} || true; echo "* * * * * python3 ${REC}/rec.py >/dev/null 2>&1 ${MARK}") | crontab -; echo on`, { input: require("node:fs").readFileSync(path.join(__dirname, "rec.py"), "utf8") }) },
  "rec.off": { change: true, run: (s) => s.need(`crontab -l 2>/dev/null | grep -vF ${q(MARK)} | crontab -; rm -rf -- "${REC}/rec" "${REC}/rec.py"; rmdir "${REC}" 2>/dev/null; echo off`) },
  "rec.since": { run: (s, { since }) => s.need(`[ -f "${REC}/rec.py" ] && python3 "${REC}/rec.py" --since ${V.int(since, 0, 4e9)} || true`, { timeout: 60000, max: 60e6 }) },

  /* ---------- files ---------- */
  "files.list": { run: (s, { path: p, root }) => json(s, S(root) + py(`
import os,json,sys,stat,pwd,grp
p=os.path.expanduser(sys.argv[1]);out=[]
def nm(f,i):
    try: return f(i)[0]
    except KeyError: return str(i)
try: l=list(os.scandir(p))
except OSError as e: sys.exit(e.strerror)
for e in l[:4000]:
    try: s=e.stat(follow_symlinks=False)
    except OSError: continue
    k="link" if e.is_symlink() else "dir" if e.is_dir(follow_symlinks=False) else "file" if e.is_file(follow_symlinks=False) else "other"
    o={"n":e.name.encode("utf8","replace").decode(),"k":k,"s":s.st_size,"m":s.st_mtime,"p":stat.filemode(s.st_mode),"o":oct(s.st_mode&0o7777)[2:],"u":nm(pwd.getpwuid,s.st_uid),"g":nm(grp.getgrgid,s.st_gid)}
    if k=="link":
        try: o["to"]=os.readlink(e.path); o["d"]=os.path.isdir(e.path)
        except OSError: pass
    out.append(o)
print(json.dumps({"path":os.path.realpath(p),"total":len(l),"list":out}))`) + " " + q(p === "~" ? "~" : V.path(p))) },
  "files.read": { run: async (s, { path: p, root }) => {
    const f = q(V.path(p)), b = await s.need(`${S(root)}test -f ${f} || { echo "That isn't a file." >&2; exit 1; }; ${S(root)}head -c 3000001 -- ${f}`, { binary: true });
    if (b.length > 3e6) return { big: true };
    if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/i.test(p)) return { image: b.toString("base64") };
    if (b.subarray(0, 8000).includes(0)) return { binary: true };
    return { text: b.toString("utf8") };
  } },
  "files.write": { change: true, run: (s, { path: p, root, text }) => s.need(saveScript(V.path(p), root), { input: V.text(text) }) },
  "files.mkdir": { change: true, run: (s, { path: p, root }) => s.need(`${S(root)}mkdir -- ${q(V.path(p))}`) },
  "files.create": { change: true, run: (s, { path: p, root }) => s.need(`f=${q(V.path(p))}; ${S(root)}test -e "$f" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}touch -- "$f"`) },
  "files.move": { change: true, run: (s, { from, to, root }) => s.need(`t=${q(V.path(to))}; ${S(root)}test -e "$t" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}mv -- ${q(V.path(from))} "$t"`) },
  "files.copy": { change: true, run: (s, { from, to, root }) => s.need(`t=${q(V.path(to))}; ${S(root)}test -e "$t" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}cp -a -- ${q(V.path(from))} "$t"`, { timeout: 300000 }) },
  "files.chmod": { change: true, run: (s, { path: p, mode, root }) => s.need(`${S(root)}chmod ${like(/^[0-7]{3,4}$/, "permission")(mode)} -- ${q(V.path(p))}`) },
  /* Deleting moves things to a trash folder first. */
  "files.trash": { change: true, run: (s, { paths, root }) => {
    if (!Array.isArray(paths) || !paths.length || paths.length > 500) bad("Choose something first.");
    for (const p of paths) if (V.path(p).split("/").filter(Boolean).length < 2 || /^\/(etc|usr|boot|bin|sbin|lib|lib64|proc|sys|dev)(\/|$)/.test(path.posix.normalize(p)) || /\/\.\.?(\/|$)/.test(p)) bad("That's part of the system, so this app won't delete it.");
    return s.need(`set -e; t="$HOME/.ground-control-trash/${stamp()}-$RANDOM"; mkdir -p "$t"; chmod 700 "$HOME/.ground-control-trash"; ${S(root)}mv -- ${paths.map(q).join(" ")} "$t/"; echo "$t"`);
  } },
  "files.trashInfo": { run: async (s) => (await s.need('t="$HOME/.ground-control-trash"; [ -d "$t" ] && (sudo -n du -sb "$t" 2>/dev/null || du -sb "$t") | cut -f1 || echo 0')).trim() * 1 },
  "files.emptyTrash": { change: true, run: (s) => s.need('t="$HOME/.ground-control-trash"; [ -n "$HOME" ] && [ -d "$t" ] && [ ! -L "$t" ] && sudo -n rm -rf -- "$t"; true', { timeout: 300000 }) },
  "files.size": { run: async (s, { path: p, root }) => +(await s.need(`${S(root)}nice -n 19 du -sxb -- ${q(V.path(p))} 2>/dev/null | cut -f1`, { timeout: 90000 })) },

  /* ---------- databases ---------- */
  "pg.dbs": { run: async (s, { c }) => csv(await s.need(PSQL(c, "postgres", true), { input: "select datname, pg_database_size(datname) from pg_database where not datistemplate order by 2 desc;" })).slice(1) },
  "pg.tables": { run: async (s, { c, db }) => csv(await s.need(PSQL(c, db, true), { input: "select n.nspname, c.relname, pg_total_relation_size(c.oid), greatest(c.reltuples,0)::bigint, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' order by 1,2;" })).slice(1) },
  "pg.columns": { run: async (s, { c, db, schema, table }) => csv(await s.need(PSQL(c, db, true), { input: `select column_name, data_type, is_nullable, coalesce(column_default,'') from information_schema.columns where table_schema='${V.db(schema)}' and table_name='${V.db(table)}' order by ordinal_position;` })).slice(1) },
  "pg.rows": { run: async (s, { c, db, schema, table, offset = 0 }) => csv(await s.need(PSQL(c, db, true), { input: `select * from "${V.db(schema)}"."${V.db(table)}" limit 100 offset ${V.int(offset, 0, 1e9)};` })) },
  "pg.query": { run: async (s, { c, db, sql }) => pgq(s, c, db, sql, true) },
  "pg.write": { change: true, run: async (s, { c, db, sql }) => pgq(s, c, db, sql, false) },
  "mongo.dbs": { run: (s, { c }) => json(s, MONGO(c, "admin"), { input: "print(JSON.stringify(db.adminCommand({listDatabases:1}).databases.map(d=>[d.name,Number(d.sizeOnDisk)])))\n" }) },
  "mongo.tables": { run: (s, { c, db }) => json(s, MONGO(c, db), { input: "print(JSON.stringify(db.getCollectionNames().sort().map(n=>[n,db.getCollection(n).estimatedDocumentCount()])))\n" }) },
  "mongo.rows": { run: (s, { c, db, table, offset = 0, filter = "" }) => {
    let f = {}; if (filter.trim()) try { f = JSON.parse(filter); } catch { bad('Write the filter as JSON, like {"name":"Dara"}.'); }
    if (/"\$(where|function|accumulator)"/.test(JSON.stringify(f))) bad("That filter could run code, so it isn't allowed here.");
    return json(s, MONGO(c, db), { input: `print(EJSON.stringify(db.getCollection(${JSON.stringify(V.text(table, 200))}).find(EJSON.parse(${JSON.stringify(JSON.stringify(f))})).skip(${V.int(offset, 0, 1e9)}).limit(50).maxTimeMS(15000).toArray()))\n` });
  } },
  "redis.info": { run: async (s, { c }) => s.need(REDIS(c, "INFO")) },
  "redis.keys": { run: async (s, { c, match = "*" }) => lines(await s.need(REDIS(c, `--scan --pattern ${q(V.text(match, 200))} | head -n 500`))) },
  "redis.get": { run: async (s, { c, key }) => {
    const k = q(V.text(key, 1000)), type = (await s.need(REDIS(c, "TYPE " + k))).trim();
    const cmd = { string: `GET ${k}`, hash: `HGETALL ${k}`, list: `LRANGE ${k} 0 199`, set: `SRANDMEMBER ${k} 200`, zset: `ZRANGE ${k} 0 199 WITHSCORES` }[type];
    return { type, ttl: (await s.need(REDIS(c, "TTL " + k))).trim(), value: cmd ? (await s.need(REDIS(c, cmd))).slice(0, 200000) : "" };
  } },

  /* ---------- system services, cron ---------- */
  "units.list": { run: async (s, { type = "service" }) => {
    const t = V.one(type, ["service", "timer"]), a = await json(s, `systemctl list-units --type=${t} --all --output=json --no-pager`), f = await json(s, `systemctl list-unit-files --type=${t} --output=json --no-pager`);
    const en = Object.fromEntries(f.map((x) => [x.unit_file, x.state]));
    return a.filter((u) => u.load !== "not-found").map((u) => ({ ...u, boot: en[u.unit] || en[u.unit.replace(/@.*\./, "@.")] || "", locked: LOCKED.test(u.unit) }));
  } },
  "units.act": { change: true, run: (s, { unit, act }) => {
    V.unit(unit); V.one(act, ["start", "stop", "restart", "enable", "disable"]);
    if (LOCKED.test(unit) && act !== "start") bad("Changing this one could lock you out of the server, so it's only possible in the terminal.");
    return s.need(`sudo -n systemctl ${act} -- ${q(unit)}`, { timeout: 90000 });
  } },
  "units.status": { run: async (s, { unit }) => (await s.run(`systemctl status --no-pager -n 0 -- ${q(V.unit(unit))}; echo; systemctl cat --no-pager -- ${q(unit)}`)).out },
  "cron.read": { run: async (s) => ({ mine: (await s.run("crontab -l 2>/dev/null")).out, system: await s.need("for f in /etc/crontab /etc/cron.d/*; do [ -f \"$f\" ] && echo \"# --- $f\" && grep -vE '^\\s*(#|$)' \"$f\"; done; true") }) },
  "cron.write": { change: true, run: (s, { text }) => s.need(`set -e; mkdir -p ~/.ground-control-backups; chmod 700 ~/.ground-control-backups; crontab -l > ~/.ground-control-backups/crontab-${stamp()} 2>/dev/null || true; crontab -; echo saved`, { input: V.text(text, 200000).replace(/\r/g, "").replace(/\n*$/, "\n") }) },

  /* ---------- storage ---------- */
  "store.docker": { run: async (s) => {
    const o = await s.need(`docker images --no-trunc --format '{{.ID}}\t{{.Repository}}:{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}'; echo ===; docker ps -aq | xargs -r docker inspect -f '{{.Image}}\t{{.Name}}\t{{.State.Running}}'; echo ===; docker volume ls --format '{{.Name}}'; echo ===; docker ps -aq | xargs -r docker inspect -f '{{$n := .Name}}{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}}\t{{$n}}{{println}}{{end}}{{end}}'; echo ===; docker builder du 2>/dev/null | grep -i '^Total' || true`, { timeout: 90000 });
    const [im, ct, vo, mo, bc] = o.split("===\n").map(lines), used = {}, vol = {};
    for (const l of ct) { const [i, n, r] = l.split("\t"); (used[i] ||= []).push({ name: n.slice(1), running: r === "true" }); }
    for (const l of mo) { const [v, n] = l.split("\t"); (vol[v] ||= []).push(n.slice(1)); }
    return { images: im.map((l) => { const [id, name, size, age] = l.split("\t"); return { id, name, size, age, used: used[id] || [] }; }), volumes: vo.map((n) => ({ name: n, used: vol[n] || [] })), cache: bc[0] || "" };
  } },
  "store.sizes": { run: async (s) => lines(await s.need(`docker system df -v --format '{{range .Volumes}}{{.Name}}\t{{.Size}}{{println}}{{end}}'`, { timeout: 240000 })).map((l) => l.split("\t")) },
  "store.df": { run: async (s) => lines(await s.need("df -B1 --output=source,fstype,size,used,avail,target -x tmpfs -x devtmpfs -x overlay -x efivarfs | tail -n +2")).map((l) => l.trim().split(/\s+/)) },
  "store.du": { run: async (s, { path: p }) => lines((await s.run(`sudo -n timeout 100 nice -n 19 ionice -c3 du -xB1 --max-depth=1 -- ${q(V.path(p))} 2>/dev/null | sort -rn | head -n 60`, { timeout: 120000 })).out).map((l) => { const i = l.indexOf("\t"); return [+l.slice(0, i), l.slice(i + 1)]; }) },
  "store.junk": { run: async (s) => (await s.need(`j=$(sudo -n du -sB1 /var/log/journal 2>/dev/null | cut -f1); a=$(du -sB1 /var/cache/apt 2>/dev/null | cut -f1); p=0; for d in ~/.local/share/pnpm/store ~/.npm/_cacache ~/.cache; do [ -d "$d" ] && p=$((p + $(du -sB1 "$d" | cut -f1))); done; echo "\${j:-0} \${a:-0} $p"`, { timeout: 90000 })).trim().split(" ").map(Number) },
  "image.rm": { change: true, run: (s, { image }) => s.need(`docker rmi -- ${q(V.image(image))}`, { timeout: 120000 }) },
  "volume.rm": { change: true, run: (s, { name }) => s.need(`docker volume rm -- ${V.id(name)}`) },

  /* ---------- security ---------- */
  "sec.read": { run: async (s) => {
    const o = await s.need(`sudo -n ufw status numbered 2>&1; echo ===; for j in $(sudo -n fail2ban-client status 2>/dev/null | sed -n 's/.*Jail list:\\s*//p' | tr -d ,); do echo "@$j"; sudo -n fail2ban-client status "$j"; done; echo ===; sudo -n ss -Htulpn; echo ===; last -n 25 -w 2>/dev/null | head -n 25; echo ===; sudo -n grep -h 'Failed password\\|Invalid user' /var/log/auth.log 2>/dev/null | wc -l; echo ===; sudo -n sshd -T 2>/dev/null | grep -E '^(passwordauthentication|permitrootlogin|port|pubkeyauthentication|maxauthtries) '`, { timeout: 90000 });
    const [ufw, f2b, ports, logins, failed, sshd] = o.split("===\n");
    const jails = f2b.split("@").slice(1).map((j) => ({ name: j.split("\n")[0], now: +(/Currently banned:\s*(\d+)/.exec(j)?.[1] || 0), total: +(/Total banned:\s*(\d+)/.exec(j)?.[1] || 0), ips: (/Banned IP list:\s*(.*)/.exec(j)?.[1] || "").split(/\s+/).filter(Boolean) }));
    return { on: /Status: active/.test(ufw), rules: lines(ufw).map((l) => /^\[\s*(\d+)\]\s+(.+?)\s{2,}(\S.*?)\s{2,}(.+)$/.exec(l)).filter(Boolean).map((m) => ({ n: +m[1], to: m[2].trim(), act: m[3], from: m[4].trim() })), jails,
      ports: lines(ports).map((l) => l.trim().split(/\s+/)).map((f) => ({ proto: f[0], at: f[4], by: [...new Set([...(f.slice(6).join(" ")).matchAll(/"([^"]+)"/g)].map((m) => m[1]))].join(", ") })),
      logins: lines(logins).filter((l) => !/^wtmp/.test(l)), failed: +failed.trim() || 0, sshd: Object.fromEntries(lines(sshd).map((l) => l.split(" "))) };
  } },
  "sec.updates": { run: async (s) => lines(await s.need("apt list --upgradable 2>/dev/null | tail -n +2", { timeout: 90000 })).map((l) => { const m = /^([^/]+)\/(\S+)\s+(\S+).*?(?:from: ([^\]]+))?\]?$/.exec(l); return m && { name: m[1], from: m[4] || "", to: m[3], safe: /security/.test(m[2]) }; }).filter(Boolean) },
  "fw.unban": { change: true, run: (s, { jail, ip }) => s.need(`sudo -n fail2ban-client set ${V.id(jail)} unbanip ${V.ip(ip)}`) },
  "fw.ban": { change: true, run: (s, { jail, ip }) => s.need(`sudo -n fail2ban-client set ${V.id(jail)} banip ${V.ip(ip)}`) },
  "fw.add": { change: true, run: (s, { act, port, proto, from }) => {
    V.int(port, 1, 65535); V.one(act, ["allow", "deny"]); V.one(proto, ["tcp", "udp"]);
    if (act === "deny" && port === 22) bad("Port 22 is how this app gets in. Closing it would lock you out.");
    return s.need(`sudo -n ufw ${act} proto ${proto} from ${from ? V.ip(from) : "any"} to any port ${port}`);
  } },
  /* The number of a rule moves when others change, so the rule's text has to match too. */
  "fw.del": { change: true, run: (s, { n, to }) => {
    V.int(n, 1, 999); V.text(to, 200);
    if (/openssh|\b22\b/i.test(to)) bad("That rule lets you in over SSH. Removing it would lock you out.");
    return s.need(`l=$(sudo -n ufw status numbered | grep -E ${q("^\\[ *" + n + "\\]")}); case "$l" in *${q(to)}*) sudo -n ufw --force delete ${n};; *) echo "The rules changed meanwhile. Refresh and try again." >&2; exit 1;; esac`);
  } },

  /* ---------- the machine ---------- */
  "proc.kill": { change: true, run: (s, { pid, force, name }) => {
    V.int(pid, 2, 4194304);
    return s.need(`n=$(cat /proc/${pid}/comm 2>/dev/null) || { echo "That process is already gone." >&2; exit 1; }; [ "$n" = ${q(V.text(name, 64))} ] || { echo "That number belongs to another process now." >&2; exit 1; }; case "$n" in systemd|sshd*|dockerd|containerd) echo "The server needs that one." >&2; exit 1;; esac; sudo -n kill ${force ? "-KILL" : "-TERM"} ${pid}`);
  } },
  "power.reboot": { change: true, run: (s) => s.need("sudo -n shutdown -r +0 'Restarted from Ground Control' 2>&1; true") },

  /* ---------- websites, checked from this computer ---------- */
  "sites.check": { local: true, run: (_, { host }) => site(like(/^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?$/i, "address")(host)) },
};
async function pgq(s, c, db, sql, ro) {
  V.text(sql, 200000);
  if (/^\s*\\/m.test(sql)) bad("Commands that start with a backslash only work in the terminal.");
  const t0 = Date.now(), rows = csv(await s.need(PSQL(c, db, ro), { input: sql.trim().replace(/;*$/, ";") + "\n", timeout: 70000, max: 8e6 }));
  return { rows: rows.slice(0, 1001), more: rows.length > 1001, ms: Date.now() - t0 };
}
function site(host) {
  return new Promise((ok) => {
    const t0 = Date.now(); let cert = null;
    const r = https.request({ host, path: "/", method: "GET", timeout: 15000, agent: false, rejectUnauthorized: false, headers: { "user-agent": "GroundControl" } }, (x) => {
      x.destroy(); ok({ host, code: x.statusCode, ms: Date.now() - t0, to: x.headers.location || "", ...cert });
    });
    r.on("socket", (k) => k.on("secureConnect", () => { const c = k.getPeerCertificate(); cert = { trusted: k.authorized, until: c.valid_to ? Date.parse(c.valid_to) : 0, issuer: c.issuer?.O || "" }; }));
    r.on("timeout", () => r.destroy(new Error("No answer in 15 seconds")));
    r.on("error", (e) => ok({ host, error: e.message.slice(0, 160), ms: Date.now() - t0, ...cert }));
    r.end();
  });
}

/* Longer work, with its output shown as it runs. */
const COMPOSE = { up: "up -d --wait --wait-timeout 300", recreate: "up -d --force-recreate --wait --wait-timeout 300", pull: "pull", update: "pull && docker compose up -d --wait --wait-timeout 300", restart: "restart", stop: "stop", start: "start" };
const jobs = {
  "app.compose": ({ dir, act }) => { V.one(act, Object.keys(COMPOSE)); return `cd ${q(V.path(dir))} && docker compose ${COMPOSE[act]} && docker compose ps`; },
  "app.deploy": ({ name, sha, dir, script, log }) => !script ? DEPLOY({ name, sha, dir, log }) : `p=${q(V.text(script, 300))}; p="\${p/#\\~/$HOME}"; "$p" ${V.id(name)} ${V.sha(sha)} </dev/null`,
  "clean": ({ what }) => {
    const all = {
      images: "echo 'Unused images'; docker image prune -af",
      dangling: "echo 'Image leftovers'; docker image prune -f",
      cache: "echo 'Build cache'; docker builder prune -af",
      apt: "echo 'Update downloads'; sudo -n apt-get clean && echo cleared",
      journal: "echo 'Old system logs'; sudo -n journalctl --vacuum-size=60M 2>&1 | tail -n 2",
      packages: "echo 'Package downloads'; rm -rf -- \"$HOME/.local/share/pnpm/store\" \"$HOME/.npm/_cacache\" && echo cleared",
    };
    if (!Array.isArray(what) || !what.length) bad("Choose something first.");
    return "df -h / | tail -1; " + what.map((w) => all[V.one(w, Object.keys(all))]).join("; ") + "; df -h / | tail -1";
  },
};
/* Output that keeps coming until the window closes. */
const follows = {
  container: ({ id, tail = 300 }) => `docker logs -f --timestamps --tail ${V.int(tail, 0, 20000)} ${V.id(id)}`,
  unit: ({ unit, tail = 300 }) => `sudo -n journalctl -f -o short-iso --no-pager -n ${V.int(tail, 0, 20000)} -u ${q(V.unit(unit))}`,
  system: ({ tail = 300 }) => `sudo -n journalctl -f -o short-iso --no-pager -n ${V.int(tail, 0, 20000)}`,
  file: ({ path: p, tail = 300, root }) => `${S(root)}tail -F -n ${V.int(tail, 0, 20000)} -- ${q(V.path(p))}`,
};

/* Copying files between this computer and the server, and database backups. */
async function upload(srv, local, dir, root, onPct) {
  const size = statSync(local).size, st = createReadStream(local), to = V.path(dir).replace(/\/$/, "") + "/" + V.fname(path.basename(local)); let n = 0;
  st.on("data", (d) => { n += d.length; onPct(size ? n / size : 1); });
  await srv.need(`f=${q(to)}; ${S(root)}test -e "$f" && { cat >/dev/null; echo "Something with that name is already there." >&2; exit 1; }; ${root ? 'sudo -n tee -- "$f.gc-part" >/dev/null' : 'cat > "$f.gc-part"'} && [ "$(${S(root)}stat -c %s -- "$f.gc-part")" = ${size} ] && ${S(root)}mv -- "$f.gc-part" "$f"`, { input: st, timeout: 3600e3 });
}
function download(srv, script, local, onBytes) {
  return new Promise((ok, no) => {
    const part = local + ".part", p = srv.spawn(script), w = createWriteStream(part); let err = "", n = 0;
    p.stdin.end(); p.stdout.on("data", (d) => { n += d.length; onBytes(n); }); p.stdout.pipe(w); p.stderr.on("data", (d) => { if (err.length < 5000) err += d; });
    let code = null, done = false; const end = () => { if (code === null || !done) return; if (code === 0) { renameSync(part, local); ok(n); } else { rmSync(part, { force: true }); no(new Error(err.trim().slice(-500) || "The download failed.")); } };
    w.on("finish", () => { done = true; end(); }); w.on("error", (e) => { p.kill(); no(e); }); p.on("close", (c) => { code = c ?? 1; end(); }); p.on("error", no);
  });
}
const fetches = {
  file: ({ path: p, root }) => `${S(root)}cat -- ${q(V.path(p))}`,
  folder: ({ path: p, root }) => `${S(root)}tar -C ${q(path.posix.dirname(V.path(p)))} -czf - -- ${q(path.posix.basename(p))}`,
  pg: ({ c, db }) => `docker exec ${V.id(c)} sh -c ${q(`exec pg_dump -Fc -U "\${POSTGRES_USER:-postgres}" -d ${q(V.db(db))}`)}`,
  mongo: ({ c, db }) => `docker exec ${V.id(c)} sh -c ${q(`exec mongodump --quiet --archive --gzip \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} --db ${q(V.db(db))}`)}`,
};
const { build, ...gh } = require("./github"); Object.assign(ops, gh);
module.exports = { ops, jobs, follows, fetches, upload, download, V, csv, PG, MG, compose };
