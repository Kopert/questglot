import { useState } from "react";
import type { AppState } from "../shared/state.ts";
import { bridge } from "./bridge.ts";

const NEW = "new";

/** Chooses the game profile, or names a new one. Without any profile it starts with naming. */
export function GamePicker({ state }: { state: AppState }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  if (naming || !state.profile) {
    return (
      <form className="naming" onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() === "") return;
        void bridge.command({ type: "create-profile", name: name.trim() });
        setName("");
        setNaming(false);
      }}>
        <input aria-label="Name of the game" placeholder="Name of the game" maxLength={100} value={name} onChange={(event) => { setName(event.target.value); }} />
        <button className="primary" disabled={name.trim() === ""}>Create</button>
        {state.profile ? <button type="button" onClick={() => { setNaming(false); }}>Cancel</button> : null}
      </form>
    );
  }
  return (
    <select aria-label="Game" value={state.profile.id} onChange={(event) => {
      if (event.target.value === NEW) setNaming(true);
      else void bridge.command({ type: "open-profile", id: event.target.value });
    }}>
      {state.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
      <option value={NEW}>New game…</option>
    </select>
  );
}
