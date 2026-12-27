import path from "node:path";
import { V, bad, like } from "../../core/checks.js";
import { S, json, py, saveScript, stamp } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

export const files = {
  /* ---------- files ---------- */
  "files.list": {
    run: (s, { path: p, root }) =>
      json(
        s,
        S(root) +
          py(`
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
print(json.dumps({"path":os.path.realpath(p),"total":len(l),"list":out}))`) +
          " " +
          q(p === "~" ? "~" : V.path(p)),
      ),
  },
  "files.read": {
    run: async (s, { path: p, root }) => {
      const f = q(V.path(p)),
        b = await s.need(`${S(root)}test -f ${f} || { echo "That isn't a file." >&2; exit 1; }; ${S(root)}head -c 3000001 -- ${f}`, {
          binary: true,
        });
      if (b.length > 3e6) return { big: true };
      if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/i.test(p)) return { image: b.toString("base64") };
      if (b.subarray(0, 8000).includes(0)) return { binary: true };
      return { text: b.toString("utf8") };
    },
  },
  "files.write": { change: true, run: (s, { path: p, root, text }) => s.need(saveScript(V.path(p), root), { input: V.text(text) }) },
  "files.mkdir": { change: true, run: (s, { path: p, root }) => s.need(`${S(root)}mkdir -- ${q(V.path(p))}`) },
  "files.create": {
    change: true,
    run: (s, { path: p, root }) =>
      s.need(
        `f=${q(V.path(p))}; ${S(root)}test -e "$f" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}touch -- "$f"`,
      ),
  },
  "files.move": {
    change: true,
    run: (s, { from, to, root }) =>
      s.need(
        `t=${q(V.path(to))}; ${S(root)}test -e "$t" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}mv -- ${q(V.path(from))} "$t"`,
      ),
  },
  "files.copy": {
    change: true,
    run: (s, { from, to, root }) =>
      s.need(
        `t=${q(V.path(to))}; ${S(root)}test -e "$t" && { echo "Something with that name is already there." >&2; exit 1; }; ${S(root)}cp -a -- ${q(V.path(from))} "$t"`,
        { timeout: 300000 },
      ),
  },
  "files.chmod": {
    change: true,
    run: (s, { path: p, mode, root }) => s.need(`${S(root)}chmod ${like(/^[0-7]{3,4}$/, "permission")(mode)} -- ${q(V.path(p))}`),
  },
  /* Deleting moves things to a trash folder first. */
  "files.trash": {
    change: true,
    run: (s, { paths, root }) => {
      if (!Array.isArray(paths) || !paths.length || paths.length > 500) bad("Choose something first.");
      for (const p of paths)
        if (
          V.path(p).split("/").filter(Boolean).length < 2 ||
          /^\/(etc|usr|boot|bin|sbin|lib|lib64|proc|sys|dev)(\/|$)/.test(path.posix.normalize(p)) ||
          /\/\.\.?(\/|$)/.test(p)
        )
          bad("That's part of the system, so this app won't delete it.");
      return s.need(
        `set -e; t="$HOME/.ground-control-trash/${stamp()}-$RANDOM"; mkdir -p "$t"; chmod 700 "$HOME/.ground-control-trash"; ${S(root)}mv -- ${paths.map(q).join(" ")} "$t/"; echo "$t"`,
      );
    },
  },
  "files.trashInfo": {
    run: async (s) =>
      +(
        await s.need('t="$HOME/.ground-control-trash"; [ -d "$t" ] && (sudo -n du -sb "$t" 2>/dev/null || du -sb "$t") | cut -f1 || echo 0')
      ).trim(),
  },
  "files.emptyTrash": {
    change: true,
    run: (s) =>
      s.need('t="$HOME/.ground-control-trash"; [ -n "$HOME" ] && [ -d "$t" ] && [ ! -L "$t" ] && sudo -n rm -rf -- "$t"; true', {
        timeout: 300000,
      }),
  },
  "files.size": {
    run: async (s, { path: p, root }) =>
      +(await s.need(`${S(root)}nice -n 19 du -sxb -- ${q(V.path(p))} 2>/dev/null | cut -f1`, { timeout: 90000 })),
  },
} satisfies OperationsOf<`files.${string}`>;
