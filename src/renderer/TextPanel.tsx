import type { Capture } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { failureText } from "./messages.ts";

function Content({ capture }: { capture: Capture }) {
  if (capture.state === "waiting") return <p className="quiet">Waiting…</p>;
  if (capture.state === "translating") return <p className="quiet">Translating…</p>;
  if (capture.state === "failed" || !capture.result) {
    return (
      <div className="failure">
        <p>{failureText(capture.failure)}</p>
        <button onClick={() => { void bridge.command({ type: "retry", id: capture.id }); }}>Retry</button>
      </div>
    );
  }
  const { blocks, note } = capture.result;
  return (
    <>
      {capture.updated ? <span className="badge" title="A later capture completed this sentence">updated</span> : null}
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
