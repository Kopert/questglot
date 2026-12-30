import { expect, test } from "vitest";
import { LIMITS } from "../shared/limits.ts";
import { buildSystemPrompt } from "./prompt.ts";

test("the prompt states the same fact limits the app enforces", () => {
  expect(buildSystemPrompt()).toContain(`${String(LIMITS.facts)} facts`);
  expect(buildSystemPrompt()).toContain(`${String(LIMITS.factCharacters)} characters`);
});
test("the prompt names every field the app reads", () => {
  for (const field of ["kind", "blocks", "source", "translation", "speaker", "box", "previousCorrection", "factChanges", "note", "condenseFacts", "targetLanguage", "locked"]) {
    expect(buildSystemPrompt()).toContain(field);
  }
});
