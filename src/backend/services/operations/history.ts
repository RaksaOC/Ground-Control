import path from "node:path";
import { readFileSync } from "node:fs";
import { V } from "../../core/checks.js";
import { json, py } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

const REC = "$HOME/.ground-control",
  MARK = "# ground-control-recorder";
export const history = {
  /* ---------- how things hang together, and what happened ---------- */
  /* Who uses whom, read from the host names in each container's settings. Only the names of the settings are sent back, never their values. */
  "map.read": {
    run: (s) =>
      json(
        s,
        py(`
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
print(json.dumps(out))`),
      ),
  },
  /* What the server itself remembers of the last 31 days: deploys, containers stopping, memory running out, restarts, failed services. */
  "past.read": {
    run: (s, { log = "~/.ground-control/deploy.log" }) =>
      json(
        s,
        py(`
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
print(json.dumps(sorted(out,key=lambda e:e["t"])[-600:]))`) +
          " " +
          q(log),
        { timeout: 90000 },
      ),
  },
  "ctr.tail": {
    run: async (s, { id, n = 60 }) => (await s.run(`docker logs --tail ${V.int(n, 1, 400)} ${V.id(id)} 2>&1 | cut -c1-600`)).out,
  },
  "rec.status": {
    run: async (s) =>
      (await s.need(`crontab -l 2>/dev/null | grep -qF ${q(MARK)} && echo on || echo off; du -sb "${REC}/rec" 2>/dev/null | cut -f1`))
        .trim()
        .split("\n"),
  },
  "rec.on": {
    change: true,
    run: (s) =>
      s.need(
        `set -e; mkdir -p "${REC}"; chmod 700 "${REC}"; cat > "${REC}/rec.py"; python3 "${REC}/rec.py"; (crontab -l 2>/dev/null | grep -vF ${q(MARK)} || true; echo "* * * * * python3 ${REC}/rec.py >/dev/null 2>&1 ${MARK}") | crontab -; echo on`,
        { input: readFileSync(path.join(__dirname, "rec.py"), "utf8") },
      ),
  },
  "rec.off": {
    change: true,
    run: (s) =>
      s.need(
        `crontab -l 2>/dev/null | grep -vF ${q(MARK)} | crontab -; rm -rf -- "${REC}/rec" "${REC}/rec.py"; rmdir "${REC}" 2>/dev/null; echo off`,
      ),
  },
  "rec.since": {
    run: (s, { since }) =>
      s.need(`[ -f "${REC}/rec.py" ] && python3 "${REC}/rec.py" --since ${V.int(since, 0, 4e9)} || true`, { timeout: 60000, max: 60e6 }),
  },
} satisfies OperationsOf<"map.read" | "past.read" | "ctr.tail" | `rec.${string}`>;
