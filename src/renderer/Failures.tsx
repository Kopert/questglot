import type { AppState } from "../shared/state.ts";
import { bridge } from "./bridge.ts";

const NOT_DELETED = {
  capture: "The capture could not be deleted. It is still on the disk.",
  game: "The game could not be deleted. Some of it may still be on the disk.",
};

/** What went wrong outside of capturing and translating. Settings covers the window, so it shows these as well. */
export function Failures({ state }: { state: AppState }) {
  return (
    <>
      {state.unsaved ? (
        <div className="notice" role="alert">
          <p>Changes could not be saved and may be lost. Is the disk full?</p>
          <button onClick={() => { void bridge.command({ type: "save-again" }); }}>Try again</button>
        </div>
      ) : null}
      {state.settingsReset ? (
        <div className="notice" role="alert">
          <p>{state.settingsReset === "all" ? "The settings were damaged and had to be reset." : "Some settings were damaged and had to be reset. Please check them."}</p>
          <button onClick={() => { void bridge.command({ type: "settings-reset-seen" }); }}>OK</button>
        </div>
      ) : null}
      {state.onTopFailed ? (
        <div className="notice" role="alert">
          <p>{state.onTop ? "“On top” could not be switched off." : "“On top” could not be switched on."}</p>
          <button onClick={() => { void bridge.command({ type: "set-on-top", on: !state.onTop }); }}>Try again</button>
          <button onClick={() => { void bridge.command({ type: "leave-on-top" }); }}>Leave it</button>
        </div>
      ) : null}
      {state.notDeleted ? (
        <div className="notice" role="alert">
          <p>{NOT_DELETED[state.notDeleted]}</p>
          <button onClick={() => { void bridge.command({ type: "not-deleted-seen" }); }}>OK</button>
        </div>
      ) : null}
    </>
  );
}
