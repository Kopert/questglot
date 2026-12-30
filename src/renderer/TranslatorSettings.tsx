import { useState } from "react";
import { isKey, readAddress } from "../endpoint/address.ts";
import type { AppState, TranslatorChoice } from "../shared/state.ts";
import type { TryResult } from "../shared/tested-models.ts";
import { bridge } from "./bridge.ts";
import { Field } from "./Field.tsx";
import { ModelPicker } from "./ModelPicker.tsx";

const MODELS = [["haiku", "Haiku (default, uses the least)"], ["sonnet", "Sonnet (misreads less, uses more)"], ["opus", "Opus (uses the most)"]] as const;
const TRANSLATORS = [["claude", "Claude Code"], ["endpoint", "Endpoint"]] as const;

export const setTranslator = (translator: TranslatorChoice): void => { void bridge.command({ type: "set-translator", translator }); };

function ClaudeFields({ state }: { state: AppState }) {
  return (
    <>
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
    </>
  );
}

/** The key goes from here to the app and never comes back. */
function KeyField({ state }: { state: AppState }) {
  const { key } = state.endpoint;
  const [draft, setDraft] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [refused, setRefused] = useState(false);
  const isSaved = key === "encrypted" || key === "plain";
  const save = (): void => {
    const text = draft.trim();
    if (text === "") return;
    setRefused(!isKey(text));
    if (!isKey(text)) return;
    setDraft("");
    setReplacing(false);
    void bridge.command({ type: "set-endpoint-key", key: text });
  };
  return (
    <>
      {isSaved && !replacing ? (
        <div className="field">
          <span>Key</span>
          <span className="row">
            <span>Saved</span>
            <button className="small" aria-label="Replace key" onClick={() => { setReplacing(true); }}>Replace</button>
            <button className="small" aria-label="Remove key" onClick={() => { void bridge.command({ type: "set-endpoint-key", key: null }); }}>Remove</button>
          </span>
        </div>
      ) : (
        <label className="field">
          <span>Key</span>
          <input type="password" aria-label="Key" autoComplete="off" placeholder="Leave empty if none is needed" value={draft} autoFocus={replacing}
            onChange={(event) => { setDraft(event.target.value); }} onBlur={save} onKeyDown={(event) => { if (event.key === "Enter") save(); }} />
        </label>
      )}
      {refused ? <p className="warning">This is not a key: it has spaces or other characters that keys do not have.</p> : null}
      {key === "lost" ? (
        <>
          <p className="warning">The saved key cannot be read any more. Enter it again, or remove it if none is needed.</p>
          <button className="small" aria-label="Remove key" onClick={() => { void bridge.command({ type: "set-endpoint-key", key: null }); }}>Remove</button>
        </>
      ) : null}
      {key === "plain" ? <p className="quiet">The key is stored as plain text in Questglot's data folder, because the system's key store cannot be used here.</p> : null}
      {isSaved && state.endpoint.isOpen ? <p className="warning">This address starts with http, so the key and the pictures can be read by others on the way. Use https if the service offers it.</p> : null}
    </>
  );
}

/** Give it the address and the model as key, so that a result never stands beside another model. */
function ModelTest() {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TryResult | null>(null);
  const test = async (): Promise<void> => {
    setTesting(true);
    setResult(await bridge.testModel());
    setTesting(false);
  };
  return (
    <>
      <button disabled={testing} title="Sends one drawn picture and compares the answer with what is written there" onClick={() => { void test(); }}>{testing ? "Testing…" : "Test this model"}</button>
      {testing || result === null ? null : result.ok
        ? <p>Read {result.read} of {result.texts} texts, placed {result.placed} of {result.texts}, {result.seconds.toFixed(1)} s</p>
        : <p className="warning">{result.message}</p>}
    </>
  );
}

function EndpointFields({ state }: { state: AppState }) {
  const { address, host, model } = state.endpoint;
  const [refused, setRefused] = useState(false);
  return (
    <>
      <p className="quiet">Any service or program with an OpenAI-compatible address and a model that can read pictures, such as Ollama or LM Studio on this computer.</p>
      <Field label="Address" placeholder="https://example.com/v1" value={address ?? ""} onSave={(text) => {
        const isUsable = text === "" || readAddress(text) !== null;
        setRefused(!isUsable);
        if (isUsable) void bridge.command({ type: "set-endpoint", address: text });
        return isUsable;
      }} />
      {refused ? <p className="warning">This is not an address. It should look like https://example.com/v1</p> : null}
      <KeyField state={state} />
      <ModelPicker host={host} model={model} />
      {address === null || model === null || state.endpoint.key === "lost" ? null : <ModelTest key={`test of ${model} at ${address}`} />}
      {host === null ? null : <p className="quiet">Pictures are sent to {host}.</p>}
    </>
  );
}

export function TranslatorSettings({ state }: { state: AppState }) {
  return (
    <section>
      <h3>Translator</h3>
      <div className="row" role="radiogroup" aria-label="Translate with">
        {TRANSLATORS.map(([translator, name]) => (
          <label key={translator}><input type="radio" name="translator" checked={state.translator === translator} onChange={() => { setTranslator(translator); }} /> {name}</label>
        ))}
      </div>
      {state.translator === "claude" ? <ClaudeFields state={state} /> : <EndpointFields state={state} />}
    </section>
  );
}

/** The settings of the endpoint on their own, for the first start and for a click at the bottom of the window. */
export function EndpointPanel({ state, firstStart, onClose }: { state: AppState; firstStart: boolean; onClose: () => void }) {
  return (
    <section className="panel settings alone" aria-label="Translator">
      <TranslatorSettings state={state} />
      <button className={firstStart ? "primary" : ""} onClick={onClose}>{firstStart ? "Continue" : "Close"}</button>
    </section>
  );
}
