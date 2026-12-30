import { useState } from "react";
import { ACTIONS, type Action } from "../shared/actions.ts";
import type { AppState } from "../shared/state.ts";
import { ACTION_NAMES } from "./actions.ts";
import { bridge } from "./bridge.ts";
import { Field } from "./Field.tsx";

const COPIED_MS = 2000;

export function UrlSettings({ urls }: { urls: AppState["urls"] }) {
  const [copied, setCopied] = useState<Action | null>(null);
  const copy = async (action: Action): Promise<void> => {
    await navigator.clipboard.writeText(`http://127.0.0.1:${String(urls.port)}/${urls.secret}/${action}`);
    setCopied(action);
    setTimeout(() => { setCopied(null); }, COPIED_MS);
  };
  return (
    <section>
      <h3>URLs</h3>
      <p className="quiet">For a Stream Deck or similar. They work only on this computer. Whoever knows a URL can use it.</p>
      <label><input type="checkbox" checked={urls.enabled} onChange={(event) => { void bridge.command({ type: "change-urls", enabled: event.target.checked }); }} /> Allow URLs</label>
      {urls.error ? <p className="warning">{urls.error}. Choose another port.</p> : null}
      <Field label="Port" value={String(urls.port)} number={{ min: 1024, max: 65_535 }} onSave={(text) => {
        const port = Number(text);
        if (!Number.isInteger(port) || port < 1024 || port > 65_535) return false;
        void bridge.command({ type: "change-urls", port });
        return true;
      }} />
      {urls.enabled ? (
        <div className="row">
          {ACTIONS.map((action) => (
            <button key={action} aria-label={copied === action ? "Copied" : `Copy the URL for ${ACTION_NAMES[action]}`} onClick={() => { void copy(action); }}>
              {copied === action ? "Copied" : `Copy ${ACTION_NAMES[action]}`}
            </button>
          ))}
          <button title="URLs you copied before will stop working" onClick={() => { void bridge.command({ type: "change-urls", newSecret: true }); }}>Replace the secret</button>
        </div>
      ) : null}
    </section>
  );
}
