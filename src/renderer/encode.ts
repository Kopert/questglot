const worker = new Worker(new URL("./encode.worker.ts", import.meta.url), { type: "module" });
const waiting = new Map<number, (png: ArrayBuffer | null) => void>();
let requests = 0;

worker.addEventListener("message", (event: MessageEvent<{ id: number; png: ArrayBuffer | null }>) => {
  waiting.get(event.data.id)?.(event.data.png);
  waiting.delete(event.data.id);
});

/** Null when the picture could not be encoded. */
export async function encodePng(canvas: OffscreenCanvas): Promise<Uint8Array<ArrayBuffer> | null> {
  const picture = await createImageBitmap(canvas);
  requests += 1;
  const id = requests;
  const png = await new Promise<ArrayBuffer | null>((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage({ id, picture }, [picture]);
  });
  return png && new Uint8Array(png);
}
