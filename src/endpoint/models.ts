import { z } from "zod";
import { isSameModel, TESTED, type ListedModel, type ModelList, type TestedModel } from "../shared/tested-models.ts";
import { send, type Answer, type Connection } from "./request.ts";

const flags = z.union([z.object({ vision: z.boolean() }).transform(({ vision }) => vision), z.array(z.string()).transform((names) => names.includes("vision"))]);
const offered = z.object({
  id: z.string().min(1),
  capabilities: flags.optional().catch(undefined),
  architecture: z.object({ input_modalities: z.array(z.string()) }).transform((it) => it.input_modalities.includes("image")).optional().catch(undefined),
});
const modelList = z.object({ data: z.array(z.unknown()) });
/** These are about the user and not about the place, so asking elsewhere would not help. */
const FINAL = [401, 402, 403, 429];

/** The recommended ones first. Models known to be bad come last, after those nobody has tried. */
export function arrange(names: readonly string[], results: readonly TestedModel[]): ListedModel[] {
  const place = ({ tested }: ListedModel): number => (tested ? { recommended: 0, usable: 1, "not-recommended": 3 }[tested.group] : 2);
  return [...new Set(names)]
    .map((name): ListedModel => ({ name, tested: results.find((result) => isSameModel(result.name, name)) ?? null }))
    .toSorted((a, b) => place(a) - place(b) || (a.tested?.misread ?? 0) - (b.tested?.misread ?? 0) || (a.tested?.seconds ?? 0) - (b.tested?.seconds ?? 0)
      || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

function readList(answer: Answer): string[] | null {
  const list = answer.kind === "ok" ? modelList.safeParse(answer.json).data : undefined;
  return list?.data.flatMap((entry) => {
    const { data } = offered.safeParse(entry);
    return data && data.capabilities !== false && data.architecture !== false ? [data.id] : [];
  }) ?? null;
}

/** Asks an endpoint which models it offers, leaving out those that cannot read pictures. */
export async function listModels({ address, key }: Connection, signal: AbortSignal): Promise<ModelList> {
  let message: string | null = null;
  try {
    for (const place of address.endsWith("/v1") ? [address] : [address, `${address}/v1`]) {
      for (const path of ["/models?detailed=true", "/models"]) {
        const answer = await send({ address: place, key }, path, { signal });
        const names = readList(answer);
        if (names) return { ok: true, address: place, models: arrange(names, TESTED.models) };
        if (answer.kind === "unreachable" || (answer.kind === "refused" && FINAL.includes(answer.status))) return { ok: false, message: answer.message };
        if (answer.kind === "refused") message ??= answer.message;
      }
    }
  } catch {
    return { ok: false, message: `${new URL(address).host} did not answer in time.` };
  }
  return { ok: false, message: message ?? "The endpoint gave no list of models." };
}
