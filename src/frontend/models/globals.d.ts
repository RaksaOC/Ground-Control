import type { Bridge } from "../../models/bridge.js";
declare global {
  interface Window {
    gc?: Bridge;
  }
}
