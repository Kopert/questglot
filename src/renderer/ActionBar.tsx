import type { AppState } from "../shared/state.ts";
import { run } from "./actions.ts";
import { CaptureButtons } from "./CaptureButtons.tsx";

export function ActionBar({ state }: { state: AppState }) {
  const { index, count, waiting, overlay, damaged, capture } = state;
  const ready = state.profile !== null && state.streaming;
  return (
    <nav className="actions" aria-label="Actions">
      <div className="buttons">
        <button aria-label="Previous" disabled={index <= 0} onClick={() => { run("previous"); }}>‹</button>
        <button className="primary" disabled={!ready} title={ready ? "" : "First choose a game and its window"} onClick={() => { run("capture"); }}>Capture</button>
        <button aria-label="Next" disabled={index >= count - 1} onClick={() => { run("next"); }}>›</button>
        <button aria-pressed={overlay} title="Show the translation over the picture" onClick={() => { run("view"); }}>View</button>
      </div>
      <div className="count">
        <span>{`${String(index + 1)} / ${String(count)}${waiting > 0 ? ` · ${String(waiting)} waiting` : ""}`}</span>
        {state.repeats > 0 ? <span key={state.repeats} className="repeat" role="status" title="It was not translated again.">Same picture as before</span> : null}
        {capture ? <CaptureButtons key={capture.id} capture={capture} /> : null}
      </div>
      {damaged > 0 ? <p className="count">{`${String(damaged)} damaged ${damaged === 1 ? "capture was" : "captures were"} skipped`}</p> : null}
    </nav>
  );
}
