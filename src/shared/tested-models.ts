import { z } from "zod";
import results from "./tested-models.json" with { type: "json" };

/** From best to worst. */
export const GROUPS = ["recommended", "usable", "not-recommended"] as const;
export type Group = (typeof GROUPS)[number];

const part = z.number().min(0).max(1);
const testedModel = z.object({
  name: z.string().min(1),
  group: z.enum(GROUPS),
  /** Parts of all characters, of all texts, and of all requests. */
  misread: part, placed: part, answered: part,
  seconds: z.number().positive(),
  /** Shown to the user, such as the reason for a worse group than the numbers give. */
  note: z.string().min(1).nullable(),
});
export type TestedModel = z.infer<typeof testedModel>;

/** How the numbers come about and how to repeat them: docs/model-testing.md */
export const TESTED = z.object({ date: z.string().nullable(), service: z.string().nullable(), models: z.array(testedModel) }).parse(results);

/** A model that an endpoint offers. */
export interface ListedModel {
  name: string;
  tested: TestedModel | null;
}
/** `address` is the one that worked, which can have a /v1 that was missing. */
export type ModelList = { ok: true; address: string; models: ListedModel[] } | { ok: false; message: string };

/** What a model made of one picture. */
export type TryResult = { ok: true; texts: number; read: number; placed: number; seconds: number } | { ok: false; message: string };

export function groupOf({ misread, placed, answered, seconds }: Pick<TestedModel, "misread" | "placed" | "answered" | "seconds">): Group {
  if (misread <= 0.02 && placed >= 0.85 && answered === 1 && seconds <= 15) return "recommended";
  return misread <= 0.05 && answered >= 0.9 ? "usable" : "not-recommended";
}

/** Services put the maker's name before the model, or not. Anything after the name makes it another model. */
export function isSameModel(one: string, other: string): boolean {
  const plain = (name: string): string => name.slice(name.lastIndexOf("/") + 1).toLowerCase();
  return plain(one) === plain(other);
}
