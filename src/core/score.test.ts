import { expect, test } from "vitest";
import { result } from "../../tests/support/samples.ts";
import type { Block, Box } from "../shared/types.ts";
import { score, type Truth } from "./score.ts";

const box: Box = { x1: 100, y1: 100, x2: 300, y2: 200 };
const truth = (...texts: Truth["texts"]): Truth => ({ width: 1000, height: 1000, texts });
const block = (source: string, at: Box | null = box): Block => ({ source, translation: "x", speaker: null, box: at });
const of = (texts: Truth["texts"], ...blocks: Block[]) => score(result({ blocks }), truth(...texts));
const chief = { text: "村長はもう寝ている。", box };

test("the right text in the right place", () => {
  expect(of([chief], block("村長はもう寝ている。"))).toEqual({ characters: 10, misread: 0, texts: 1, read: 1, placed: 1 });
});
test.each(["村長は もう\n寝ている。", "「村長はもう寝ている。」", "\"村長はもう寝ている。\""])("%j is no mistake", (source) => {
  expect(of([chief], block(source))).toMatchObject({ misread: 0, read: 1, placed: 1 });
});
test("full-width and usual forms are the same", () => {
  expect(of([{ text: "ＨＰ：１２〜", box }], block("HP:12~"))).toMatchObject({ misread: 0, placed: 1 });
});
test("a wrong character counts, and a missing text counts whole", () => {
  expect(of([chief], block("村長はもう寒ている。"))).toMatchObject({ misread: 1, read: 1, placed: 1 });
  expect(of([chief])).toEqual({ characters: 10, misread: 10, texts: 1, read: 0, placed: 0 });
  expect(of([chief], block("設定"))).toMatchObject({ misread: 10, read: 0, placed: 0 });
});
test("a text inside a larger block, or in two, is read but not placed", () => {
  expect(of([chief], block("設定村長はもう寝ている。終了"))).toMatchObject({ misread: 0, read: 1, placed: 0 });
  expect(of([chief], block("村長は"), block("もう寝ている。"))).toMatchObject({ misread: 0, read: 1, placed: 0 });
});
test.each([[44, 1], [46, 0]])("an edge that is off by %i of 1000 gives %i", (off, placed) => {
  expect(of([chief], block(chief.text, { ...box, x2: box.x2 + off }))).toMatchObject({ read: 1, placed });
  expect(of([chief], block(chief.text, { ...box, y1: box.y1 - off }))).toMatchObject({ read: 1, placed });
});
test("the same text in two places needs a box for each", () => {
  const other = { x1: 600, y1: 600, x2: 800, y2: 700 };
  expect(of([chief, { ...chief, box: other }], block(chief.text), block(chief.text, other))).toMatchObject({ read: 2, placed: 2 });
  expect(of([chief, { ...chief, box: other }], block(chief.text))).toMatchObject({ placed: 1 });
  expect(of([chief], block(chief.text, null))).toMatchObject({ read: 1, placed: 0 });
});
test("what is found in a picture without text was made up", () => {
  expect(of([])).toEqual({ characters: 0, misread: 0, texts: 0, read: 0, placed: 0 });
  expect(of([], block("敵"))).toMatchObject({ misread: 1 });
});
