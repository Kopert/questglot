import { useEffect, useState } from "react";
import { isSameModel, TESTED, type ListedModel, type ModelList, type TestedModel } from "../shared/tested-models.ts";
import { bridge } from "./bridge.ts";

const HEADINGS = { recommended: "Recommended", usable: "Usable", untested: "Not tested", "not-recommended": "Tested, not recommended" };
const percent = (part: number): string => `${String(Math.round(part * 100))}%`;
const summary = ({ misread, placed, seconds, note }: TestedModel): string =>
  `Reads ${percent(1 - misread)}, places ${percent(placed)}, about ${String(Math.round(seconds))} s${note === null ? "" : `. ${note}`}`;

/** What the tests said about the chosen model. */
function Tested({ model }: { model: string }) {
  const tested = TESTED.models.find((result) => isSameModel(result.name, model));
  if (!tested) return null;
  return <p className="quiet">{HEADINGS[tested.group]}. {summary(tested)}. Tested {TESTED.date} at {TESTED.service}.</p>;
}

function Models({ list, search, onChoose }: { list: ListedModel[]; search: string; onChoose: (name: string) => void }) {
  const wanted = search.trim();
  const found = list.filter(({ name }) => name.toLowerCase().includes(wanted.toLowerCase()));
  const headings = Object.entries(HEADINGS).map(([group, heading]) => ({ heading, models: found.filter(({ tested }) => (tested?.group ?? "untested") === group) }));
  return (
    <div className="models">
      {headings.map(({ heading, models }) => (models.length === 0 ? null : (
        <section key={heading}>
          <h4>{heading}</h4>
          {models.map(({ name, tested }) => (
            <button key={name} onClick={() => { onChoose(name); }}>{name}{tested ? <small>{summary(tested)}</small> : null}</button>
          ))}
        </section>
      )))}
      {wanted !== "" && !list.some(({ name }) => name === wanted) ? <button onClick={() => { onChoose(wanted); }}>Use “{wanted}”</button> : null}
    </div>
  );
}

/** Mounted only while open, so the endpoint is asked for its list each time the user opens it, and never otherwise. */
function OpenPicker({ onChoose }: { onChoose: (name: string) => void }) {
  const [list, setList] = useState<ModelList | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => {
    let isOpen = true;
    void bridge.models().then((answer) => { if (isOpen) setList(answer); });
    return () => { isOpen = false; };
  }, []);
  return (
    <>
      <input type="search" aria-label="Search models" placeholder="Search, or type a name" value={search} autoFocus onChange={(event) => { setSearch(event.target.value); }} />
      {list === null ? <p className="quiet">Asking the endpoint for its models…</p> : null}
      {list?.ok === false ? <p className="warning">{list.message}</p> : null}
      {list?.ok && list.models.length === 0 ? <p className="quiet">The endpoint offers no model that can read pictures. You can still type a name.</p> : null}
      <Models list={list?.ok ? list.models : []} search={search} onChoose={onChoose} />
    </>
  );
}

/** Stays the same while the address changes, because a click on it can be what makes the address field save. */
export function ModelPicker({ host, model }: { host: string | null; model: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="field">
        <span id="model">Model</span>
        <button className="chosen" aria-expanded={open} title={model ?? ""} onClick={() => { setOpen(!open); }}>{model ?? "Choose a model"}</button>
      </div>
      {open ? <OpenPicker key={host} onChoose={(name) => {
        setOpen(false);
        void bridge.command({ type: "set-endpoint", model: name });
      }} /> : null}
      {model !== null && !open ? <Tested model={model} /> : null}
    </>
  );
}
