import { z } from "zod";
import { ACTIONS } from "./actions.ts";

const id = z.string().min(1);
const side = z.int().min(0).max(9999);
const name = z.string().trim().min(1).max(100);
const text = z.string().max(5000);
const action = z.enum(ACTIONS);

/** Everything the window can ask of the app. Checked again on arrival. */
export const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run"), action }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("save-again") }),
  z.object({ type: z.literal("settings-reset-seen") }),
  z.object({ type: z.literal("not-deleted-seen") }),
  z.object({ type: z.literal("choose-folder"), choice: z.enum(["own", "default", "other"]) }),
  z.object({ type: z.literal("check-account") }),
  z.object({ type: z.literal("confirm-account") }),
  z.object({ type: z.literal("refresh-usage") }),
  z.object({ type: z.literal("set-on-top"), on: z.boolean() }),
  z.object({ type: z.literal("leave-on-top") }),
  z.object({ type: z.literal("set-shortcut"), action, accelerator: z.string().max(60).nullable() }),
  z.object({ type: z.literal("try-shortcuts"), on: z.boolean() }),
  z.object({ type: z.literal("change-urls"), enabled: z.boolean().optional(), port: z.int().min(1024).max(65_535).optional(), newSecret: z.boolean().optional() }),
  z.object({ type: z.literal("create-profile"), name }),
  z.object({ type: z.literal("open-profile"), id }),
  z.object({ type: z.literal("delete-profile"), id }),
  z.object({
    type: z.literal("change-profile"), name: name.optional(), sourceLanguage: name.nullable().optional(), targetLanguage: name.optional(),
    crop: z.object({ top: side, right: side, bottom: side, left: side }).optional(), autoCrop: z.boolean().optional(),
  }),
  z.object({ type: z.literal("save-fact"), id: id.nullable(), text }),
  z.object({ type: z.literal("delete-fact"), id }),
  z.object({ type: z.literal("delete-capture"), id }),
  z.object({ type: z.literal("set-model"), model: name }),
  z.object({ type: z.literal("set-claude-path"), path: z.string().min(1).nullable() }),
  z.object({ type: z.literal("open-install-page") }),
  z.object({ type: z.literal("set-translator"), translator: z.enum(["claude", "endpoint"]) }),
  z.object({ type: z.literal("set-endpoint"), address: z.string().max(2000).optional(), model: z.string().trim().max(200).optional() }),
  z.object({ type: z.literal("set-endpoint-key"), key: z.string().max(2000).nullable() }),
]);
export type Command = z.infer<typeof command>;
