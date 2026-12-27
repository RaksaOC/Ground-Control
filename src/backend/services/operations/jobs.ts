import type { FollowName, Follows, JobName, Jobs } from "../../../models/ops.js";
import { V, bad } from "../../core/checks.js";
import { S } from "../../core/shell.js";
import { q } from "../../core/ssh.js";

/* Deploying without a script of your own: put the version in the compose file, pull it, start it, and go back by itself when it doesn't become healthy. */
const DEPLOY = ({
  name,
  sha,
  dir,
  log,
}: Jobs["app.deploy"] & {
  log?: string;
}) => `set -u; n=${V.id(name)}; tag=${V.tag(sha)}; L=${q(V.text(log || "~/.ground-control/deploy.log", 300))}; L="\${L/#\\~/$HOME}"; mkdir -p "$(dirname "$L")"; say() { echo "$1"; echo "$(date '+%F %T') $n: $1" >> "$L"; }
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
/* Longer work, with its output shown as it runs. */
const COMPOSE: Record<string, string> = {
  up: "up -d --wait --wait-timeout 300",
  recreate: "up -d --force-recreate --wait --wait-timeout 300",
  pull: "pull",
  update: "pull && docker compose up -d --wait --wait-timeout 300",
  restart: "restart",
  stop: "stop",
  start: "start",
};
export const jobs: { [K in JobName]: (args: Jobs[K] & { script?: string; log?: string }) => string } = {
  "app.compose": ({ dir, act }) => {
    V.one(act, Object.keys(COMPOSE));
    return `cd ${q(V.path(dir))} && docker compose ${COMPOSE[act]} && docker compose ps`;
  },
  "app.deploy": ({ name, sha, dir, script, log }) =>
    !script
      ? DEPLOY({ name, sha, dir, log })
      : `p=${q(V.text(script, 300))}; p="\${p/#\\~/$HOME}"; "$p" ${V.id(name)} ${V.sha(sha)} </dev/null`,
  clean: ({ what }) => {
    const all: Record<string, string> = {
      images: "echo 'Unused images'; docker image prune -af",
      dangling: "echo 'Image leftovers'; docker image prune -f",
      cache: "echo 'Build cache'; docker builder prune -af",
      apt: "echo 'Update downloads'; sudo -n apt-get clean && echo cleared",
      journal: "echo 'Old system logs'; sudo -n journalctl --vacuum-size=60M 2>&1 | tail -n 2",
      packages: 'echo \'Package downloads\'; rm -rf -- "$HOME/.local/share/pnpm/store" "$HOME/.npm/_cacache" && echo cleared',
    };
    if (!Array.isArray(what) || !what.length) bad("Choose something first.");
    return "df -h / | tail -1; " + what.map((w) => all[V.one(w, Object.keys(all))]).join("; ") + "; df -h / | tail -1";
  },
};
/* Output that keeps coming until the window closes. */
export const follows: { [K in FollowName]: (args: Follows[K]) => string } = {
  container: ({ id, tail = 300 }) => `docker logs -f --timestamps --tail ${V.int(tail, 0, 20000)} ${V.id(id)}`,
  unit: ({ unit, tail = 300 }) => `sudo -n journalctl -f -o short-iso --no-pager -n ${V.int(tail, 0, 20000)} -u ${q(V.unit(unit))}`,
  system: ({ tail = 300 }) => `sudo -n journalctl -f -o short-iso --no-pager -n ${V.int(tail, 0, 20000)}`,
  file: ({ path: p, tail = 300, root }) => `${S(root)}tail -F -n ${V.int(tail, 0, 20000)} -- ${q(V.path(p))}`,
};
