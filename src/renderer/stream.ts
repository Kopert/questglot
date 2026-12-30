import { cropArea, totalCrop } from "../core/crop.ts";
import type { GrabbedFrame } from "../shared/bridge.ts";
import type { Crop, WindowFrame } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { encodePng } from "./encode.ts";
import { identifyShot, showShot } from "./shot.ts";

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
  // Not awaited: this settles with the first picture, which a window that stands still may not send for a while.
  video.play().catch(() => undefined);
  await bridge.streaming(true);
  return true;
}

/** Waits for the first picture of a new stream. The app gives up on the request after a few seconds. */
function firstPicture(): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  return new Promise((resolve) => { video.addEventListener("loadeddata", () => { resolve(); }, { once: true }); });
}

async function grab(crop: Crop, frame: WindowFrame | null): Promise<GrabbedFrame | null> {
  await firstPicture();
  const size = { width: video.videoWidth, height: video.videoHeight };
  const area = cropArea(size, totalCrop(crop, frame, size));
  const canvas = new OffscreenCanvas(area.width, area.height);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  const shot = showShot(canvas);
  const png = await encodePng(canvas);
  if (!png) return null;
  await identifyShot(shot, png);
  return { png, width: area.width, height: area.height };
}

/** Draws the current picture without any crop. Returns its real size, or null while there is none. */
export function drawPreview(canvas: HTMLCanvasElement): { width: number; height: number } | null {
  const { videoWidth: width, videoHeight: height } = video;
  if (width === 0) return null;
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  canvas.getContext("2d")?.drawImage(video, 0, 0);
  return { width, height };
}

export function serveFrames(): void {
  document.body.append(video);
  video.addEventListener("resize", () => { void bridge.resized(); });
  bridge.onGrab((request, crop, frame) => {
    void grab(crop, frame).catch(() => null).then((picture) => bridge.grabbed(request, picture));
  });
}
