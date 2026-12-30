export type { Action } from "./actions.ts";
export type Kind = "narration" | "dialogue" | "menu" | "title" | "other";
export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface Block {
  source: string;
  translation: string;
  speaker: string | null;
  box: Box | null;
}
export interface Fact {
  id: string;
  text: string;
  locked: boolean;
}
export type FactChange =
  | { op: "add"; text: string }
  | { op: "replace"; id: string; text: string }
  | { op: "remove"; id: string };
export interface TranslationResult {
  kind: Kind;
  blocks: Block[];
  previousCorrection: string | null;
  factChanges: FactChange[];
  note: string | null;
}
export type Failure =
  | { kind: "limit"; resetsAt: number | null; message?: string }
  | { kind: "auth"; message?: string }
  | { kind: "malformed" }
  | { kind: "timeout" }
  | { kind: "process"; message: string }
  /** Trying the same again would not help, such as for a model that does not exist. */
  | { kind: "unavailable"; message: string };
export interface Capture {
  id: string;
  takenAt: number;
  width: number;
  height: number;
  hash: string;
  state: "waiting" | "translating" | "done" | "failed";
  /** Also the old one while the capture is translated again. */
  result: TranslationResult | null;
  /** Beside a result when a new try failed. */
  failure: Failure | null;
  updated: boolean;
}
export interface Crop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
/** What surrounds the content of a window, for a picture of the given size. */
export interface WindowFrame {
  size: { width: number; height: number };
  crop: Crop;
}
export interface Profile {
  id: string;
  name: string;
  sourceLanguage: string | null;
  targetLanguage: string;
  /** Cut off in addition to the measured frame. */
  crop: Crop;
  autoCrop: boolean;
  facts: Fact[];
  condenseFacts: boolean;
}
export interface UsageWindow {
  usedFraction: number;
  resetsAt: number;
}
/** `receivedAt` is in milliseconds, like every other time in the app. */
export interface Usage {
  fiveHour: UsageWindow | null;
  week: UsageWindow | null;
  receivedAt: number;
}
export type AccountStatus =
  | { state: "ready"; email: string | null; plan: string | null }
  | { state: "loggedOut" }
  | { state: "noClaude" }
  | { state: "unknown" };
