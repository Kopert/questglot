import { useEffect, useState } from "react";
import { acceleratorFromKey, checkAccelerator } from "../shared/accelerator.ts";
import type { AppState } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";
import { ACTIONS, ACTION_NAMES } from "./actions.ts";
import { bridge } from "./bridge.ts";

const REFUSED = {
  "console-switch": "Linux switches to a text console on Ctrl+Alt+F1 to F12, so these cannot be used.",
  duplicate: "This shortcut is already used for another action.",
  invalid: "Use Ctrl, Alt or the Super key together with another key, or an F-key alone.",
  key: "This key cannot be used.",
};
const MODIFIER_KEYS = ["Control", "Alt", "AltGraph", "Shift", "Meta"];
declare global {
  interface Navigator {
    readonly keyboard?: { getLayoutMap: () => Promise<ReadonlyMap<string, string>> };
  }
}
const readable = (accelerator: string): string => accelerator.replace("Control", "Ctrl").replace("Return", "Enter");

/** Waits for a key press while `active`, and reports it as a shortcut. Null means that the key cannot be used. */
function useKeyPress(active: boolean, onPress: (accelerator: string | null) => void, onCancel: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    let layout: ReadonlyMap<string, string> | undefined;
    navigator.keyboard?.getLayoutMap().then((map) => { layout = map; }, () => undefined);
    const listen = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") onCancel();
      else if (!MODIFIER_KEYS.includes(event.key)) onPress(acceleratorFromKey(event, layout));
    };
    window.addEventListener("keydown", listen, true);
    window.addEventListener("blur", onCancel);
    return () => {
      window.removeEventListener("keydown", listen, true);
      window.removeEventListener("blur", onCancel);
    };
  }, [active, onPress, onCancel]);
}

function Row({ action, state, recording, message, onToggle, onClear }: {
  action: Action; state: AppState; recording: boolean; message: string | null; onToggle: () => void; onClear: () => void;
}) {
  const { accelerator, state: works, presses } = state.shortcuts[action];
  // Only presses made while this page is open light it up.
  const [before, setBefore] = useState(presses);
  if (presses < before) setBefore(presses);
  return (
    <fieldset className="shortcut">
      <legend>{ACTION_NAMES[action]}</legend>
      {presses > before ? <span key={presses} className="flash" data-testid="flash" data-presses={presses} /> : null}
      {accelerator ? <kbd>{readable(accelerator)}</kbd> : <span className="quiet">Not set</span>}
      <button className={recording ? "primary" : ""} title={recording ? "Click again or press Esc to cancel" : ""} onClick={onToggle}>{recording ? "Press the keys…" : "Set"}</button>
      {accelerator && !recording ? <button onClick={onClear}>Clear</button> : null}
      {message ?? (works === "refused" ? "Another program uses this shortcut." : null) ? <p className="warning">{message ?? "Another program uses this shortcut."}</p> : null}
    </fieldset>
  );
}

export function ShortcutSettings({ state }: { state: AppState }) {
  const [recording, setRecording] = useState<{ action: Action; presses: Record<Action, number> } | null>(null);
  const [message, setMessage] = useState<{ action: Action; text: string } | null>(null);
  const { shortcuts, system } = state;
  const refuse = (action: Action, reason: keyof typeof REFUSED): void => { setMessage({ action, text: REFUSED[reason] }); };

  // Keys that already are a shortcut may arrive only as that shortcut, and never as a key press in this window.
  const arrived = recording && ACTIONS.find((action) => shortcuts[action].presses > recording.presses[action]);
  if (recording && arrived) {
    setRecording(null);
    if (arrived !== recording.action) refuse(recording.action, "duplicate");
  }
  useKeyPress(recording !== null, (pressed) => {
    if (!recording) return;
    const { action } = recording;
    setRecording(null);
    if (pressed === null) { refuse(action, "key"); return; }
    if (pressed === shortcuts[action].accelerator && shortcuts[action].state === "set") return;
    const others = ACTIONS.flatMap((other) => (other === action ? [] : (shortcuts[other].accelerator ?? [])));
    const check = checkAccelerator(pressed, system.platform, system.wayland, others);
    if (!check.ok) { refuse(action, check.reason); return; }
    if (check.warning) setMessage({ action, text: "F-keys are often mixed up on this desktop. Another key is safer." });
    void bridge.command({ type: "set-shortcut", action, accelerator: pressed });
  }, () => { setRecording(null); });

  // Meanwhile a shortcut pressed in this window is only tried out.
  useEffect(() => {
    void bridge.command({ type: "settings-open", open: true });
    return () => { void bridge.command({ type: "settings-open", open: false }); };
  }, []);

  const toggle = (action: Action): void => {
    setMessage(null);
    const presses = { capture: shortcuts.capture.presses, previous: shortcuts.previous.presses, next: shortcuts.next.presses, view: shortcuts.view.presses };
    setRecording(recording?.action === action ? null : { action, presses });
  };
  const kde = system.kde && system.wayland;
  return (
    <section>
      <h3>Shortcuts</h3>
      <p className="quiet">
        They work while the game has the focus. Press one here to test it: it lights up and does nothing else.
        {kde ? " KDE asks once for each change: accept its window." : ""}
      </p>
      {ACTIONS.map((action) => (
        <Row key={action} action={action} state={state} recording={recording?.action === action} message={message?.action === action ? message.text : null}
          onToggle={() => { toggle(action); }} onClear={() => { setMessage(null); void bridge.command({ type: "set-shortcut", action, accelerator: null }); }} />
      ))}
      {kde ? <button onClick={() => { void bridge.command({ type: "remove-leftover-shortcuts" }); }}>Remove leftover shortcuts</button> : null}
    </section>
  );
}
