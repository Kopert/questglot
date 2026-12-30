import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import type { AppState } from "../shared/state.ts";
import { ActionBar } from "./ActionBar.tsx";
import { bridge } from "./bridge.ts";
import { CaptureView } from "./CaptureView.tsx";
import { pauseText, PROBLEMS, usageText } from "./messages.ts";
import { startStream } from "./stream.ts";
import { TextPanel } from "./TextPanel.tsx";
import { useAppState } from "./use-app-state.ts";
import { WindowPicker } from "./WindowPicker.tsx";

function Notices({ state }: { state: AppState }) {
  const pause = pauseText(state);
  return (
    <>
      {state.problem ? <p className="notice" role="alert">{PROBLEMS[state.problem]}</p> : null}
      {pause && state.waiting > 0 ? (
        <div className="notice" role="status">
          <p>{pause}</p>
          <button onClick={() => { void bridge.command({ type: "resume" }); }}>Resume</button>
        </div>
      ) : null}
    </>
  );
}

function accountText({ account }: AppState): string {
  switch (account?.state) {
    case "ready": return account.email ?? "Logged in";
    case "loggedOut": return "Not logged in";
    case "noClaude": return "Claude Code not found";
    case "unknown": return "Account unknown";
    case undefined: return "No account chosen";
  }
}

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
      <header>
        <span className="profile">{state.profile?.name ?? "No game profile"}</span>
        <button className={state.streaming ? "" : "primary"} onClick={() => { void pickWindow(); }}>Window…</button>
      </header>
      {sources ? <WindowPicker sources={sources} onClose={() => { setSources(null); }} /> : null}
      {state.capture
        ? <CaptureView capture={state.capture} overlay={state.overlay} />
        : <div className="picture empty">{state.streaming ? "Ready to capture" : "Choose the game window to begin"}</div>}
      <ActionBar state={state} />
      <Notices state={state} />
      <TextPanel capture={state.capture} />
      <footer>
        <span>{usageText(state.usage)}</span>
        <span className="account">{accountText(state)}</span>
      </footer>
    </main>
  );
}
