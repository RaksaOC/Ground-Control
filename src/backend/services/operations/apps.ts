import type { NewApp } from "../../../models/ops.js";
import { V, bad, like } from "../../core/checks.js";
import { json, lines, py, saveScript } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

/* The compose file for a new app. With a Traefik on the server it gets a web address and a certificate, in the words that Traefik uses
   (setup.js reads them from the server). Without one it opens a port. */
const APP = like(/^[a-z][a-z0-9-]{1,40}$/, "name"),
  HOSTN = like(/^(?=.{4,200}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/, "address");
export function compose({ name, image, host, port, out, mem, env, proxy: p }: NewApp) {
  APP(name);
  V.image(image);
  const l = [
    `# ${name}: made with Ground Control.`,
    `name: ${name}`,
    "services:",
    `  ${name}:`,
    `    image: ${image}`,
    `    container_name: ${name}`,
    "    restart: unless-stopped",
    "    init: true",
  ];
  if (mem) l.push(`    mem_limit: ${V.int(mem, 32, 65536)}m`);
  if (env) l.push("    env_file:", "    - .env");
  const net = p?.net && V.word(p.net);
  if (net) l.push("    networks:", "    - " + net);
  if (host) {
    if (!net) bad("There is no Traefik on this server to give the app a web address.");
    HOSTN(host);
    V.int(port, 1, 65535);
    const web = V.word(p!.web),
      secure = V.word(p!.secure);
    l.push(
      "    labels:",
      "    - traefik.enable=true",
      ...[
        `middlewares.${name}-https.redirectscheme.scheme=https`,
        `routers.${name}-http.entryPoints=${web}`,
        `routers.${name}-http.middlewares=${name}-https`,
        `routers.${name}-http.rule=Host(\`${host}\`)`,
        `routers.${name}-http.service=${name}`,
        `routers.${name}.entryPoints=${secure}`,
        `routers.${name}.rule=Host(\`${host}\`)`,
        `routers.${name}.service=${name}`,
        `routers.${name}.tls=true`,
        ...(p!.resolver ? [`routers.${name}.tls.certresolver=${V.word(p!.resolver)}`] : []),
        `services.${name}.loadbalancer.server.port=${port}`,
      ].map((x) => "    - traefik.http." + x),
      ...(p!.label ? [`    - ${V.word(p!.label)}=${name}`] : []),
      "    expose:",
      `    - '${port}'`,
    );
  } else if (out) l.push("    ports:", `    - "${V.int(out, 1, 65535)}:${V.int(port, 1, 65535)}"`);
  return l.concat(net ? ["networks:", `  ${net}:`, "    external: true", `    name: ${net}`] : [], "").join("\n");
}
const TROUBLE = "error|exception|fatal|panic|critical";
export const apps = {
  /* ---------- apps: compose folders ---------- */
  "app.list": {
    run: (s, { stacks, script, log }) =>
      json(
        s,
        py(`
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
print(json.dumps({"apps":out,"deploy":("script" if os.access(os.path.expanduser(sys.argv[2]),os.X_OK) else "") if sys.argv[2] else "own"}))`) +
          ` ${q(stacks)} ${q(script)} ${q(log)}`,
      ),
  },
  "app.pause": { change: true, run: (s, { dir, on }) => s.need(`cd ${q(V.path(dir))} && ${on ? "touch PAUSED" : "rm -f PAUSED"}`) },
  "app.history": {
    run: async (s, { name, log }) =>
      lines(
        await s.need(`p=${q(log)}; p="\${p/#\\~/$HOME}"; grep -F -- ${q(" " + V.id(name) + ": ")} "$p" 2>/dev/null | tail -n 60 || true`),
      ),
  },
  "app.versions": {
    run: async (s, { image }) =>
      lines(await s.need(`docker images ${q(V.image(image))} --format '{{.Tag}}\t{{.CreatedSince}}\t{{.Size}}'`)).map((l) => l.split("\t")),
  },
  "app.save": {
    change: true,
    run: (s, { dir, file, text }) => {
      const d = V.path(dir),
        f = V.one(file, ["compose.yaml", "docker-compose.yml", "docker-compose.yaml", "compose.yml", ".env"]);
      return s.need(saveScript(d + "/" + f, false, `(cd ${q(d)} && docker compose config -q)`), { input: V.text(text) });
    },
  },

  "app.preview": { local: true, run: (_, a) => compose(a) },
  "app.create": {
    change: true,
    run: (s, a) => {
      const y = compose(a),
        env = V.text(a.env || "", 200000);
      return s.need(
        `set -e; r=${q(a.stacks)}; d="\${r/#\\~/$HOME}/${a.name}"; [ -e "$d" ] && { echo "There is already an app with that name." >&2; exit 1; }; mkdir -p "$d"; cd "$d"; printf %s ${q(y)} > compose.yaml; umask 077; cat > .env; if ! m=$(docker compose config -q 2>&1); then rm -f compose.yaml .env; cd ..; rmdir "$d"; printf '%s' "$m" >&2; exit 9; fi; echo "$d"`,
        { input: env },
      );
    },
  },
  /* How often its containers logged trouble since a moment. */
  "app.errors": {
    run: async (s, { dir, since }) =>
      +(await s.need(
        `n=0; for c in $(docker ps -q --filter label=com.docker.compose.project.working_dir=${q(V.path(dir))}); do n=$((n + $(timeout 20 docker logs --since ${V.int(since, 1, 4e9)} "$c" 2>&1 | head -c 20000000 | grep -ciE ${q(TROUBLE)}))); done; echo $n`,
      )),
  },
} satisfies OperationsOf<`app.${string}`>;
