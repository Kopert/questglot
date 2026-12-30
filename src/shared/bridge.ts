import type { Command } from "./commands.ts";
import type { AppState } from "./state.ts";
import type { ModelList, TryResult } from "./tested-models.ts";
import type { Crop, WindowFrame } from "./types.ts";

/** A window or monitor that can be captured. `picture` is a small preview as a data URL, or empty. */
export interface Source {
  id: string;
  name: string;
  picture: string;
  screen: boolean;
}
export interface GrabbedFrame {
  png: Uint8Array;
  width: number;
  height: number;
}

/** What the preload script offers the window. */
export interface Bridge {
  command(command: Command): Promise<void>;
  /** Opens a terminal to log in. Null when Claude Code was not found. */
  login(): Promise<{ opened: boolean; text: string } | null>;
  /** Asks the endpoint what it offers. */
  models(): Promise<ModelList>;
  /** Sends one drawn picture to the chosen model. */
  testModel(): Promise<TryResult>;
  state(): Promise<AppState>;
  onState(listener: (state: AppState) => void): void;
  image(captureId: string): Promise<Uint8Array>;
  /** The app's own list, or null where the system shows a picker itself. */
  sources(): Promise<Source[] | null>;
  chooseSource(id: string): Promise<void>;
  onGrab(listener: (request: number, crop: Crop, frame: WindowFrame | null) => void): void;
  grabbed(request: number, frame: GrabbedFrame | null): Promise<void>;
  streaming(on: boolean): Promise<void>;
  /** The picture of the game window has another size now. */
  resized(): Promise<void>;
}
