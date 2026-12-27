/* Every value from the window is checked here before it goes into a command. */
export const bad = (m: string): never => {
  throw new Error(m);
};
export const like =
  (re: RegExp, what: string) =>
  (v: unknown): string =>
    typeof v === "string" && re.test(v) ? v : bad("That " + what + " doesn't look right.");
export const V = {
  id: like(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/, "name"),
  image: like(/^[A-Za-z0-9][A-Za-z0-9_./:@-]{0,300}$/, "image"),
  unit: like(/^[A-Za-z0-9][A-Za-z0-9_.@\\:-]{0,200}\.(service|timer|socket)$/, "service"),
  sha: like(/^[0-9a-f]{7,40}$/, "version"),
  tag: like(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/, "version"),
  word: like(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/, "proxy setting"),
  db: like(/^[^\0-\x1f'"\\]{1,100}$/, "database name"),
  path: (v: unknown): string =>
    typeof v === "string" && v.startsWith("/") && v.length < 4000 && !/[\0\n]/.test(v) ? v : bad("That path doesn't look right."),
  fname: (v: unknown): string =>
    typeof v === "string" && v && v.length < 250 && !/[\0\n/]/.test(v) && v !== "." && v !== ".." ? v : bad("That name can't be used."),
  ip: like(/^[0-9a-fA-F:.]{3,45}$/, "address"),
  int: (v: unknown, lo: number, hi: number): number =>
    Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : bad("That number is out of range."),
  one: <T extends string>(v: string, list: readonly T[]): T =>
    list.includes(v as T) ? (v as T) : bad("That isn't something this app can do."),
  text: (v: unknown, max = 4e6): string => (typeof v === "string" && Buffer.byteLength(v) <= max ? v : bad("That's too long.")),
};
