import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import type { AppState } from "../shared/state.ts";
import { AccountPanel, accountText } from "./AccountPanel.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { bridge } from "./bridge.ts";
import { CaptureView } from "./CaptureView.tsx";
import { GamePicker } from "./GamePicker.tsx";
import { pauseText, PROBLEMS, usageText } from "./messages.ts";
import { Settings } from "./Settings.tsx";
import { startStream } from "./stream.ts";
import { TextPanel } from "./TextPanel.tsx";
import { useAppState } from "./use-app-state.ts";
import { WindowPicker } from "./WindowPicker.tsx";

function Notices({ state, onAccount, onWindow }: { state: AppState; onAccount: () => void; onWindow: () => void }) {
  const pause = pauseText(state);
  const needsAccount = state.queue.state === "paused" && (state.queue.reason === "auth" || state.queue.reason === "account");
  return (
    <>
      {state.problem ? (
        <div className="notice" role="alert">
          <p>{PROBLEMS[state.problem]}</p>
          {state.problem === "no-window" || state.problem === "window-closed" ? <button onClick={onWindow}>Choose window</button> : null}
        </div>
      ) : null}
      {pause && state.waiting > 0 ? (
        <div className="notice" role="status">
          <p>{pause}</p>
          {needsAccount
            ? <button onClick={onAccount}>Account</button>
            : <button onClick={() => { void bridge.command({ type: "resume" }); }}>Resume</button>}
        </div>
      ) : null}
    </>
  );
}

export function App() {
  const state = useAppState();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState<boolean | null>(null);
  if (!state) return null;
  // On the first start the panel is open, and stays open after the choice to show what came of it.
  if (accountOpen === null) setAccountOpen(state.folder.mode === "unset");
  const pickWindow = async (): Promise<void> => {
    const list = await bridge.sources();
    if (list) setSources(list);
    else await startStream();
  };
  return (
    <main>
      <header>
        <GamePicker state={state} />
        <button className={state.streaming ? "" : "primary"} onClick={() => { void pickWindow(); }}>Window…</button>
      </header>
      {settingsOpen ? <Settings state={state} onClose={() => { setSettingsOpen(false); }} /> : null}
      {accountOpen ? <AccountPanel state={state} onClose={() => { setAccountOpen(false); }} /> : null}
      {sources ? <WindowPicker sources={sources} onClose={() => { setSources(null); }} /> : null}
      {state.capture
        ? <CaptureView capture={state.capture} overlay={state.overlay} />
        : <div className="picture empty">{state.streaming ? "Ready to capture" : "Choose the game window to begin"}</div>}
      <ActionBar state={state} />
      <Notices state={state} onAccount={() => { setAccountOpen(true); }} onWindow={() => { void pickWindow(); }} />
      <TextPanel capture={state.capture} />
      <footer>
        <button className="plain" title="Claude account and usage" onClick={() => { setAccountOpen(true); }}>
          <span>{usageText(state.usage)}</span>
          <span className="account">{accountText(state)}</span>
        </button>
        <label title={state.onTopPossible ? "" : "Your desktop gives apps no way to stay on top."}>
          <input type="checkbox" checked={state.onTop} disabled={!state.onTopPossible}
            onChange={(event) => { void bridge.command({ type: "set-on-top", on: event.target.checked }); }} /> On top
        </label>
        <button onClick={() => { setSettingsOpen(true); }}>Settings</button>
      </footer>
    </main>
  );
}
