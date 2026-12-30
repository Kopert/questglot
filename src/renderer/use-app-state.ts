import { useEffect, useState } from "react";
import type { AppState } from "../shared/state.ts";
import { bridge } from "./bridge.ts";

export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    bridge.onState(setState);
    void bridge.state().then((first) => { setState((current) => current ?? first); });
  }, []);
  return state;
}
