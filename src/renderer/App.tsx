import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import type { AppState } from "../shared/state.ts";
import { AccountPanel, accountText } from "./AccountPanel.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { bridge } from "./bridge.ts";
import { CaptureView, ShotView } from "./CaptureView.tsx";
import { GamePicker } from "./GamePicker.tsx";
import { MISSING, pauseText, PROBLEMS, usageText } from "./messages.ts";
import { Settings } from "./Settings.tsx";
import { useShot } from "./shot.ts";
import { startStream } from "./stream.ts";
import { TextPanel } from "./TextPanel.tsx";
import { useAppState } from "./use-app-state.ts";
import { WindowPicker } from "./WindowPicker.tsx";

function Notices({ state, onAccount, onWindow }: { state: AppState; onAccount: () => void; onWindow: () => void }) {
  const pause = pauseText(state);
  // What is still missing before the first capture, one step at a time.
  const missing = state.folder.mode === "unset" ? "account" : !state.profile ? "game" : !state.streaming ? "window" : null;
  const needsAccount = state.queue.state === "paused" && (state.queue.reason === "auth" || state.queue.reason === "account");
  return (
    <>
      {missing ? (
        <div className="notice" role="status">
          <p>{state.problem === "window-closed" ? PROBLEMS["window-closed"] : MISSING[missing]}</p>
          {missing === "window" ? <button className="primary" onClick={onWindow}>Choose window</button> : null}
          {missing === "account" ? <button className="primary" onClick={onAccount}>Choose account</button> : null}
        </div>
      ) : state.problem ? <p className="notice" role="alert">{PROBLEMS[state.problem]}</p> : null}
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
  const [firstStart, setFirstStart] = useState(false);
  const { shot, isNew } = useShot(state);
  if (!state) return null;
  // On the first start the panel is open, and stays open after the choice to show what came of it.
  if (accountOpen === null) {
    setAccountOpen(state.folder.mode === "unset");
    setFirstStart(state.folder.mode === "unset");
  }
  const pickWindow = async (): Promise<void> => {
    const list = await bridge.sources();
    if (list) setSources(list);
    else await startStream();
  };
  return (
    <main>
      <header>
        <GamePicker state={state} />
        <button onClick={() => { void pickWindow(); }}>Window…</button>
      </header>
      {settingsOpen ? <Settings state={state} onClose={() => { setSettingsOpen(false); }} /> : null}
      {accountOpen ? <AccountPanel state={state} firstStart={firstStart} onClose={() => { setAccountOpen(false); setFirstStart(false); }} /> : null}
      {sources ? <WindowPicker sources={sources} onClose={() => { setSources(null); }} /> : null}
      {shot && isNew ? <ShotView picture={shot.picture} /> : state.capture
        ? <CaptureView capture={state.capture} overlay={state.overlay} shot={shot} />
        : <div className="picture empty">{state.streaming && state.profile ? "Ready to capture" : "No captures yet"}</div>}
      <ActionBar state={state} />
      <Notices state={state} onAccount={() => { setAccountOpen(true); }} onWindow={() => { void pickWindow(); }} />
      <TextPanel capture={state.capture} isNew={isNew} />
      <footer>
        <button className="plain" title="Claude account and usage" onClick={() => { setAccountOpen(true); }}>
          <span className="usage">{usageText(state.usage)}</span>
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
