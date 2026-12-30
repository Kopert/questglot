import { z } from "zod";
import type { Box, FactChange, TranslationResult } from "../shared/types.ts";
import type { Size } from "./image-size.ts";

const optionalText = z.string().trim().transform((text) => (text === "" ? null : text)).nullable().catch(null);
const factChange = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), text: z.string() }),
  z.object({ op: z.literal("replace"), id: z.string(), text: z.string() }),
  z.object({ op: z.literal("remove"), id: z.string() }),
]);

// The blocks have to be right. Everything else falls back to "nothing", so a small slip does not cost a translation.
const answer = z.object({
  kind: z.enum(["narration", "dialogue", "menu", "title", "other"]).catch("other"),
  blocks: z.array(z.object({
    source: z.string(),
    translation: z.string(),
    speaker: optionalText,
    box: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable().catch(null),
  })),
  previousCorrection: optionalText,
  factChanges: z.array(z.unknown()).catch([]),
  note: optionalText,
});

function placeBox(box: readonly [number, number, number, number] | null, sent: Size, original: Size): Box | null {
  if (!box) return null;
  const place = (value: number, from: number, to: number): number => Math.min(Math.max(Math.round((value * to) / from), 0), to);
  const x1 = place(box[0], sent.width, original.width);
  const y1 = place(box[1], sent.height, original.height);
  const x2 = place(box[2], sent.width, original.width);
  const y2 = place(box[3], sent.height, original.height);
  return x2 > x1 && y2 > y1 ? { x1, y1, x2, y2 } : null;
}

function readJson(raw: string): unknown {
  // Some servers put the thoughts of the model before its answer.
  const text = raw.slice(raw.lastIndexOf("</think>") + 1);
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

type RawBox = readonly [number, number, number, number];

/** Checks Claude's answer. `sent` is the size of the picture Claude saw, `original` the size of the capture. */
export function parseResult(raw: string, sent: Size, original: Size): TranslationResult | null {
  return parse(raw, (box) => placeBox(box, sent, original));
}

/** No slip of a model that works from 0 to 1000, but a sign that all its boxes are in some other scale. */
const OTHER_SCALE = 1050;

/** Checks an answer with boxes from 0 to 1000. Boxes that would end up in a wrong place are left out. */
export function parseRelativeResult(raw: string, original: Size): TranslationResult | null {
  const scale = { width: 1000, height: 1000 };
  const result = parse(raw, (box) => (box?.every((value) => value >= 0 && value <= 1000) ? placeBox(box, scale, original) : null));
  const isOtherScale = answer.safeParse(readJson(raw)).data?.blocks.some(({ box }) => box?.some((value) => value > OTHER_SCALE)) ?? false;
  return result && isOtherScale ? { ...result, blocks: result.blocks.map((block) => ({ ...block, box: null })) } : result;
}

function parse(raw: string, place: (box: RawBox | null) => Box | null): TranslationResult | null {
  const parsed = answer.safeParse(readJson(raw));
  if (!parsed.success) return null;
  const { blocks, factChanges, ...rest } = parsed.data;
  return {
    ...rest,
    blocks: blocks.map((block) => ({ ...block, box: place(block.box) })),
    factChanges: factChanges.flatMap((change): FactChange[] => {
      const checked = factChange.safeParse(change);
      return checked.success ? [checked.data] : [];
    }),
  };
}
