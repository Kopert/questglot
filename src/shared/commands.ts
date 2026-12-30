import { z } from "zod";

const id = z.string().min(1);
const action = z.enum(["capture", "previous", "next", "view"]);

/** Everything the window can ask of the app. Checked again on arrival. */
export const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run"), action }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("retry"), id }),
  z.object({ type: z.literal("choose-folder"), choice: z.enum(["own", "default", "other"]) }),
  z.object({ type: z.literal("check-account") }),
  z.object({ type: z.literal("confirm-account") }),
  z.object({ type: z.literal("refresh-usage") }),
  z.object({ type: z.literal("set-on-top"), on: z.boolean() }),
  z.object({ type: z.literal("set-shortcut"), action, accelerator: z.string().max(60).nullable() }),
  z.object({ type: z.literal("remove-leftover-shortcuts") }),
  z.object({ type: z.literal("change-urls"), enabled: z.boolean().optional(), port: z.int().min(1024).max(65_535).optional(), newSecret: z.boolean().optional() }),
  z.object({ type: z.literal("open-install-page") }),
]);
export type Command = z.infer<typeof command>;
