import { describe, expect, test } from "vitest";
import { parseRelativeResult, parseResult } from "./result.ts";

const size = { width: 1440, height: 1080 };
const answer = (over: Record<string, unknown> = {}): string => JSON.stringify({
  kind: "menu", blocks: [{ source: "新遊戲開始", translation: "New Game", speaker: null, box: [1, 1, 9, 9] }],
  previousCorrection: null, factChanges: [], note: null, ...over });
const raw = (box: unknown): string => answer({ blocks: [{ source: "新遊戲開始", translation: "New Game", speaker: null, box }] });
const boxOf = (text: string, sent = size) => parseResult(text, sent, size)?.blocks[0]?.box;

describe("boxes", () => {
  test("are clipped to the picture", () => { expect(boxOf(raw([-5, 10, 2000, 60]))).toEqual({ x1: 0, y1: 10, x2: 1440, y2: 60 }); });
  test("are scaled back when the picture was resized", () => {
    expect(boxOf(raw([10, 10, 20, 20]), { width: 720, height: 540 })).toEqual({ x1: 20, y1: 20, x2: 40, y2: 40 });
  });
  test.each([[[50, 50, 40, 60]], [[2000, 10, 2100, 60]], [[1, 2, 3]], ["left"], [null], [undefined]])("%j is unusable, but the text is kept", (box) => {
    const block = parseResult(raw(box), size, size)?.blocks[0];
    expect(block).toMatchObject({ translation: "New Game", box: null });
  });
});

describe("boxes from 0 to 1000", () => {
  const relative = (box: unknown) => parseRelativeResult(raw(box), { width: 1280, height: 960 })?.blocks[0];
  test("are placed on the picture", () => { expect(relative([500, 250, 1000, 500])?.box).toEqual({ x1: 640, y1: 240, x2: 1280, y2: 480 }); });
  test.each([[[500, 250, 1001, 500]], [[-1, 250, 900, 500]], [[1100, 700, 1200, 740]]])("%j is in another scale, so only the text is kept", (box) => {
    expect(relative(box)).toMatchObject({ translation: "New Game", box: null });
  });
  const boxes = (...all: number[][]) => parseRelativeResult(answer({ blocks: all.map((box) => ({ source: "a", translation: "b", speaker: null, box })) }), { width: 1000, height: 1000 })
    ?.blocks.map(({ box }) => box !== null);
  test("one box that is clearly in pixels makes the others doubtful too", () => { expect(boxes([100, 100, 900, 200], [100, 800, 1180, 900])).toEqual([false, false]); });
  test("a small slip costs only its own box", () => { expect(boxes([100, 100, 900, 200], [100, 800, 1003, 900])).toEqual([true, false]); });
});

describe("the answer", () => {
  test("may follow the thoughts of the model", () => {
    const text = `<think>Maybe {"blocks": 1}?</think>\n${answer()}`;
    expect(parseResult(text, size, size)?.blocks).toHaveLength(1);
    expect(parseRelativeResult(text, size)?.blocks).toHaveLength(1);
  });
  test("may be wrapped in a code fence or a sentence", () => {
    expect(parseResult(`\`\`\`json\n${answer()}\n\`\`\``, size, size)).not.toBeNull();
    expect(parseResult(`Here it is: ${answer()}`, size, size)).not.toBeNull();
  });
  test.each(["Sorry, I can't", "", "{", "[]", "{}", answer({ blocks: "none" }), answer({ blocks: [{ source: "x" }] })])("%j is malformed", (text) => {
    expect(parseResult(text, size, size)).toBeNull();
  });
  test("without any text is valid", () => { expect(parseResult(answer({ blocks: [] }), size, size)?.blocks).toEqual([]); });
  test("tolerates missing extras and an unknown kind", () => {
    expect(parseResult('{"kind":"poem","blocks":[{"source":"a","translation":"b"}]}', size, size)).toEqual({
      kind: "other", blocks: [{ source: "a", translation: "b", speaker: null, box: null }], previousCorrection: null, factChanges: [], note: null });
  });
  test("keeps valid fact changes and skips broken ones", () => {
    const factChanges = [{ op: "add", text: "A" }, { op: "replace", id: "1", text: "B" }, { op: "remove", id: "2" }, { op: "burn" }, { op: "remove" }];
    expect(parseResult(answer({ factChanges }), size, size)?.factChanges).toEqual(factChanges.slice(0, 3));
  });
  test("treats blank optional text as absent", () => {
    const text = answer({ note: " ", previousCorrection: "", blocks: [{ source: "a", translation: "b", speaker: "", box: null }] });
    expect(parseResult(text, size, size)).toMatchObject({ note: null, previousCorrection: null, blocks: [{ speaker: null }] });
  });
});
