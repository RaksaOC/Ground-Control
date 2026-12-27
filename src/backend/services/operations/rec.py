#!/usr/bin/env python3
# Ground Control's recorder. Only here if you turned it on in Settings. Cron runs it once a minute; it writes one short line and ends.
# It keeps 31 days. Turning it off in the app removes this file, its readings and its cron line.
import json, os, sys, time, socket, http.client, fcntl, glob, re
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "rec"); os.makedirs(D, mode=0o700, exist_ok=True)
if len(sys.argv) > 2 and sys.argv[1] == "--since":
    s = float(sys.argv[2]); names = None
    for f in sorted(glob.glob(D + "/*.jsonl")):
        if os.path.basename(f)[:10] < time.strftime("%Y-%m-%d", time.gmtime(s)): continue
        for l in open(f):
            if l.startswith('{"n"'): names = l; continue
            try: a = json.loads(l)["a"]
            except (ValueError, KeyError): continue
            if a > s:
                if names: sys.stdout.write(names); names = None
                sys.stdout.write(l)
    sys.exit()
lock = open(D + "/lock", "w")
try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError: sys.exit()
def rd(p):
    try:
        with open(p) as f: return f.read()
    except OSError: return ""
class Dock(http.client.HTTPConnection):
    def connect(self): self.sock = socket.socket(socket.AF_UNIX); self.sock.settimeout(20); self.sock.connect("/var/run/docker.sock")
try: d = Dock("localhost"); d.request("GET", "/containers/json?all=1"); cs = json.loads(d.getresponse().read())
except Exception: cs = []
now = time.time(); v = [int(x) for x in rd("/proc/stat").split("\n")[0].split()[1:9]]
net = [0, 0]
for l in rd("/proc/net/dev").splitlines()[2:]:
    n, r = l.split(":"); r = r.split()
    if re.match(r"(e|w)", n.strip()): net[0] += int(r[0]); net[1] += int(r[8])
io = [0, 0]
for l in rd("/proc/diskstats").splitlines():
    f = l.split()
    if os.path.exists("/sys/block/" + f[2]) and not f[2].startswith(("loop", "ram", "dm-", "zram")): io[0] += int(f[5]) * 512; io[1] += int(f[9]) * 512
st = {"a": now, "cpu": [sum(v), v[3] + v[4]], "net": net, "io": io, "c": {}}
try: old = json.load(open(D + "/state.json"))
except Exception: old = None
if old and not 5 < now - old["a"] < 400: old = None
dt = now - old["a"] if old else 1; names, c = [], []
for x in sorted(cs, key=lambda x: (x["Names"] or ["/?"])[0]):
    n = (x["Names"] or ["/?"])[0][1:]; b = f"/sys/fs/cgroup/system.slice/docker-{x['Id']}.scope/"; s = rd(b + "cpu.stat"); k = "x"
    if x["State"] == "running": k = "u" if "(unhealthy)" in x["Status"] else "s" if "health: starting" in x["Status"] else "r"
    elif x["State"] in ("restarting", "paused"): k = "R" if x["State"] == "restarting" else "p"
    if k in "rsu" and not s: k = "g"
    cpu = mem = 0
    if s:
        u = int(s.split()[1]); st["c"][x["Id"][:12]] = u; p = (old or {}).get("c", {}).get(x["Id"][:12]); cpu = round(max(0, u - p) / dt / 1e4, 1) if p is not None else 0
        i = re.search(r"^inactive_file (\d+)", rd(b + "memory.stat"), re.M); mem = round(max(0, int(rd(b + "memory.current") or 0) - int(i[1] if i else 0)) / 1048576)
    names.append(n); c.append([k, cpu, mem])
if old:
    m = {l.split(":")[0]: int(l.split()[1]) * 1024 for l in rd("/proc/meminfo").splitlines()}; s = os.statvfs("/"); dc = max(1, st["cpu"][0] - old["cpu"][0]); r = lambda a, b, i: max(0, round((a[i] - b[i]) / dt))
    row = {"a": round(now), "v": [round(100 * (1 - (st["cpu"][1] - old["cpu"][1]) / dc), 1), round(100 * (1 - m["MemAvailable"] / m["MemTotal"]), 1), (s.f_blocks - s.f_bfree) * s.f_frsize, s.f_bavail * s.f_frsize, float(rd("/proc/loadavg").split()[0]),
        round(100 * (1 - m["SwapFree"] / m["SwapTotal"]), 1) if m["SwapTotal"] else 0, r(net, old["net"], 0), r(net, old["net"], 1), r(io, old["io"], 0), r(io, old["io"], 1), m["MemTotal"], m["SwapTotal"]], "c": c}
    f = D + time.strftime("/%Y-%m-%d.jsonl", time.gmtime(now)); fresh = not os.path.exists(f) or old.get("n") != names; j = lambda o: json.dumps(o, separators=(",", ":")) + "\n"
    with open(f, "a") as o: o.write((j({"n": names}) if fresh else "") + j(row))
    st["n"] = names
    for g in sorted(glob.glob(D + "/*.jsonl"))[:-31]: os.remove(g)
open(D + "/state.tmp", "w").write(json.dumps(st)); os.replace(D + "/state.tmp", D + "/state.json")
