import type { Bridge } from "../shared/bridge.ts";

declare global {
  interface Window {
    readonly questglot: Bridge;
  }
}
export const bridge = window.questglot;
