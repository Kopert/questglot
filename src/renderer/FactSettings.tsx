import { useState } from "react";
import { withUserFact } from "../core/facts.ts";
import { LIMITS } from "../shared/limits.ts";
import type { Profile } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { Field } from "./Field.tsx";

export function FactSettings({ profile }: { profile: Profile }) {
  const [draft, setDraft] = useState("");
  const [refused, setRefused] = useState(false);
  const save = (id: string | null, text: string): boolean => {
    if (text.trim() === "") return false;
    const fits = withUserFact(profile.facts, { id: id ?? "new", text }) !== null;
    setRefused(!fits);
    if (fits) void bridge.command({ type: "save-fact", id, text });
    return fits;
  };
  return (
    <section>
      <h3 id="facts">Known facts</h3>
      <p className="quiet">
        Names and story that the translator is told with every capture. It adds its own; what you write or edit is locked, and the translator
        cannot change it. If the list is full, its oldest facts make room for yours.
      </p>
      <ul aria-labelledby="facts">
        {profile.facts.map((fact) => (
          <li key={fact.id}>
            <Field label="Fact" hideLabel value={fact.text} onSave={(text) => save(fact.id, text)} />
            <span title={fact.locked ? "Yours: the translator cannot change it" : "From the translator"}>{fact.locked ? "🔒" : ""}</span>
            <button onClick={() => { void bridge.command({ type: "delete-fact", id: fact.id }); }}>Delete</button>
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={(event) => { event.preventDefault(); if (save(null, draft)) setDraft(""); }}>
        <input aria-label="New fact" placeholder="Such as: Yuki is the village chief's daughter." value={draft} onChange={(event) => { setDraft(event.target.value); }} />
        <button>Add</button>
      </form>
      {refused ? <p className="warning">There is no room for this fact. Your own facts may take {LIMITS.facts} entries and {LIMITS.factCharacters.toLocaleString()} characters in total.</p> : null}
    </section>
  );
}
