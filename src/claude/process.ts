import { spawn, type ChildProcess } from "node:child_process";
import { z } from "zod";

export type Reply =
  | { kind: "answer"; text: string; isError: boolean; errorCode: string | null }
  | { kind: "timeout" }
  | { kind: "ended"; message: string };

const resultMessage = z.object({ type: z.literal("result"), is_error: z.boolean().catch(false), result: z.string().catch("") });
const errorMessage = z.object({ type: z.literal("assistant"), error: z.string() });
const STDERR_KEPT = 2000;
const KILL_AFTER_MS = 2000;

const couldNotStart = (error: unknown): string => `Claude Code could not start: ${error instanceof Error ? error.message : String(error)}`;

/** One background Claude Code process that takes one message at a time. */
export class ClaudeProcess {
  readonly #child: ChildProcess | null;
  readonly #onMessage: (message: unknown) => void;
  readonly #closed: Promise<void>;
  #answer: ((reply: Reply) => void) | null = null;
  #ended: string | null = null;
  #errorCode: string | null = null;
  #rest = "";
  #stderr = "";

  constructor(options: { claudePath: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; onMessage: (message: unknown) => void }) {
    this.#onMessage = options.onMessage;
    let child: ChildProcess;
    try {
      child = spawn(options.claudePath, options.args, { cwd: options.cwd, env: options.env, windowsHide: true });
    } catch (error) {
      // Most problems arrive as an event, but some are thrown, such as a file that is not a program.
      this.#child = null;
      this.#closed = Promise.resolve();
      this.#end(couldNotStart(error));
      return;
    }
    this.#child = child;
    child.stdout?.setEncoding("utf8").on("data", (text: string) => { this.#read(text); });
    child.stderr?.setEncoding("utf8").on("data", (text: string) => { this.#stderr = (this.#stderr + text).slice(-STDERR_KEPT); });
    // Writing to a process that just ended fails here; "close" reports the reason.
    child.stdin?.on("error", () => undefined);
    this.#closed = new Promise((resolve) => {
      child.on("error", (error) => { this.#end(couldNotStart(error)); resolve(); });
      child.on("close", (code) => {
        const detail = this.#stderr.trim();
        this.#end(`Claude Code stopped (${String(code ?? "killed")})${detail ? `: ${detail}` : ""}`);
        resolve();
      });
    });
  }

  get ended(): boolean {
    return this.#ended !== null;
  }

  ask(content: unknown, timeoutMs: number): Promise<Reply> {
    if (this.#ended !== null) return Promise.resolve({ kind: "ended", message: this.#ended });
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.#reply({ kind: "timeout" }); }, timeoutMs);
      this.#errorCode = null;
      this.#answer = (reply) => { clearTimeout(timer); resolve(reply); };
      this.#child?.stdin?.write(`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`);
    });
  }

  async stop(): Promise<void> {
    const child = this.#child;
    if (child && this.#ended === null) {
      child.kill();
      const force = setTimeout(() => { child.kill("SIGKILL"); }, KILL_AFTER_MS);
      // "close" waits for everything that holds the output, also programs that Claude Code may have left behind.
      const limit = new Promise((resolve) => { setTimeout(resolve, KILL_AFTER_MS + 500).unref(); });
      await Promise.race([this.#closed, limit]);
      clearTimeout(force);
      this.#end("Claude Code was stopped");
    }
  }

  #reply(reply: Reply): void {
    const answer = this.#answer;
    this.#answer = null;
    answer?.(reply);
  }

  #end(message: string): void {
    this.#ended ??= message;
    this.#reply({ kind: "ended", message: this.#ended });
  }

  #read(text: string): void {
    const lines = (this.#rest + text).split("\n");
    this.#rest = lines.pop() ?? "";
    for (const line of lines) {
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        continue; // Claude Code may print plain warnings between its messages.
      }
      this.#onMessage(message);
      const failed = errorMessage.safeParse(message);
      if (failed.success) this.#errorCode = failed.data.error;
      const result = resultMessage.safeParse(message);
      if (result.success) this.#reply({ kind: "answer", text: result.data.result, isError: result.data.is_error, errorCode: this.#errorCode });
    }
  }
}
