import type { Capture, Fact, Profile, TranslationResult } from "../../src/shared/types.ts";

export const fact = (id: string, text = `Fact ${id}`, locked = false): Fact => ({ id, text, locked });

export const result = (over: Partial<TranslationResult> = {}): TranslationResult => ({
  kind: "narration",
  blocks: [{ source: "原文", translation: "Text", speaker: null, box: null }],
  previousCorrection: null,
  factChanges: [],
  note: null,
  ...over,
});

export const said = (source: string, translation: string): TranslationResult =>
  result({ blocks: [{ source, translation, speaker: null, box: null }] });

export const capture = (id: string, over: Partial<Capture> = {}): Capture => ({
  id, takenAt: 1, width: 640, height: 480, hash: id, state: "done", result: result(), failure: null, updated: false, ...over,
});

export const profile = (over: Partial<Profile> = {}): Profile => ({
  id: "p1", name: "Game", sourceLanguage: null, targetLanguage: "English",
  crop: { top: 0, right: 0, bottom: 0, left: 0 }, autoCrop: true, facts: [], condenseFacts: false, ...over,
});
