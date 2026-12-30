import { expect, test } from "vitest";
import type { Block, Box } from "../shared/types.ts";
import { layoutOverlay } from "./overlay-layout.ts";

const picture = { width: 400, height: 300 };
const block = (box: Box | null, translation = "Hi", source = "一"): Block => ({ source, translation, speaker: null, box });
const box = (x1: number, y1: number, x2: number, y2: number): Box => ({ x1, y1, x2, y2 });
/** Every character is half as wide as the font is high. Text without spaces may break anywhere, words may not. */
const heightOf = (text: string, font: number, width: number): number => Math.ceil(text.length / Math.max(Math.floor(width / (font / 2)), 1)) * font;
const measure = (text: string, font: number, width: number): { width: number; height: number } => {
  const word = text.startsWith("x") ? 0 : Math.max(...text.split(" ").map((w) => w.length)) * (font / 2);
  return { width: Math.max(width, word), height: heightOf(text, font, Math.max(width, word)) };
};
const layout = (...blocks: Block[]) => layoutOverlay(blocks, picture, measure);

test("boxes grow by 4 pixels on each side", () => {
  expect(layout(block(box(100, 100, 200, 130)))[0]?.box).toEqual(box(96, 96, 204, 134));
});
test("boxes stay inside the picture", () => {
  expect(layout(block(box(0, 1, 399, 300)))[0]?.box).toEqual(box(0, 0, 400, 300));
});
test("text starts at the size of the original lines", () => {
  expect(layout(block(box(100, 100, 300, 140)))[0]?.fontPx).toBeGreaterThan(layout(block(box(100, 100, 300, 140), "Hi", "一\n二"))[0]?.fontPx ?? 99);
});
test("text shrinks until it fits", () => {
  const [placed] = layout(block(box(100, 100, 200, 140), "x".repeat(40)));
  expect(placed?.box).toEqual(box(96, 96, 204, 144));
  expect(placed?.fontPx).toBeGreaterThanOrEqual(12);
  expect(heightOf("x".repeat(40), placed?.fontPx ?? 0, 108)).toBeLessThanOrEqual(48);
});
test("at 12 pixels the box grows downward instead", () => {
  const [placed] = layout(block(box(100, 100, 160, 110), "x".repeat(60)));
  expect(placed?.fontPx).toBe(12);
  expect(placed?.box).toEqual(box(96, 96, 164, 96 + heightOf("x".repeat(60), 12, 68)));
});
test("at 12 pixels a box first grows sideways into free space, so rows do not cover each other", () => {
  // "Two words" takes 54 pixels in one line, and the boxes are 48 wide.
  const [first, second] = layout(block(box(100, 100, 140, 112), "Two words"), block(box(100, 118, 140, 130), "Two words"));
  expect(first).toMatchObject({ fontPx: 12, box: { x1: 96, y1: 96, y2: 116 } });
  expect((first?.box.x2 ?? 0) - 96).toBeGreaterThanOrEqual(54);
  expect(second?.box.y1).toBe(114);
  expect(first?.box.x2).toBeLessThan(160);
});
test("a box grows to the left where the right has no room", () => {
  const [atEdge] = layout(block(box(356, 100, 396, 112), "Two words"), block(box(356, 118, 396, 130)));
  expect(atEdge?.box).toMatchObject({ y1: 96, y2: 116, x2: 400 });
  const [, besideAnother] = layout(block(box(152, 100, 200, 112), "Hi"), block(box(100, 100, 140, 112), "Two words"), block(box(100, 118, 140, 130)));
  expect(besideAnother?.box).toMatchObject({ y1: 96, y2: 116, x2: 148 });
});
test("a box grows downward when another text is in the way on both sides", () => {
  const [, placed] = layout(block(box(152, 100, 200, 112)), block(box(100, 100, 140, 112), "Some more words"), block(box(40, 100, 88, 112)), block(box(100, 118, 140, 130)));
  expect(placed?.box).toEqual(box(96, 96, 144, 120));
});
test("a box that would grow past the bottom moves up", () => {
  const [placed] = layout(block(box(100, 280, 160, 290), "x".repeat(60)));
  expect(placed?.box.y2).toBe(300);
  expect(placed?.box.y1).toBe(300 - heightOf("x".repeat(60), 12, 68));
});
test("text shrinks rather than breaking a word", () => {
  const [placed] = layout(block(box(100, 100, 152, 130), "Settings"));
  expect(placed?.box).toEqual(box(96, 96, 156, 134));
  expect(placed?.fontPx).toBe(15);
});
test("a box with fractions of a pixel does not shrink the text", () => {
  const rounded = (text: string, font: number, width: number) => ({ ...measure(text, font, width), width: Math.ceil(measure(text, font, width).width) });
  const at = (x2: number) => layoutOverlay([block(box(100, 100, x2, 130))], picture, rounded)[0]?.fontPx;
  expect(at(200.4)).toBe(at(200));
});
test("a word that is still too wide widens the box, inside the picture", () => {
  expect(layout(block(box(100, 100, 120, 120), "Settings"))[0]).toMatchObject({ fontPx: 12, box: { x1: 96, x2: 144 } });
  expect(layout(block(box(376, 100, 396, 120), "Settings"))[0]).toMatchObject({ fontPx: 12, box: { x1: 352, x2: 400 } });
});
test("blocks without a box or a translation are left out", () => {
  expect(layout(block(null), block(box(1, 1, 50, 50), "  "))).toEqual([]);
});
