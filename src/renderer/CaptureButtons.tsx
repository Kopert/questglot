import { useState } from "react";
import type { Capture } from "../shared/types.ts";
import { run } from "./actions.ts";
import { bridge } from "./bridge.ts";

/** Redo and Delete. Give it the capture's ID as key, so the question never carries over to another capture. */
export function CaptureButtons({ capture }: { capture: Capture }) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <span className="question">
        <span>Delete this capture?</span>
        <button className="small" onClick={() => { setAsking(false); void bridge.command({ type: "delete-capture", id: capture.id }); }}>Delete it</button>
        <button className="small" onClick={() => { setAsking(false); }}>Keep</button>
      </span>
    );
  }
  const isUnderWay = capture.state === "waiting" || capture.state === "translating";
  return (
    <span className="question">
      <button className="small" disabled={isUnderWay} title="Translate this capture again" onClick={() => { run("redo"); }}>Redo</button>
      <button className="small" title="Delete this capture and its translation" onClick={() => { setAsking(true); }}>Delete</button>
    </span>
  );
}
