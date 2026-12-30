import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { LIMITS } from "../shared/limits.ts";
import { buildSystemPrompt } from "./prompt.ts";

test("the prompt states the same fact limits the app enforces", () => {
  expect(buildSystemPrompt("pixels")).toContain(`${String(LIMITS.facts)} facts`);
  expect(buildSystemPrompt("pixels")).toContain(`${String(LIMITS.factCharacters)} characters`);
});
test("the prompt names every field the app reads", () => {
  for (const field of ["kind", "blocks", "source", "translation", "speaker", "box", "previousCorrection", "factChanges", "note", "condenseFacts", "targetLanguage", "locked"]) {
    expect(buildSystemPrompt("pixels")).toContain(field);
  }
});
test("Claude gets the prompt that was tried out with it", () => {
  // Change this only together with a new test of the translations.
  expect(createHash("sha256").update(buildSystemPrompt("pixels")).digest("hex")).toBe("c572f4e57fb76014cbf724d9f8751d49714efe95e4c044a265f8d63f529576fb");
});
test("other models are asked for boxes from 0 to 1000, and otherwise the same", () => {
  const relative = "box is [left, top, right, bottom], each from 0 to 1000 relative to the width and height of the screenshot, tight around the original text.";
  expect(buildSystemPrompt("relative")).toContain(relative);
  expect(buildSystemPrompt("relative").replace(relative, "box is in absolute pixels of the screenshot, tight around the original text.")).toBe(buildSystemPrompt("pixels"));
});
