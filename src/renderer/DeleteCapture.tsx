import { useState } from "react";
import type { Capture } from "../shared/types.ts";
import { bridge } from "./bridge.ts";

/** Asks before it deletes. Give it the capture's ID as key, so the question never carries over to another capture. */
export function DeleteCapture({ capture }: { capture: Capture }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="small" title="Delete this capture and its translation" onClick={() => { setAsking(true); }}>Delete</button>;
  return (
    <span className="question">
      <span>Delete this capture?</span>
      <button className="small" onClick={() => { void bridge.command({ type: "delete-capture", id: capture.id }); }}>Delete it</button>
      <button className="small" onClick={() => { setAsking(false); }}>Keep</button>
    </span>
  );
}
