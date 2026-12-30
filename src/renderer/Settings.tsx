import { useRef, useState, type KeyboardEvent } from "react";
import type { AppState } from "../shared/state.ts";
import type { Profile } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { run } from "./ActionBar.tsx";
import { CaptureView } from "./CaptureView.tsx";
import { CropSettings } from "./CropSettings.tsx";
import { DeleteCapture } from "./DeleteCapture.tsx";
import { FactSettings } from "./FactSettings.tsx";
import { Field } from "./Field.tsx";
import { ShortcutSettings } from "./ShortcutSettings.tsx";
import { UrlSettings } from "./UrlSettings.tsx";

const MODELS = [["haiku", "Haiku (default, uses the least)"], ["sonnet", "Sonnet (misreads less, uses more)"], ["opus", "Opus (uses the most)"]] as const;

function Confirmed({ ask, warning, confirm, onConfirm }: { ask: string; warning: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button onClick={() => { setAsking(true); }}>{ask}</button>;
  return (
    <div className="notice stacked">
      <p>{warning}</p>
      <div className="row">
        <button onClick={() => { setAsking(false); onConfirm(); }}>{confirm}</button>
        <button onClick={() => { setAsking(false); }}>Keep</button>
      </div>
    </div>
  );
}

function GameSettings({ state, profile }: { state: AppState; profile: Profile }) {
  const { capture, index, count } = state;
  return (
    <>
      <section>
        <h3>Name and languages</h3>
        <Field label="Name" value={profile.name} onSave={(name) => {
          if (name === "") return false;
          void bridge.command({ type: "change-profile", name });
          return true;
        }} />
        <Field label="Language of the game" placeholder="Automatic" value={profile.sourceLanguage ?? ""} onSave={(text) => {
          void bridge.command({ type: "change-profile", sourceLanguage: text === "" ? null : text });
          return true;
        }} />
        <Field label="Translate into" value={profile.targetLanguage} onSave={(targetLanguage) => {
          if (targetLanguage === "") return false;
          void bridge.command({ type: "change-profile", targetLanguage });
          return true;
        }} />
      </section>
      <CropSettings profile={profile} state={state} />
      <FactSettings key={profile.id} profile={profile} />
      <section>
        <h3>History</h3>
        {capture ? (
          <>
            <CaptureView capture={capture} overlay={state.overlay} />
            <div className="browse">
              <button aria-label="Previous" disabled={index <= 0} onClick={() => { run("previous"); }}>‹</button>
              <span>{`${String(index + 1)} / ${String(count)}`}</span>
              <button aria-label="Next" disabled={index >= count - 1} onClick={() => { run("next"); }}>›</button>
              <DeleteCapture key={capture.id} capture={capture} />
            </div>
          </>
        ) : <p className="quiet">No captures yet.</p>}
        <Confirmed key={profile.id} ask="Delete this game" warning={`“${profile.name}”, its facts and ${String(count)} captures are deleted. This cannot be undone.`}
          confirm="Delete with all captures" onConfirm={() => { void bridge.command({ type: "delete-profile", id: profile.id }); }} />
      </section>
    </>
  );
}

function SharedSettings({ state }: { state: AppState }) {
  return (
    <>
      <p className="quiet">These apply to all games.</p>
      <ShortcutSettings state={state} />
      <UrlSettings urls={state.urls} />
      <section>
        <h3>Claude</h3>
        <label className="field">
          <span>Model</span>
          <select aria-label="Model" value={state.model} onChange={(event) => { void bridge.command({ type: "set-model", model: event.target.value }); }}>
            {MODELS.map(([model, name]) => <option key={model} value={model}>{name}</option>)}
            {MODELS.some(([model]) => model === state.model) ? null : <option value={state.model}>{state.model}</option>}
          </select>
        </label>
        <Field label="Path of Claude Code" placeholder="Found automatically" value={state.claudePath ?? ""} onSave={(path) => {
          void bridge.command({ type: "set-claude-path", path: path === "" ? null : path });
          return true;
        }} />
        {state.account?.state === "noClaude" ? <p className="warning">Claude Code was not found{state.claudePath ? " at this path" : ""}.</p> : null}
      </section>
    </>
  );
}

export function Settings({ state, onClose }: { state: AppState; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const gameTab = useRef<HTMLButtonElement>(null);
  const sharedTab = useRef<HTMLButtonElement>(null);
  const [wanted, setWanted] = useState<"game" | "shared">("game");
  const { profile } = state;
  const game = wanted === "game" ? profile : null;
  const show = (tab: "game" | "shared"): void => {
    setWanted(tab);
    panel.current?.scrollTo(0, 0);
  };
  const switchWithArrows = (event: KeyboardEvent): void => {
    if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || !profile) return;
    show(game ? "shared" : "game");
    (game ? sharedTab : gameTab).current?.focus();
  };
  return (
    <section ref={panel} className="panel settings" aria-label="Settings">
      <header>
        <h2>Settings</h2>
        <button onClick={onClose}>Close</button>
        <div className="tabs" role="tablist" onKeyDown={switchWithArrows}>
          <button ref={gameTab} role="tab" aria-selected={game !== null} tabIndex={game ? 0 : -1} disabled={!profile} title={profile?.name ?? "There is no game yet"}
            onClick={() => { show("game"); }}>{profile ? `Game: ${profile.name}` : "Game"}</button>
          <button ref={sharedTab} role="tab" aria-selected={game === null} tabIndex={game ? -1 : 0} onClick={() => { show("shared"); }}>Questglot</button>
        </div>
      </header>
      {game ? <GameSettings state={state} profile={game} /> : <SharedSettings state={state} />}
    </section>
  );
}
