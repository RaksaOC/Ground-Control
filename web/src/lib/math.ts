/* Sums for moving things. */

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far v is on the way from a to b, from 0 to 1. */
export const span = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const ease = (k: number) => k * k * (3 - 2 * k);
export const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const out = (k: number) => 1 - Math.pow(1 - k, 3);

/** Where something is at time t, between the moments it is told where to be. */
export function kf(t: number, l: [at: number, value: number][]): number;
export function kf(t: number, l: [at: number, value: number[]][]): number[];
export function kf(t: number, l: [at: number, value: any][]) {
  if (t <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++)
    if (t < l[i][0]) {
      const k = ease(span(t, l[i - 1][0], l[i][0])),
        a = l[i - 1][1],
        b = l[i][1];
      return Array.isArray(a) ? a.map((v: number, j: number) => mix(v, b[j], k)) : mix(a, b, k);
    }
  return l.at(-1)![1];
}
