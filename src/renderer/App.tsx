import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import type { AppState } from "../shared/state.ts";
import { AccountPanel, accountText } from "./AccountPanel.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { bridge } from "./bridge.ts";
import { CaptureView, ShotView } from "./CaptureView.tsx";
import { GamePicker } from "./GamePicker.tsx";
import { endpointText, MISSING, pauseText, PROBLEMS, usageText } from "./messages.ts";
import { Settings } from "./Settings.tsx";
import { useShot } from "./shot.ts";
import { startStream } from "./stream.ts";
import { TextPanel } from "./TextPanel.tsx";
import { EndpointPanel } from "./TranslatorSettings.tsx";
import { useAppState } from "./use-app-state.ts";
import { WindowPicker } from "./WindowPicker.tsx";

function Notices({ state, onAccount, onWindow }: { state: AppState; onAccount: () => void; onWindow: () => void }) {
  const pause = pauseText(state);
  // What is still missing before the first capture, one step at a time.
  const { translator, endpoint } = state;
  const needsEndpoint = translator === "endpoint" && (endpoint.address === null || endpoint.model === null || endpoint.key === "lost");
  const missing = needsEndpoint ? "endpoint" : translator === "claude" && state.folder.mode === "unset" ? "account" : !state.profile ? "game" : !state.streaming ? "window" : null;
  const needsAccount = state.queue.state === "paused" && (state.queue.reason === "auth" || state.queue.reason === "account");
  return (
    <>
      {missing ? (
        <div className="notice" role="status">
          <p>{state.problem === "window-closed" ? PROBLEMS["window-closed"] : MISSING[missing]}</p>
          {missing === "window" ? <button className="primary" onClick={onWindow}>Choose window</button> : null}
          {missing === "endpoint" ? <button className="primary" onClick={onAccount}>Set up</button> : null}
          {missing === "account" ? <button className="primary" onClick={onAccount}>Choose account</button> : null}
        </div>
      ) : state.problem ? <p className="notice" role="alert">{PROBLEMS[state.problem]}</p> : null}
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
      {pause && state.waiting > 0 && !needsEndpoint ? (
        <div className="notice" role="status">
          <p>{pause}</p>
          {needsAccount ? <button onClick={onAccount}>{translator === "claude" ? "Account" : "Endpoint"}</button> : null}
          {needsAccount && translator === "claude" ? null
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
  const Panel = state.translator === "claude" ? AccountPanel : EndpointPanel;
  if (accountOpen === null) {
    const isFirst = state.translator === "claude" && state.folder.mode === "unset";
    setAccountOpen(isFirst);
    setFirstStart(isFirst);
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
      {accountOpen ? <Panel state={state} firstStart={firstStart} onClose={() => { setAccountOpen(false); setFirstStart(false); }} /> : null}
      {sources ? <WindowPicker sources={sources} receiver={state.translator === "claude" ? "Claude" : (state.endpoint.host ?? "the endpoint")} onClose={() => { setSources(null); }} /> : null}
      {shot && isNew ? <ShotView picture={shot.picture} /> : state.capture
        ? <CaptureView capture={state.capture} overlay={state.overlay} shot={shot} />
        : <div className="picture empty">{state.streaming && state.profile ? "Ready to capture" : "No captures yet"}</div>}
      <ActionBar state={state} />
      <Notices state={state} onAccount={() => { setAccountOpen(true); }} onWindow={() => { void pickWindow(); }} />
      <TextPanel capture={state.capture} isNew={isNew} />
      <footer>
        {state.translator === "claude" ? (
          <button className="plain" title="Claude account and usage" onClick={() => { setAccountOpen(true); }}>
            <span className="usage">{usageText(state.usage)}</span>
            <span className="account">{accountText(state)}</span>
          </button>
        ) : (
          <button className="plain" title="The endpoint that translates" onClick={() => { setAccountOpen(true); }}>
            <span className="account">{endpointText(state.endpoint)}</span>
            {state.endpoint.host === null || state.endpoint.model === null ? null : <span className="usage">{state.endpoint.host}</span>}
          </button>
        )}
        <label title={state.onTopPossible ? "" : "Your desktop gives apps no way to stay on top."}>
          <input type="checkbox" checked={state.onTop} disabled={!state.onTopPossible}
            onChange={(event) => { void bridge.command({ type: "set-on-top", on: event.target.checked }); }} /> On top
        </label>
        <button onClick={() => { setSettingsOpen(true); }}>Settings</button>
      </footer>
    </main>
  );
}
