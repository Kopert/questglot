// Chromium encodes pictures on the page only while the page is idle, which after a click can take over a second. A worker has no such rule.
self.addEventListener("message", (event: MessageEvent<{ id: number; picture: ImageBitmap }>) => {
  const { id, picture } = event.data;
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
  picture.close();
  const encode = async (): Promise<ArrayBuffer> => (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
  encode().then((png) => { self.postMessage({ id, png }, { transfer: [png] }); }, () => { self.postMessage({ id, png: null }, { transfer: [] }); });
});
