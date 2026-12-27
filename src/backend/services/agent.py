# Runs on the server only while the app is connected: sent over ssh, never saved there. It reads small system files and the
# Docker socket, and prints one JSON line at a time. No programs are started for the regular numbers, so it costs next to nothing.
import json, os, sys, time, socket, select, http.client, subprocess, pwd

rate, procs_on, buf = 3.0, False, b""
HZ, PAGE, CORES = os.sysconf("SC_CLK_TCK"), os.sysconf("SC_PAGE_SIZE"), os.cpu_count() or 1

def rd(p):
    try:
        with open(p) as f: return f.read()
    except OSError: return ""
def say(o):
    sys.stdout.write(json.dumps(o, separators=(",", ":")) + "\n"); sys.stdout.flush()

class Dock(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX); self.sock.settimeout(8); self.sock.connect("/var/run/docker.sock")
def docker(path):
    c = Dock("localhost")
    try:
        c.request("GET", path); r = c.getresponse(); return json.loads(r.read()) if r.status == 200 else None
    except Exception: return None
    finally: c.close()

def info():
    osr = dict(l.split("=", 1) for l in rd("/etc/os-release").splitlines() if "=" in l)
    cpu = next((l.split(":", 1)[1].strip() for l in rd("/proc/cpuinfo").splitlines() if l.startswith("model name")), "")
    say({"t": "info", "host": socket.gethostname(), "os": osr.get("PRETTY_NAME", "").strip('"'), "kernel": os.uname().release,
         "arch": os.uname().machine, "cpu": cpu, "cores": CORES, "user": pwd.getpwuid(os.getuid()).pw_name, "home": os.path.expanduser("~")})

def sysinfo():
    def run(*a):
        try: return subprocess.run(a, capture_output=True, text=True, timeout=10).stdout
        except Exception: return ""
    failed = [l.split()[0] for l in run("systemctl", "--failed", "--no-legend", "--plain").splitlines() if l.strip()]
    z = {}
    for p in os.listdir("/proc"):
        if p.isdigit():
            s = rd(f"/proc/{p}/stat")
            if s and s[s.rfind(")") + 2:][:1] == "Z": g = rd(f"/proc/{p}/cgroup"); i = g.find("docker-"); k = g[i + 7:i + 19] if i >= 0 else ""; z[k] = z.get(k, 0) + 1
    say({"t": "sys", "zombies": sorted(z.items(), key=lambda x: -x[1])[:3], "failed": failed, "reboot": os.path.exists("/var/run/reboot-required"), "tz": time.strftime("%Z"), "now": time.time()})

KEEP = ("com.docker.compose.project", "com.docker.compose.project.working_dir", "com.docker.compose.service")
last_ctr = None
def containers():
    global last_ctr
    l = docker("/containers/json?all=1")
    if l is None: say({"t": "nodocker"}); return []
    out = []
    for c in l:
        lb = c.get("Labels") or {}
        out.append({"id": c["Id"][:12], "full": c["Id"], "name": (c["Names"] or ["/?"])[0][1:], "image": c["Image"], "state": c["State"], "status": c["Status"],
            "created": c["Created"], "project": lb.get(KEEP[0], ""), "dir": lb.get(KEEP[1], ""), "service": lb.get(KEEP[2], ""),
            "rules": sorted({v for k, v in lb.items() if k.startswith("traefik.http.routers.") and k.endswith(".rule")}),
            "ports": sorted({f'{p.get("IP","")}:{p["PublicPort"]}->{p["PrivatePort"]}/{p["Type"]}' if p.get("PublicPort") else f'{p["PrivatePort"]}/{p["Type"]}' for p in c.get("Ports") or []}),
            "vols": sum(1 for m in c.get("Mounts") or [] if m.get("Type") == "volume")})
    if out != last_ctr: last_ctr = out; say({"t": "ctr", "list": out})
    return [c["full"] for c in out if c["state"] in ("running", "paused")]

def cpu_now():
    r = []
    for l in rd("/proc/stat").splitlines():
        if not l.startswith("cpu"): break
        v = [int(x) for x in l.split()[1:9]]; r.append((sum(v), v[3] + v[4], v[4], v[7]))
    return r
def net_now():
    rx = tx = 0
    for l in rd("/proc/net/dev").splitlines()[2:]:
        n, v = l.split(":", 1); n = n.strip()
        if n == "lo" or n.startswith(("veth", "br-", "docker")): continue
        v = v.split(); rx += int(v[0]); tx += int(v[8])
    return rx, tx
def io_now():
    r = w = 0
    for l in rd("/proc/diskstats").splitlines():
        v = l.split()
        if os.path.exists("/sys/block/" + v[2]) and not v[2].startswith(("loop", "ram", "dm-", "zram")): r += int(v[5]) * 512; w += int(v[9]) * 512
    return r, w
def ctr_now(ids):
    o = {}
    for i in ids:
        for b in (f"/sys/fs/cgroup/system.slice/docker-{i}.scope/", f"/sys/fs/cgroup/docker/{i}/"):
            s = rd(b + "cpu.stat")
            if s:
                m = int(rd(b + "memory.current") or 0); c = 0
                for l in rd(b + "memory.stat").splitlines():
                    if l.startswith("inactive_file "): c = int(l.split()[1]); break
                o[i] = (int(s.split()[1]), max(0, m - c)); break
    return o
def procs_now():
    o = {}
    for p in os.listdir("/proc"):
        if not p.isdigit(): continue
        s = rd(f"/proc/{p}/stat")
        if not s: continue
        a, b = s.rfind(")"), s.find("("); f = s[a + 2:].split()
        o[p] = (int(f[11]) + int(f[12]), int(f[21]) * PAGE, s[b + 1:a], f[0])
    return o
def procs(a, b, dt):
    l = [(100 * (v[0] - a[p][0]) / HZ / dt if p in a else 0, p, v) for p, v in b.items()]
    top = {x[1]: x for x in sorted(l, key=lambda x: -x[0])[:45]}; top.update({x[1]: x for x in sorted(l, key=lambda x: -x[2][1])[:45]})
    out = []
    for cpu, p, v in top.values():
        try: u = os.stat("/proc/" + p).st_uid
        except OSError: continue
        try: u = pwd.getpwuid(u).pw_name
        except KeyError: u = str(u)
        g = rd(f"/proc/{p}/cgroup"); i = g.find("docker-")
        out.append({"pid": int(p), "name": v[2], "cmd": rd(f"/proc/{p}/cmdline").replace("\0", " ").strip()[:300], "cpu": round(cpu, 1), "mem": v[1], "user": u, "state": v[3], "ctr": g[i + 7:i + 19] if i >= 0 else ""})
    # finished processes nobody cleaned up, and which containers they pile up in
    z = [p for p, v in b.items() if v[3] == "Z"]; by = {}
    for p in z[:4000]:
        g = rd(f"/proc/{p}/cgroup"); i = g.find("docker-"); k = g[i + 7:i + 19] if i >= 0 else "the system"; by[k] = by.get(k, 0) + 1
    say({"t": "procs", "n": len(b), "zombies": len(z), "zby": sorted(by.items(), key=lambda x: -x[1])[:3], "list": out})

info(); ids = containers(); sysinfo()
t0, c0, n0, i0, k0, p0 = time.monotonic(), cpu_now(), net_now(), io_now(), ctr_now(ids), None
last_c = last_s = t0; wait = 1.0
while True:
    end = time.monotonic() + wait
    while True:
        left = end - time.monotonic()
        if left <= 0: break
        if select.select([0], [], [], left)[0]:
            d = os.read(0, 65536)
            if not d: sys.exit(0)
            buf += d
            while b"\n" in buf:
                l, buf = buf.split(b"\n", 1)
                try: m = json.loads(l)
                except ValueError: continue
                if "rate" in m: rate = min(120.0, max(1.0, float(m["rate"]))); end = min(end, time.monotonic() + rate)
                if "procs" in m: procs_on = bool(m["procs"]); p0 = None; end = min(end, time.monotonic() + .6)
                if m.get("now"): last_c = 0; end = min(end, time.monotonic() + .4)
    wait = rate; t = time.monotonic(); dt = max(.2, t - t0)
    if t - last_c >= max(6, rate): ids = containers(); last_c = t
    if t - last_s >= 60: sysinfo(); last_s = t
    c1, n1, i1, k1 = cpu_now(), net_now(), io_now(), ctr_now(ids)
    pct = [round(100 * (1 - (b[1] - a[1]) / max(1, b[0] - a[0])), 1) for a, b in zip(c0, c1)]
    d = max(1, c1[0][0] - c0[0][0]); io = round(100 * (c1[0][2] - c0[0][2]) / d, 1); steal = round(100 * (c1[0][3] - c0[0][3]) / d, 1)
    mi = {l.split(":")[0]: int(l.split()[1]) * 1024 for l in rd("/proc/meminfo").splitlines()}
    s = os.statvfs("/")
    say({"t": "tick", "at": time.time(), "cpu": pct[0], "cores": pct[1:], "io": io, "steal": steal, "load": [float(x) for x in rd("/proc/loadavg").split()[:3]],
         "mem": {"total": mi["MemTotal"], "avail": mi["MemAvailable"], "cache": mi["Cached"] + mi["Buffers"], "swapTotal": mi["SwapTotal"], "swapFree": mi["SwapFree"]},
         "disk": {"total": s.f_blocks * s.f_frsize, "used": (s.f_blocks - s.f_bfree) * s.f_frsize, "avail": s.f_bavail * s.f_frsize},
         "net": [round((n1[0] - n0[0]) / dt), round((n1[1] - n0[1]) / dt)], "rw": [round((i1[0] - i0[0]) / dt), round((i1[1] - i0[1]) / dt)],
         "up": float(rd("/proc/uptime").split()[0]),
         "ctr": {i[:12]: [round((v[0] - k0[i][0]) / dt / 1e4, 1) if i in k0 else 0, v[1]] for i, v in k1.items()}})
    if procs_on:
        p1 = procs_now()
        if p0: procs(p0, p1, dt)
        else: wait = 1.0
        p0 = p1
    t0, c0, n0, i0, k0 = t, c1, n1, i1, k1
