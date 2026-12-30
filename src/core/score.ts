import type { Box, TranslationResult } from "../shared/types.ts";

/** What is really written in a picture, and where, in pixels. */
export interface Truth {
  width: number;
  height: number;
  texts: { text: string; box: Box }[];
}
export interface Score {
  characters: number;
  misread: number;
  texts: number;
  read: number;
  placed: number;
}

/** How far an edge may be off, as a part of the picture's size. */
const TOLERANCE = 0.045;
/** With more wrong characters than this, it is another text. */
const MOST_WRONG = 1 / 4;

/** Leaves out what makes no difference to a reader: spaces, quotation marks, and wide or narrow forms. */
const plain = (text: string): string => text.normalize("NFKC").replaceAll("〜", "~").replace(/[\s「」『』"“”]/g, "");

/** The fewest changes that turn `wanted` into `text`, or into any part of `text`. */
function distance(wanted: string, text: string, anyPart: boolean): number {
  let above = Array.from({ length: text.length + 1 }, (_, i) => (anyPart ? 0 : i));
  for (const [i, character] of Array.from(wanted).entries()) {
    const row = [i + 1];
    for (let j = 1; j <= text.length; j += 1) {
      row.push(Math.min((above[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (above[j - 1] ?? 0) + (character === text[j - 1] ? 0 : 1)));
    }
    above = row;
  }
  return anyPart ? Math.min(...above) : (above.at(-1) ?? 0);
}

/** Compares an answer with the truth. How well it is translated is for a person to judge. */
export function score({ blocks }: TranslationResult, { width, height, texts }: Truth): Score {
  const found = blocks.map(({ source, box }) => ({ text: plain(source), box }));
  const everything = found.map(({ text }) => text).join("");
  if (texts.length === 0) return { characters: 0, misread: everything.length, texts: 0, read: 0, placed: 0 };
  const total: Score = { characters: 0, misread: 0, texts: texts.length, read: 0, placed: 0 };
  const isNear = (a: Box, b: Box): boolean =>
    Math.max(Math.abs(a.x1 - b.x1), Math.abs(a.x2 - b.x2)) <= width * TOLERANCE && Math.max(Math.abs(a.y1 - b.y1), Math.abs(a.y2 - b.y2)) <= height * TOLERANCE;
  for (const { text, box } of texts) {
    const wanted = plain(text);
    const isClose = (wrong: number): boolean => wrong <= wanted.length * MOST_WRONG;
    const wrong = distance(wanted, everything, true);
    total.characters += wanted.length;
    total.misread += wrong;
    if (isClose(wrong)) total.read += 1;
    const place = found.findIndex((block) => block.box !== null && isNear(block.box, box) && isClose(distance(wanted, block.text, false)));
    if (place !== -1) {
      total.placed += 1;
      found.splice(place, 1);
    }
  }
  return total;
}
