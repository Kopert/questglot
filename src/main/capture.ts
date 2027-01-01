import { desktopCapturer, type BrowserWindow, type DesktopCapturerSource, type Session } from "electron";
import type { GrabbedFrame, Source } from "../shared/bridge.ts";
import type { Crop, WindowFrame } from "../shared/types.ts";

const GRAB_TIMEOUT_MS = 5000;

/** Hands the chosen window to the page as a video stream, and asks the page for single pictures from it. */
export class WindowCapture {
  readonly #window: BrowserWindow;
  /** Wayland shows its own picker. Elsewhere the app has to offer a list. */
  readonly #ownList: boolean;
  readonly #test: boolean;
  readonly #behindDialog: <T>(show: () => Promise<T>) => Promise<T>;
  readonly #waiting = new Map<number, (frame: GrabbedFrame | null) => void>();
  #sources: DesktopCapturerSource[] = [];
  #chosen: DesktopCapturerSource | null = null;
  #requests = 0;

  constructor(window: BrowserWindow, session: Session, options: { ownList: boolean; test: boolean; behindDialog: <T>(show: () => Promise<T>) => Promise<T> }) {
    this.#window = window;
    this.#ownList = options.ownList;
    this.#test = options.test;
    this.#behindDialog = options.behindDialog;
    session.setDisplayMediaRequestHandler((request, callback) => {
      if (this.#test && request.frame) { callback({ video: request.frame }); return; }
      this.#source().then((video) => { callback(video ? { video } : {}); }, () => { callback({}); });
    });
  }

  async #source(): Promise<DesktopCapturerSource | null> {
    if (this.#ownList) return this.#chosen;
    // On Wayland this opens the system's picker, and the answer is what the user picked there.
    const [picked] = await this.#behindDialog(() => desktopCapturer.getSources({ types: ["window", "screen"], thumbnailSize: { width: 0, height: 0 } }));
    return picked ?? null;
  }

  async sources(): Promise<Source[] | null> {
    if (this.#test) return [{ id: "window:test", name: "Test window", picture: "", screen: false }, { id: "screen:test", name: "Test screen", picture: "", screen: true }];
    if (!this.#ownList) return null;
    const own = this.#window.getMediaSourceId();
    this.#sources = (await desktopCapturer.getSources({ types: ["window", "screen"], thumbnailSize: { width: 320, height: 240 } }))
      .filter((source) => source.id !== own);
    return this.#sources
      .map(({ id, name, thumbnail }) => ({ id, name, picture: thumbnail.isEmpty() ? "" : thumbnail.toDataURL(), screen: id.startsWith("screen:") }))
      .toSorted((a, b) => Number(a.screen) - Number(b.screen));
  }

  choose(id: string): void {
    this.#chosen = this.#sources.find((source) => source.id === id) ?? null;
  }

  /** The system's name for the chosen window, where the app knows it. */
  get chosenId(): string | null {
    return this.#chosen?.id ?? null;
  }

  grab(crop: Crop, around: WindowFrame | null): Promise<GrabbedFrame | null> {
    this.#requests += 1;
    const request = this.#requests;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.grabbed(request, null); }, GRAB_TIMEOUT_MS);
      this.#waiting.set(request, (frame) => { clearTimeout(timer); resolve(frame); });
      this.#window.webContents.send("grab", request, crop, around);
    });
  }

  grabbed(request: number, frame: GrabbedFrame | null): void {
    this.#waiting.get(request)?.(frame);
    this.#waiting.delete(request);
  }
}
