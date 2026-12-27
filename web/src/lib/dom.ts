/* Finding elements, and what the visitor's screen and hand are like. */

/** The first element that fits; the page has it, or the code asking is wrong. */
export const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<E>(s)!;
export const $$ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<E>(s)];
/** The visitor asked for less motion. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** There is a mouse, not a finger. */
export const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
