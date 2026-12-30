import { cropArea } from "../core/crop.ts";
import type { GrabbedFrame } from "../shared/bridge.ts";
import type { Crop } from "../shared/types.ts";
import { bridge } from "./bridge.ts";

// The video stays in the page, invisible: that keeps its last picture available, also when the game stands still.
const video = document.createElement("video");
video.muted = true;
Object.assign(video.style, { position: "fixed", width: "1px", height: "1px", opacity: "0", pointerEvents: "none" });

function stop(): void {
  const old = video.srcObject;
  if (old instanceof MediaStream) for (const track of old.getTracks()) track.stop();
  video.srcObject = null;
}

/** Starts the stream of the chosen window. Returns false when the user cancelled or it could not be captured. */
export async function startStream(): Promise<boolean> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  } catch {
    return false;
  }
  stop();
  video.srcObject = stream;
  stream.getVideoTracks()[0]?.addEventListener("ended", () => {
    if (video.srcObject !== stream) return;
    stop();
    void bridge.streaming(false);
  });
  await video.play().catch(() => undefined);
  await bridge.streaming(true);
  return true;
}

async function grab(crop: Crop): Promise<GrabbedFrame | null> {
  if (video.videoWidth === 0) return null;
  const area = cropArea({ width: video.videoWidth, height: video.videoHeight }, crop);
  const canvas = new OffscreenCanvas(area.width, area.height);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  const png = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
  return { png, width: area.width, height: area.height };
}

export function serveFrames(): void {
  document.body.append(video);
  bridge.onGrab((request, crop) => {
    void grab(crop).catch(() => null).then((frame) => bridge.grabbed(request, frame));
  });
}
