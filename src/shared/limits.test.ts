import { expect, test } from "vitest";
import { LIMITS } from "./limits.ts";

test("limits keep each request to Claude small", () => {
  expect(LIMITS).toEqual({ facts: 30, factCharacters: 2000, recentCaptures: 8, recentCharacters: 1500, requestTimeoutMs: 60_000 });
});
