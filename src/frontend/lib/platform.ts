/* What kind of computer this is, and how its shortcuts are written. */
/* On a Mac shortcuts use Command; elsewhere Ctrl does its work, and what's written on the screen follows. */
export const MAC = /Mac/.test(new URLSearchParams(location.search).get("os") || navigator.platform),
  HERE = MAC ? "this Mac" : "this computer",
  meta = (e: KeyboardEvent | MouseEvent) => (MAC ? e.metaKey : e.ctrlKey);
export const K = (s: string) =>
  MAC || !s
    ? s
    : String(s)
        .replace(/[⌃⌥⇧⌘]+/g, (m) => (/[⌘⌃]/.test(m) ? "Ctrl+" : "") + (m.includes("⌥") ? "Alt+" : "") + (m.includes("⇧") ? "Shift+" : ""))
        .replace(/⌫/g, "Backspace");
