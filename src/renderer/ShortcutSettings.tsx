import { useEffect, useState } from "react";
import { acceleratorFromKey, checkAccelerator } from "../shared/accelerator.ts";
import type { AppState, ShortcutState } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";
import { ACTIONS, ACTION_NAMES } from "./actions.ts";
import { bridge } from "./bridge.ts";

const REFUSED = {
  "console-switch": "Linux switches to a text console on Ctrl+Alt+F1 to F12, so these cannot be used.",
  duplicate: "This shortcut is already used for another action.",
  invalid: "Use Ctrl, Alt or the Super key together with a letter, a number or another key.",
};
const STATES: Record<ShortcutState, string> = {
  unset: "Not set",
  waiting: "Press it now to check that it works.",
  working: "Works",
  failed: "No key press arrived. Another program may be using it.",
};
declare global {
  interface Navigator {
    readonly keyboard?: { getLayoutMap: () => Promise<ReadonlyMap<string, string>> };
  }
}
const readable = (accelerator: string): string => accelerator.replace("Control", "Ctrl");

function Row({ action, state }: { action: Action; state: AppState }) {
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { accelerator, state: works } = state.shortcuts[action];
  useEffect(() => {
    if (!recording) return undefined;
    let layout: ReadonlyMap<string, string> | undefined;
    navigator.keyboard?.getLayoutMap().then((map) => { layout = map; }, () => undefined);
    const listen = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") { setRecording(false); return; }
      const pressed = acceleratorFromKey(event, layout);
      if (pressed === null) return;
      setRecording(false);
      const others = ACTIONS.flatMap((other) => (other === action ? [] : (state.shortcuts[other].accelerator ?? [])));
      const check = checkAccelerator(pressed, state.system.platform, state.system.wayland, others);
      setMessage(check.ok ? (check.warning ? "F-keys are often mixed up on this desktop. Another key is safer." : null) : REFUSED[check.reason]);
      if (check.ok) void bridge.command({ type: "set-shortcut", action, accelerator: pressed });
    };
    window.addEventListener("keydown", listen, true);
    return () => { window.removeEventListener("keydown", listen, true); };
  }, [recording, action, state.shortcuts, state.system]);
  return (
    <fieldset className="shortcut">
      <legend>{ACTION_NAMES[action]}</legend>
      {accelerator ? <kbd>{readable(accelerator)}</kbd> : null}
      <button onClick={() => { setMessage(null); setRecording(true); }}>{recording ? "Press the keys…" : "Set"}</button>
      {accelerator ? <button onClick={() => { setMessage(null); void bridge.command({ type: "set-shortcut", action, accelerator: null }); }}>Clear</button> : null}
      <span className={works === "failed" ? "warning" : "quiet"}>{STATES[works]}</span>
      {message ? <p className="warning">{message}</p> : null}
    </fieldset>
  );
}

export function ShortcutSettings({ state }: { state: AppState }) {
  const kde = state.system.kde && state.system.wayland;
  return (
    <section>
      <h3>Shortcuts</h3>
      <p className="quiet">They work while the game has the focus.{kde ? " KDE asks once for each change: accept its window." : ""}</p>
      {ACTIONS.map((action) => <Row key={action} action={action} state={state} />)}
      {kde ? <button onClick={() => { void bridge.command({ type: "remove-leftover-shortcuts" }); }}>Remove leftover shortcuts</button> : null}
    </section>
  );
}
