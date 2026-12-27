# The server's end of mux.js. Sent over ssh, never saved there, and gone when the connection is.
import os, sys, struct, subprocess, threading, queue, signal

lock, jobs = threading.Lock(), {}
def put(b):
    while b: b = b[os.write(1, b):]
def send(i, k, d=b""):
    with lock: put(struct.pack(">IcI", i, k, len(d)) + d)
def take(n):
    b = b""
    while len(b) < n:
        d = os.read(0, n - len(b))
        if not d: return None
        b += d
    return b

class Job:
    def __init__(self, i, cmd):
        self.i, self.dead, self.q, self.room = i, False, queue.Queue(), {b"O": threading.Semaphore(32), b"X": threading.Semaphore(32)}
        self.p = subprocess.Popen(["bash", "-c", cmd], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        self.t = [threading.Thread(target=self.pump, args=a, daemon=True) for a in ((self.p.stdout, b"O"), (self.p.stderr, b"X"))]
        for t in self.t: t.start()
        threading.Thread(target=self.feed, daemon=True).start(); threading.Thread(target=self.end, daemon=True).start()
    def pump(self, f, k):
        while True:
            d = os.read(f.fileno(), 65536)
            if not d: return
            self.room[k].acquire()
            if not self.dead: send(self.i, k, d)
    def feed(self):
        while True:
            d = self.q.get()
            try:
                if d is None: self.p.stdin.close(); return
                self.p.stdin.write(d); self.p.stdin.flush()
            except OSError: pass
            send(self.i, b"A")
    def end(self):
        for t in self.t: t.join()
        c = self.p.wait(); jobs.pop(self.i, None); send(self.i, b"Q", str(c if c >= 0 else 128 - c).encode())
    def kill(self):
        self.dead = True
        for s in self.room.values():
            for _ in range(4096): s.release()
        try: os.killpg(self.p.pid, signal.SIGHUP); os.killpg(self.p.pid, signal.SIGTERM)
        except OSError: pass

while True:
    h = take(9)
    if h is None: break
    i, k, n = struct.unpack(">IcI", h); d = take(n) if n else b""
    if d is None: break
    if k == b"R":
        try: jobs[i] = Job(i, d.decode())
        except Exception as e: send(i, b"X", str(e).encode()); send(i, b"Q", b"1")
        continue
    j = jobs.get(i)
    if not j: continue
    if k == b"I": j.q.put(d)
    elif k == b"E": j.q.put(None)
    elif k == b"A": j.room[d].release()
    elif k == b"K": j.kill()
for j in list(jobs.values()): j.kill()
os._exit(0)
