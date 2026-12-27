/* What our own code keeps on an element of the page, so it can find it again. */
export {};
declare global {
  interface HTMLElement {
    done?: boolean;
    sig?: string;
    t?: string | null;
    moved?: boolean;
    g?: { e: any; n: number; first: any; ids: string[] };
    skip?: boolean;
    extra?: boolean;
  }
}
