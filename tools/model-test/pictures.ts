import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ContextPayload } from "../../src/core/context.ts";
import type { Truth } from "../../src/core/score.ts";

export const FOLDER = join(import.meta.dirname, "pictures");
export interface Picture {
  name: string;
  png: Buffer;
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

export async function readPictures(): Promise<Picture[]> {
  const names = (await readdir(FOLDER)).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5)).toSorted();
  return Promise.all(names.map(async (name) => {
    const { context, ...truth } = description.parse(JSON.parse(await readFile(join(FOLDER, `${name}.json`), "utf8")));
    return { name, png: await readFile(join(FOLDER, `${name}.png`)), truth, context };
  }));
}
