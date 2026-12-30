import type { Block, Box } from "../shared/types.ts";

export interface PlacedBlock {
  block: Block;
  box: Box;
  fontPx: number;
}
/** The space a text takes at a font size when it wraps at a width. A long word can make it wider than that. */
export type Measure = (text: string, fontPx: number, widthPx: number) => { width: number; height: number };

const PADDING = 4;
const SMALLEST_FONT = 12;
const LARGEST_FONT = 40;
/** How much of a line's height its letters take. */
const LETTER_SHARE = 0.8;

/** Places translations over the original text. All sizes are in the pixels in which the picture is shown. */
export function layoutOverlay(blocks: readonly Block[], picture: { width: number; height: number }, measure: Measure): PlacedBlock[] {
  return blocks.flatMap((block): PlacedBlock[] => {
    if (!block.box || block.translation.trim() === "") return [];
    const x1 = Math.max(block.box.x1 - PADDING, 0);
    const y1 = Math.max(block.box.y1 - PADDING, 0);
    const x2 = Math.min(block.box.x2 + PADDING, picture.width);
    const y2 = Math.min(block.box.y2 + PADDING, picture.height);
    const lineHeight = (block.box.y2 - block.box.y1) / block.source.split("\n").length;
    let fontPx = Math.min(Math.max(Math.round(lineHeight * LETTER_SHARE), SMALLEST_FONT), LARGEST_FONT);
    // Measured sizes are whole pixels, so up to one more than the width is only rounding.
    let needed = measure(block.translation, fontPx, x2 - x1);
    while (fontPx > SMALLEST_FONT && (needed.height > y2 - y1 || needed.width >= x2 - x1 + 1)) {
      fontPx -= 1;
      needed = measure(block.translation, fontPx, x2 - x1);
    }
    const width = Math.min(Math.max(x2 - x1, needed.width), picture.width);
    const height = Math.min(Math.max(y2 - y1, needed.height), picture.height);
    const left = Math.min(x1, picture.width - width);
    const top = Math.min(y1, picture.height - height);
    return [{ block, box: { x1: left, y1: top, x2: left + width, y2: top + height }, fontPx }];
  });
}
