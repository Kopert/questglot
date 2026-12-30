import { expect, test } from "vitest";
import { cropArea, totalCrop } from "./crop.ts";

const crop = (top: number, right: number, bottom: number, left: number) => ({ top, right, bottom, left });
test("cuts the given pixels from each side", () => {
  expect(cropArea({ width: 1442, height: 1132 }, crop(51, 1, 1, 1))).toEqual({ x: 1, y: 51, width: 1440, height: 1080 });
});
test("a crop that would leave nothing is ignored", () => {
  expect(cropArea({ width: 100, height: 100 }, crop(60, 0, 40, 0))).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  expect(cropArea({ width: 100, height: 100 }, crop(0, 99, 0, 1))).toEqual({ x: 0, y: 0, width: 100, height: 100 });
});

test("the measured frame is added only to a picture of the measured size", () => {
  const byHand = { top: 1, right: 2, bottom: 3, left: 4 };
  const frame = { size: { width: 1442, height: 1132 }, crop: { top: 51, right: 1, bottom: 1, left: 1 } };
  expect(totalCrop(byHand, frame, { width: 1442, height: 1132 })).toEqual({ top: 52, right: 3, bottom: 4, left: 5 });
  expect(totalCrop(byHand, frame, { width: 1441, height: 1132 })).toEqual({ top: 52, right: 3, bottom: 4, left: 5 });
  expect(totalCrop(byHand, frame, { width: 2560, height: 1440 })).toBe(byHand);
  expect(totalCrop(byHand, null, { width: 1442, height: 1132 })).toBe(byHand);
});
