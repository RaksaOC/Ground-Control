/* The platform turns these into text by itself; the built-in types only allow text. */
interface Element {
  setAttribute(name: string, value: string | number | boolean): void;
}
interface CSSStyleDeclaration {
  setProperty(name: string, value: string | number | null, priority?: string): void;
}
interface CanvasText {
  fillText(text: string | number, x: number, y: number, maxWidth?: number): void;
  strokeText(text: string | number, x: number, y: number, maxWidth?: number): void;
}
