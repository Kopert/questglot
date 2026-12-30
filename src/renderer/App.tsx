import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import type { Problem } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { startStream } from "./stream.ts";
import { useAppState } from "./use-app-state.ts";
import { WindowPicker } from "./WindowPicker.tsx";

const PROBLEMS: Record<Problem, string> = {
  "no-window": "Choose the game window first",
  "no-profile": "Create a game profile first",
  "no-account": "Choose a Claude account first",
  "no-picture": "No picture came from the game window. Try choosing it again.",
  "save-failed": "The capture could not be saved. Is the disk full?",
};
const run = (action: Action): void => { void bridge.command({ type: "run", action }); };

export function App() {
  const state = useAppState();
  const [sources, setSources] = useState<Source[] | null>(null);
  if (!state) return null;
  const pickWindow = async (): Promise<void> => {
    const list = await bridge.sources();
    if (list) setSources(list);
    else await startStream();
  };
  return (
    <main>
      <button onClick={() => { void pickWindow(); }}>Window…</button>
      {sources ? <WindowPicker sources={sources} onClose={() => { setSources(null); }} /> : null}
      <button onClick={() => { run("previous"); }}>Previous</button>
      <button onClick={() => { run("capture"); }}>Capture</button>
      <button onClick={() => { run("next"); }}>Next</button>
      <button aria-pressed={state.overlay} onClick={() => { run("view"); }}>View</button>
      {state.problem ? <p role="alert">{PROBLEMS[state.problem]}</p> : null}
      {state.capture?.result?.blocks.map((block, i) => <div key={i}><p>{block.source}</p><p>{block.translation}</p></div>)}
    </main>
  );
}
