/* The themes to choose from: this app's own first, then the ones from Spacebar (looks.js). */
import MORE from "./looks.js";
export const LOOKS = [
  { id: "launch", name: "Launch", sw: { l: ["#ffe7c4", "#ff5a1f", "#2999f0"], d: ["#0b0c0d", "#ff5a1f", "#ffb020"] } },
  ...MORE,
];
