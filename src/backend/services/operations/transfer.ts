import path from "node:path";
import { createReadStream, createWriteStream, renameSync, rmSync, statSync } from "node:fs";
import type { DownloadKind, Downloads } from "../../../models/ops.js";
import { V } from "../../core/checks.js";
import { S } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { Server } from "../../core/ssh.js";

/* Copying files between this computer and the server, and database backups. */
export async function upload(srv: Server, local: string, dir: string, root: boolean | undefined, onPct: (share: number) => void) {
  const size = statSync(local).size,
    st = createReadStream(local),
    to = V.path(dir).replace(/\/$/, "") + "/" + V.fname(path.basename(local));
  let n = 0;
  st.on("data", (d) => {
    n += d.length;
    onPct(size ? n / size : 1);
  });
  await srv.need(
    `f=${q(to)}; ${S(root)}test -e "$f" && { cat >/dev/null; echo "Something with that name is already there." >&2; exit 1; }; ${root ? 'sudo -n tee -- "$f.gc-part" >/dev/null' : 'cat > "$f.gc-part"'} && [ "$(${S(root)}stat -c %s -- "$f.gc-part")" = ${size} ] && ${S(root)}mv -- "$f.gc-part" "$f"`,
    { input: st, timeout: 3600e3 },
  );
}
export function download(srv: Server, script: string, local: string, onBytes: (bytes: number) => void) {
  return new Promise<number>((ok, no) => {
    const part = local + ".part",
      p = srv.spawn(script),
      w = createWriteStream(part);
    let err = "",
      n = 0;
    p.stdin.end();
    p.stdout.on("data", (d) => {
      n += d.length;
      onBytes(n);
    });
    p.stdout.pipe(w);
    p.stderr.on("data", (d) => {
      if (err.length < 5000) err += d;
    });
    let code: number | null = null,
      done = false;
    const end = () => {
      if (code === null || !done) return;
      if (code === 0) {
        renameSync(part, local);
        ok(n);
      } else {
        rmSync(part, { force: true });
        no(new Error(err.trim().slice(-500) || "The download failed."));
      }
    };
    w.on("finish", () => {
      done = true;
      end();
    });
    w.on("error", (e) => {
      p.kill();
      no(e);
    });
    p.on("close", (c) => {
      code = c ?? 1;
      end();
    });
    p.on("error", no);
  });
}
export const fetches: { [K in DownloadKind]: (args: Downloads[K]) => string } = {
  file: ({ path: p, root }) => `${S(root)}cat -- ${q(V.path(p))}`,
  folder: ({ path: p, root }) => `${S(root)}tar -C ${q(path.posix.dirname(V.path(p)))} -czf - -- ${q(path.posix.basename(p))}`,
  pg: ({ c, db }) => `docker exec ${V.id(c)} sh -c ${q(`exec pg_dump -Fc -U "\${POSTGRES_USER:-postgres}" -d ${q(V.db(db))}`)}`,
  mongo: ({ c, db }) =>
    `docker exec ${V.id(c)} sh -c ${q(`exec mongodump --quiet --archive --gzip \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} --db ${q(V.db(db))}`)}`,
};
