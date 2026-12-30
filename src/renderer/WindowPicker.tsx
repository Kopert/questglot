import { useState } from "react";
import type { Source } from "../shared/bridge.ts";
import { bridge } from "./bridge.ts";
import { startStream } from "./stream.ts";

/** The app's own list of windows and monitors, for systems without a picker. */
export function WindowPicker({ sources, receiver, onClose }: { sources: Source[]; receiver: string; onClose: () => void }) {
  const [screen, setScreen] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  const choose = async (source: Source): Promise<void> => {
    setFailed(false);
    await bridge.chooseSource(source.id);
    if (await startStream()) onClose();
    else setFailed(true);
  };
  const failure = failed ? <p className="notice" role="alert">This window could not be captured. It may have been closed.</p> : null;
  if (screen) {
    return (
      <section className="panel" aria-label="Whole screen">
        <h2>{screen.name}</h2>
        <p>Captures will contain everything on this screen, such as notifications and other windows, and are sent to {receiver}.</p>
        {failure}
        <button onClick={() => { void choose(screen); }}>Capture this screen</button>
        <button onClick={() => { setScreen(null); }}>Back</button>
      </section>
    );
  }
  const item = (source: Source) => (
    <button key={source.id} className="source" onClick={() => { if (source.screen) setScreen(source); else void choose(source); }}>
      {source.picture ? <img src={source.picture} alt="" /> : null}
      <span>{source.name}</span>
    </button>
  );
  return (
    <section className="panel" aria-label="Choose the game window">
      <h2>Choose the game window</h2>
      {failure}
      <div className="sources">{sources.filter((source) => !source.screen).map(item)}</div>
      <h3>Whole screen, for fullscreen games that aren't listed</h3>
      <div className="sources">{sources.filter((source) => source.screen).map(item)}</div>
      <button onClick={onClose}>Cancel</button>
    </section>
  );
}
