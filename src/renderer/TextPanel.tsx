import type { Capture } from "../shared/types.ts";
import { run } from "./actions.ts";
import { failureText } from "./messages.ts";

function Content({ capture }: { capture: Capture }) {
  if (!capture.result) {
    if (capture.state === "waiting") return <p className="quiet">Waiting…</p>;
    if (capture.state === "translating") return <p className="quiet">Translating…</p>;
    return (
      <div className="failure">
        <p>{failureText(capture.failure)}</p>
        <button onClick={() => { run("redo"); }}>Retry</button>
      </div>
    );
  }
  const { blocks, note } = capture.result;
  return (
    <>
      {capture.state === "done" ? null : <span className="badge" role="status">{capture.state === "waiting" ? "waiting for a new try" : "translating again…"}</span>}
      {capture.failure ? <p className="note first">The new try failed. {failureText(capture.failure)} This is the translation from before.</p> : null}
      {capture.updated && capture.state === "done" ? <span className="badge" title="A later capture completed this sentence">updated</span> : null}
      {blocks.length === 0 ? <p className="quiet">No text found</p> : null}
      {blocks.map((block, i) => (
        <div key={i} className="block">
          <p className="original">{block.source}</p>
          {block.speaker && !block.translation.startsWith(block.speaker) ? <p className="speaker">{block.speaker}</p> : null}
          <p className="translation">{block.translation}</p>
        </div>
      ))}
      {note ? <p className="note">{note}</p> : null}
    </>
  );
}

export function TextPanel({ capture, isNew }: { capture: Capture | null; isNew: boolean }) {
  return (
    <section className="text" aria-label="Text">
      {isNew ? <p className="quiet">Waiting…</p> : capture ? <Content key={capture.id} capture={capture} /> : <p className="quiet">Captures and their translations appear here.</p>}
    </section>
  );
}
