import { z } from "zod";
import type { ContextPayload } from "../core/context.ts";
import type { Size } from "../core/image-size.ts";
import { parseResult } from "../core/result.ts";
import { LIMITS } from "../shared/limits.ts";
import type { Failure, TranslationResult, Usage } from "../shared/types.ts";
import { claudeArguments, claudeEnvironment } from "./environment.ts";
import { ClaudeProcess, type Reply } from "./process.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { usageFromEvent, usageFromText } from "./usage.ts";

/** `width` and `height` describe the picture being sent, `original` the capture it was made from. */
export interface TranslationRequest extends Size {
  png: Uint8Array;
  original: Size;
  context: ContextPayload;
}
export type Outcome = { ok: true; result: TranslationResult } | { ok: false; failure: Failure };
export interface Translator {
  translate(request: TranslationRequest): Promise<Outcome>;
  onUsage(listener: (usage: Usage) => void): void;
  refreshUsage(): Promise<Usage | null>;
  stop(): Promise<void>;
}
export interface ClaudeOptions {
  claudePath: string;
  configDir: string | null;
  model: string;
  workDir: string;
  baseEnv: NodeJS.ProcessEnv;
  timeoutMs?: number;
  log?: (text: string) => void;
}

const limitEvent = z.object({
  type: z.literal("rate_limit_event"),
  rate_limit_info: z.object({ status: z.string(), resetsAt: z.number().nullable().catch(null) }),
});
const AUTH_ERRORS = ["authentication_failed", "oauth_org_not_allowed"];

/** Translates through one Claude Code process, which is replaced whenever it stops behaving. */
export class ClaudeTranslator implements Translator {
  readonly #options: ClaudeOptions;
  readonly #listeners: ((usage: Usage) => void)[] = [];
  #process: ClaudeProcess | null = null;
  #last: Promise<unknown> = Promise.resolve();
  #stopped = false;
  /** Set when Claude refuses the current request because a usage limit is reached. */
  #refusal: { resetsAt: number | null } | null = null;

  constructor(options: ClaudeOptions) {
    this.#options = options;
  }

  onUsage(listener: (usage: Usage) => void): void {
    this.#listeners.push(listener);
  }

  translate(request: TranslationRequest): Promise<Outcome> {
    return this.#inTurn(async () => {
      const cleared = await this.#ask("/clear");
      if (cleared.kind !== "answer") return { ok: false, failure: await this.#failure(cleared) };
      if (cleared.isError) {
        // Without a clean start the old conversation would be sent along, so this process is not used again.
        await this.#discard();
        return { ok: false, failure: { kind: "process", message: "Clearing the conversation failed" } };
      }
      const reply = await this.#ask([
        { type: "image", source: { type: "base64", media_type: "image/png", data: Buffer.from(request.png).toString("base64") } },
        { type: "text", text: JSON.stringify(request.context) },
      ]);
      if (reply.kind !== "answer" || reply.isError) return { ok: false, failure: await this.#failure(reply) };
      const result = parseResult(reply.text, request, request.original);
      if (result) return { ok: true, result };
      this.#options.log?.(`Claude's answer could not be read: ${reply.text}`);
      return { ok: false, failure: { kind: "malformed" } };
    });
  }

  refreshUsage(): Promise<Usage | null> {
    return this.#inTurn(async () => {
      const reply = await this.#ask("/usage");
      if (reply.kind === "timeout") await this.#discard();
      const usage = reply.kind === "answer" && !reply.isError ? usageFromText(reply.text, Date.now()) : null;
      if (usage) this.#tell(usage);
      return usage;
    });
  }

  /** Final: a stopped translator never starts Claude Code again. */
  async stop(): Promise<void> {
    this.#stopped = true;
    await this.#discard();
    await this.#last;
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#last.then(work);
    this.#last = next.catch(() => undefined);
    return next;
  }

  async #ask(content: unknown): Promise<Reply> {
    if (this.#stopped) return { kind: "ended", message: "Claude Code was stopped" };
    this.#refusal = null;
    if (!this.#process || this.#process.ended) {
      const { claudePath, configDir, model, workDir, baseEnv } = this.#options;
      this.#process = new ClaudeProcess({
        claudePath, args: claudeArguments(model, buildSystemPrompt()), cwd: workDir,
        env: claudeEnvironment(baseEnv, configDir), onMessage: (message) => { this.#observe(message); },
      });
    }
    return this.#process.ask(content, this.#options.timeoutMs ?? LIMITS.requestTimeoutMs);
  }

  #observe(message: unknown): void {
    const usage = usageFromEvent(message, Date.now());
    if (usage) this.#tell(usage);
    const event = limitEvent.safeParse(message);
    if (event.success && !event.data.rate_limit_info.status.startsWith("allowed")) {
      const { resetsAt } = event.data.rate_limit_info;
      this.#refusal = { resetsAt: resetsAt === null ? null : resetsAt * 1000 };
      this.#options.log?.(`Claude refused a request: ${JSON.stringify(message)}`);
    }
  }

  #tell(usage: Usage): void {
    for (const listener of this.#listeners) listener(usage);
  }

  async #failure(reply: Reply): Promise<Failure> {
    if (reply.kind === "timeout") {
      await this.#discard();
      return { kind: "timeout" };
    }
    if (reply.kind === "ended") return { kind: "process", message: reply.message };
    if (reply.errorCode !== null && AUTH_ERRORS.includes(reply.errorCode)) return { kind: "auth" };
    if (this.#refusal || reply.errorCode === "rate_limit") return { kind: "limit", resetsAt: this.#refusal?.resetsAt ?? null };
    return { kind: "process", message: reply.text };
  }

  async #discard(): Promise<void> {
    const old = this.#process;
    this.#process = null;
    await old?.stop();
  }
}
