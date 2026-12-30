import type { Failure, TranslationResult, Usage } from "../shared/types.ts";
import type { ContextPayload } from "./context.ts";
import type { Size } from "./image-size.ts";

/** `width` and `height` describe the picture being sent, `original` the capture it was made from. */
export interface TranslationRequest extends Size {
  png: Uint8Array;
  original: Size;
  context: ContextPayload;
  /** Called when its turn has come. */
  onStart?: () => void;
}
export type Outcome = { ok: true; result: TranslationResult } | { ok: false; failure: Failure };
export interface Translator {
  translate(request: TranslationRequest): Promise<Outcome>;
  onUsage(listener: (usage: Usage) => void): void;
  refreshUsage(): Promise<Usage | null>;
  stop(): Promise<void>;
}
