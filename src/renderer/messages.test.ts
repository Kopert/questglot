import { expect, test } from "vitest";
import type { QueueStatus } from "../core/queue.ts";
import { failureText, pauseText } from "./messages.ts";

const paused = (translator: "claude" | "endpoint", status: Partial<Extract<QueueStatus, { state: "paused" }>>) =>
  pauseText({ translator, waiting: 1, queue: { state: "paused", reason: "auth", resumesAt: null, message: null, ...status } });

test("a pause names who refused, and repeats the words of the endpoint", () => {
  expect(paused("claude", {})).toBe("Translation is paused: there is no Claude login to use.");
  expect(paused("claude", { reason: "limit" })).toBe("Usage limit reached.");
  expect(paused("endpoint", { message: "Unknown key" })).toBe("Translation is paused: the endpoint refused the request. Unknown key");
  expect(paused("endpoint", { reason: "limit", message: "Out of credits" })).toBe("Translation is paused: the endpoint refused the request. Out of credits");
  expect(paused("endpoint", {})).toBe("Translation is paused until the endpoint is set up.");
  expect(paused("endpoint", { reason: "limit", message: "Slow down", resumesAt: Date.now() + 60_000 })).toMatch(/^The endpoint asks to wait\. Slow down Continues at .*\d/);
  expect(paused("endpoint", { reason: "user" })).toBe("Translation is paused.");
});
test("a failed capture says why, without naming a translator that may not have made it", () => {
  expect(failureText({ kind: "malformed" })).toBe("The answer could not be read.");
  expect(failureText({ kind: "timeout" })).toBe("The answer took too long.");
  expect(failureText({ kind: "process", message: "Could not reach localhost:1234" })).toBe("The translation failed: Could not reach localhost:1234");
  expect(failureText({ kind: "unavailable", message: "No such model" })).toBe("The translation failed: No such model");
});
