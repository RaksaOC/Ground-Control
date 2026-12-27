/* Numbers, dates and text as people read them. */
export const bytes = (n: number | null | undefined, d?: number) => {
  if (n == null || isNaN(n)) return "–";
  let i = 0;
  n = +n;
  while (Math.abs(n) >= 1000 && i < 5) {
    n /= 1024;
    i++;
  }
  return (i && n < 100 ? n.toFixed(d ?? 1) : Math.round(n)) + " " + ["B", "KB", "MB", "GB", "TB", "PB"][i];
};
export const pct = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n)) + "%";
export const num = (n: number | string) => Number(n).toLocaleString("en");
export const span = (s: number) => {
  s = Math.max(0, Math.round(s));
  const d = Math.floor(s / 86400),
    H = Math.floor(s / 3600) % 24,
    m = Math.floor(s / 60) % 60;
  return d ? `${d}d ${H}h` : H ? `${H}h ${m}m` : m ? `${m}m` : s + "s";
};
export const when = (t: number | string) => {
  const d = new Date(t),
    n = new Date();
  return d.toDateString() === n.toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}) }) +
        " " +
        d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};
export const strip = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "").replace(/[^\n]*\r(?!\n)/g, "");
