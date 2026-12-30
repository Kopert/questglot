import type { Block, Box } from "../shared/types.ts";

export interface PlacedBlock {
  block: Block;
  box: Box;
  fontPx: number;
}
/** The space a text takes at a font size when it wraps at a width. A long word can make it wider than that. */
export type Measure = (text: string, fontPx: number, widthPx: number) => { width: number; height: number };

const PADDING = 4;
/** Steps in which a box is tried wider. */
const WIDER_BY = 6;
const SMALLEST_FONT = 12;
const LARGEST_FONT = 40;
/** How much of a line's height its letters take. */
const LETTER_SHARE = 0.8;

const grow = ({ x1, y1, x2, y2 }: Box, picture: { width: number; height: number }): Box =>
  ({ x1: Math.max(x1 - PADDING, 0), y1: Math.max(y1 - PADDING, 0), x2: Math.min(x2 + PADDING, picture.width), y2: Math.min(y2 + PADDING, picture.height) });

const overlap = (a: Box, b: Box): boolean => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** The free space beside a box, up to the next text or the edge of the picture. */
function freeSpace(own: Box, others: readonly Box[], pictureWidth: number): { x1: number; x2: number } {
  const beside = others.filter((other) => other.y1 < own.y2 && other.y2 > own.y1);
  return {
    x1: Math.min(own.x1, Math.max(0, ...beside.filter((other) => other.x2 <= own.x1).map((other) => other.x2))),
    x2: Math.max(own.x2, Math.min(pictureWidth, ...beside.filter((other) => other.x1 >= own.x2).map((other) => other.x1))),
  };
}

/** Places translations over the original text. All sizes are in the pixels in which the picture is shown. */
export function layoutOverlay(blocks: readonly Block[], picture: { width: number; height: number }, measure: Measure): PlacedBlock[] {
  const shown = blocks.flatMap((block) => (block.box && block.translation.trim() !== "" ? [{ block, own: block.box, grown: grow(block.box, picture) }] : []));
  return shown.map(({ block, own, grown }): PlacedBlock => {
    const { x1, y1, x2, y2 } = grown;
    const lineHeight = (own.y2 - own.y1) / block.source.split("\n").length;
    let fontPx = Math.min(Math.max(Math.round(lineHeight * LETTER_SHARE), SMALLEST_FONT), LARGEST_FONT);
    // Measured sizes are whole pixels, so up to one more than the width is only rounding.
    let needed = measure(block.translation, fontPx, x2 - x1);
    while (fontPx > SMALLEST_FONT && (needed.height > y2 - y1 || needed.width >= x2 - x1 + 1)) {
      fontPx -= 1;
      needed = measure(block.translation, fontPx, x2 - x1);
    }
    const place = ({ width, height }: { width: number; height: number }, right: number): Box => {
      const size = { width: Math.min(Math.max(x2 - x1, width), picture.width), height: Math.min(Math.max(y2 - y1, height), picture.height) };
      const left = Math.min(x1, right - size.width);
      const top = Math.min(y1, picture.height - size.height);
      return { x1: left, y1: top, x2: left + size.width, y2: top + size.height };
    };
    let box = place(needed, picture.width);
    // A box that grew downward may cover the next line of a menu. Then free space at the side is used instead.
    const others = shown.filter((other) => other.block !== block);
    const covers = (): boolean => needed.height > y2 - y1 && others.some((other) => overlap(box, other.own));
    const free = freeSpace(grown, others.map((other) => other.grown), picture.width);
    for (let width = box.x2 - box.x1 + WIDER_BY; covers() && width < free.x2 - free.x1 + WIDER_BY; width += WIDER_BY) {
      const tried = Math.min(width, free.x2 - free.x1);
      const { height } = measure(block.translation, fontPx, tried);
      if (height >= needed.height) continue;
      needed = { width: tried, height };
      box = place(needed, free.x2);
    }
    return { block, box, fontPx };
  });
}
