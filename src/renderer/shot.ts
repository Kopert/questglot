import { useState, useSyncExternalStore } from "react";
import type { AppState } from "../shared/state.ts";

/** The picture taken last. It is on screen long before it is encoded and saved. */
export interface Shot {
  id: number;
  picture: OffscreenCanvas;
  /** The same hash as the saved capture has. Null until the picture is encoded. */
  hash: string | null;
}
let last: Shot | null = null;
const listeners = new Set<() => void>();
const publish = (shot: Shot): void => {
  last = shot;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function showShot(picture: OffscreenCanvas): number {
  const id = (last?.id ?? 0) + 1;
  publish({ id, picture, hash: null });
  return id;
}

export async function identifyShot(id: number, png: Uint8Array<ArrayBuffer>): Promise<void> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", png));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (last?.id === id) publish({ ...last, hash });
}

/** The last picture, and whether it still waits for its place among the captures. */
export function useShot(state: AppState | null): { shot: Shot | null; isNew: boolean } {
  const shot = useSyncExternalStore(subscribe, () => last);
  const [seen, setSeen] = useState({ id: 0, count: 0, profile: "", settled: true });
  if (!shot || !state) return { shot, isNew: false };
  const profile = state.profile?.id ?? "";
  if (shot.id !== seen.id) setSeen({ id: shot.id, count: state.count, profile, settled: false });
  else if (!seen.settled && (state.count !== seen.count || profile !== seen.profile || state.problem !== null || state.repeats > 0 || shot.hash === state.capture?.hash)) {
    setSeen({ ...seen, settled: true });
  }
  return { shot, isNew: !seen.settled && shot.id === seen.id && state.index === state.count - 1 };
}
