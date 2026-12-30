import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { said } from "./samples.ts";

export interface Reply {
  status?: number;
  headers?: Record<string, string>;
  /** Sent as JSON, unless it is a text. */
  body?: unknown;
  hold?: Promise<void>;
}
interface Received {
  path: string;
  headers: IncomingHttpHeaders;
  body: unknown;
  /** The other side hung up before the answer was sent. */
  cutOff: boolean;
}

/** An answer in the form of the API, with this text as the words of the model. */
export const chat = (content: unknown): Reply => ({ body: { choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] } });

/** A stand-in for an OpenAI-compatible endpoint on this computer. Translates to "t1", "t2"… unless `replies` holds something else. */
export class FakeEndpoint {
  readonly requests: Received[] = [];
  readonly replies: Reply[] = [];
  models: Reply = { body: { data: [] } };
  /** Other answers for some paths. */
  modelsAt: Record<string, Reply> = {};
  mostAtOnce = 0;
  #atOnce = 0;
  #server: Server | null = null;

  get translations(): Received[] {
    return this.requests.filter((request) => request.path.endsWith("/chat/completions"));
  }

  /** Gives the address, which ends with /v1. */
  async start(): Promise<string> {
    const server = createServer((request, response) => {
      const parts: Buffer[] = [];
      this.#atOnce += 1;
      this.mostAtOnce = Math.max(this.mostAtOnce, this.#atOnce);
      response.on("close", () => { this.#atOnce -= 1; });
      request.on("data", (part: Buffer) => { parts.push(part); });
      request.on("end", () => {
        const text = Buffer.concat(parts).toString();
        const path = request.url ?? "";
        const received: Received = { path, headers: request.headers, body: text === "" ? null : JSON.parse(text), cutOff: false };
        response.on("close", () => { received.cutOff = !response.writableEnded; });
        this.requests.push(received);
        const n = String(this.translations.length);
        const reply = path.includes("/models") ? (this.modelsAt[path] ?? this.models) : (this.replies.shift() ?? chat(JSON.stringify(said(`s${n}`, `t${n}`))));
        const answer = (): void => {
          response.writeHead(reply.status ?? 200, { "Content-Type": "application/json", ...reply.headers });
          response.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {}));
        };
        if (reply.hold) void reply.hold.then(answer);
        else answer();
      });
    });
    this.#server = server;
    await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("No port");
    return `http://127.0.0.1:${String(address.port)}/v1`;
  }

  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    server?.closeAllConnections();
    await new Promise<void>((resolve) => { if (server) server.close(() => { resolve(); }); else resolve(); });
  }
}
