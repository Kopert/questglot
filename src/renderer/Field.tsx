import { useState } from "react";

/** A text or number field that saves when the user leaves it or presses Enter, and goes back when the entry is refused. */
export function Field({ label, value, onSave, hideLabel = false, placeholder, number }: {
  label: string;
  value: string;
  /** Returns false to refuse the entry. */
  onSave: (value: string) => boolean;
  hideLabel?: boolean;
  placeholder?: string;
  number?: { min: number; max: number };
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = (): void => {
    if (draft !== null && draft.trim() !== value) onSave(draft.trim());
    setDraft(null);
  };
  const input = (
    <input type={number ? "number" : "text"} {...number} aria-label={label} placeholder={placeholder} value={draft ?? value}
      onChange={(event) => { setDraft(event.target.value); }} onBlur={save}
      onKeyDown={(event) => { if (event.key === "Enter") save(); }} />
  );
  return hideLabel ? input : <label className="field"><span>{label}</span>{input}</label>;
}
