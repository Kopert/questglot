import { z } from "zod";

const id = z.string().min(1);

/** Everything the window can ask of the app. Checked again on arrival. */
export const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run"), action: z.enum(["capture", "previous", "next", "view"]) }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("retry"), id }),
]);
export type Command = z.infer<typeof command>;
