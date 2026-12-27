/* Small pieces of shell that the operations are built from. */
import { q } from "./ssh.js";
import type { RunOptions, Server } from "./ssh.js";

export const S = (root?: boolean) => (root ? "sudo -n " : "");
export const json = async <T>(srv: Server, script: string, o?: RunOptions): Promise<T> => JSON.parse(await srv.need(script, o));
export const lines = (s: string) => s.split("\n").filter(Boolean);
export const py = (code: string) => "python3 -c " + q(code);
export const stamp = () => new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
/* Puts text in a file: a dated copy of the old one is kept beside it, and owner and permissions stay as they were. */
export const saveScript = (
  p: string,
  root?: boolean,
  check = "",
) => `set -e; f=${q(p)}; t=$(mktemp); trap 'rm -f "$t"' EXIT; cat > "$t"; b="$f.gc-${stamp()}.bak"; had=0
if ${S(root)}test -e "$f"; then ${S(root)}cp -p -- "$f" "$b"; had=1; fi
${root ? 'sudo -n tee -- "$f" < "$t" >/dev/null' : 'cat "$t" > "$f"'}
${check ? `if ! m=$(${check} 2>&1); then if [ $had = 1 ]; then ${S(root)}cp -p -- "$b" "$f"; ${S(root)}rm -f -- "$b"; fi; printf '%s' "$m" >&2; exit 9; fi` : ""}
echo saved`;
