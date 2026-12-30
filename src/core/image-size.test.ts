import { expect, test } from "vitest";
import { fitForClaude } from "./image-size.ts";

test.each([
  [1440, 1080, 1440, 1080], [1920, 1080, 1920, 1080], [2560, 1440, 2560, 1440],
  [3840, 2160, 2576, 1449], [2160, 3840, 1449, 2576],
])("%ix%i is sent as %ix%i", (width, height, toWidth, toHeight) => {
  expect(fitForClaude(width, height)).toEqual({ width: toWidth, height: toHeight });
});
test("a very thin picture keeps at least one pixel", () => {
  expect(fitForClaude(100_000, 2)).toEqual({ width: 2576, height: 1 });
});
