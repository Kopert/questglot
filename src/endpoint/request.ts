import { z } from "zod";

export interface Connection {
  address: string;
  key: string | null;
}
export type Answer =
  | { kind: "ok"; json: unknown }
  /** `status` is 0 when only the content says that something went wrong. */
  | { kind: "refused"; status: number; message: string; retryAfterMs: number | null }
  | { kind: "unreachable"; message: string };

const MOST_CHARACTERS = 300;
const words = z.string().min(1);
const refusal = z.union([
  z.object({ error: z.object({ message: words, code: z.unknown().optional() }) }).transform(({ error: { message, code } }) => ({ message, code })),
  z.object({ error: words }).transform(({ error }) => ({ message: error, code: null })),
  z.object({ message: words }).transform(({ message }) => ({ message, code: null })),
  z.object({ detail: words }).transform(({ detail }) => ({ message: detail, code: null })),
]);
const hiddenError = z.object({ error: z.union([words, z.looseObject({})]) });
const withCode = z.object({ cause: z.object({ code: z.string() }) });

/** Servers may repeat the key in their messages, and send whole pages. */
export function clean(message: string, key: string | null): string {
  const text = (key === null ? message : message.replaceAll(key, "[key]")).replace(/[\s\p{Cc}]+/gu, " ").trim();
  return text.length > MOST_CHARACTERS ? `${text.slice(0, MOST_CHARACTERS - 1)}…` : text;
}

function waitingTime(header: string | null, now: number): number | null {
  if (header === null) return null;
  const time = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isNaN(time) ? null : Math.max(time, 0);
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** One request to an endpoint. Throws only when `signal` ends it. */
export async function send({ address, key }: Connection, path: string, options: { body?: unknown; signal: AbortSignal; now?: number }): Promise<Answer> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${address}${path}`, {
      method: options.body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json", ...(options.body === undefined ? {} : { "Content-Type": "application/json" }), ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      redirect: "manual", // The key is meant for this address only.
      signal: options.signal,
    });
    text = await response.text();
  } catch (error) {
    options.signal.throwIfAborted();
    // The words of the error itself can hold the key.
    const code = withCode.safeParse(error).data?.cause.code;
    return { kind: "unreachable", message: `Could not reach ${new URL(address).host}${code === undefined ? "" : ` (${code})`}` };
  }
  const json = readJson(text);
  const { status } = response;
  if (response.ok && !hiddenError.safeParse(json).success) return { kind: "ok", json };
  if (status >= 300 && status < 400) return { kind: "refused", status, message: "The endpoint redirects to another address, which is not followed.", retryAfterMs: null };
  const { data } = refusal.safeParse(json);
  const inside = Number(data?.code);
  const told = response.ok ? (inside >= 400 && inside < 600 ? inside : 0) : status;
  const message = data ? clean(data.message, key) : `Error ${String(told)}`;
  return { kind: "refused", status: told, message, retryAfterMs: waitingTime(response.headers.get("Retry-After"), options.now ?? Date.now()) };
}
