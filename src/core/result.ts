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
  try {
    return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

/** Checks Claude's answer. `sent` is the size of the picture Claude saw, `original` the size of the capture. */
export function parseResult(raw: string, sent: Size, original: Size): TranslationResult | null {
  const parsed = answer.safeParse(readJson(raw));
  if (!parsed.success) return null;
  const { blocks, factChanges, ...rest } = parsed.data;
  return {
    ...rest,
    blocks: blocks.map((block) => ({ ...block, box: placeBox(block.box, sent, original) })),
    factChanges: factChanges.flatMap((change): FactChange[] => {
      const checked = factChange.safeParse(change);
      return checked.success ? [checked.data] : [];
    }),
  };
}
