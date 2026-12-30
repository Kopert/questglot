import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ContextPayload } from "./context.ts";
import type { Truth } from "./score.ts";

/** A drawn picture whose texts are known. */
export interface TestPicture {
  name: string;
  png: Uint8Array;
  truth: Truth;
  context: ContextPayload;
}

const box = z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() });
const description = z.object({
  width: z.number(), height: z.number(),
  context: z.object({
    targetLanguage: z.string(), sourceLanguage: z.string().nullable(), condenseFacts: z.boolean(),
    facts: z.array(z.object({ id: z.string(), text: z.string(), locked: z.boolean() })), recent: z.array(z.object({ source: z.string(), translation: z.string() })),
  }),
  texts: z.array(z.object({ text: z.string(), box })),
});

export async function readTestPicture(folder: string, name: string): Promise<TestPicture> {
  const [png, text] = await Promise.all([readFile(join(folder, `${name}.png`)), readFile(join(folder, `${name}.json`), "utf8")]);
  const { context, ...truth } = description.parse(JSON.parse(text));
  return { name, png, truth, context };
}
