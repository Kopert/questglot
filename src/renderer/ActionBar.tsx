import type { AppState } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";
import { bridge } from "./bridge.ts";

const run = (action: Action): void => { void bridge.command({ type: "run", action }); };

export function ActionBar({ state }: { state: AppState }) {
  const { index, count, waiting, overlay, damaged } = state;
  return (
    <nav className="actions" aria-label="Actions">
      <div className="buttons">
        <button aria-label="Previous" disabled={index <= 0} onClick={() => { run("previous"); }}>‹</button>
        <button className="primary" onClick={() => { run("capture"); }}>Capture</button>
        <button aria-label="Next" disabled={index >= count - 1} onClick={() => { run("next"); }}>›</button>
        <button aria-pressed={overlay} title="Show the translation over the picture" onClick={() => { run("view"); }}>View</button>
      </div>
      <p className="count">{`${String(index + 1)} / ${String(count)}${waiting > 0 ? ` · ${String(waiting)} waiting` : ""}`}</p>
      {damaged > 0 ? <p className="count">{`${String(damaged)} damaged ${damaged === 1 ? "capture was" : "captures were"} skipped`}</p> : null}
    </nav>
  );
}
