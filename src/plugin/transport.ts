import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { default as axios } from "axios";
import { getHttpsAgent } from "../gigacode/certs.js";
import { logger } from "../gigacode/logger.js";
import { headersToRecord, removeHeaderCaseInsensitive } from "./routing.js";
import { translateGigaChatToOpenAi } from "./responses.js";
import { translateSseStream } from "./stream.js";
import { translateOpenAiToGigaChat } from "./translation.js";
import { requestTools } from "./tools.js";

export interface ConnectionSettings {
  token: string;
  scope?: string;
  verifySsl: boolean;
  caBundle: string;
  headers?: HeadersInit;
  signal?: AbortSignal;
}

const MAX_RATE_LIMIT_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 30000;

let configuredMaxConcurrentRequests: number | undefined;

export function setMaxConcurrentRequests(limit: number | undefined): void {
  configuredMaxConcurrentRequests =
    typeof limit === "number" && Number.isInteger(limit) && limit > 0
      ? limit
      : undefined;
}

function concurrencyLimit(scope?: string): number {
  if (configuredMaxConcurrentRequests !== undefined) {
    return configuredMaxConcurrentRequests;
  }
  const configured = process.env.GIGACHAT_MAX_CONCURRENT_REQUESTS;
  if (configured !== undefined && configured.trim() !== "") {
    const parsed = Number(configured);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
    logger.warn(
      `Invalid GIGACHAT_MAX_CONCURRENT_REQUESTS: ${configured}; using account default.`,
    );
  }
  return scope === "GIGACHAT_API_B2B" || scope === "GIGACHAT_API_CORP"
    ? 10
    : 1;
}

interface QueuedRequest {
  limit: number;
  signal?: AbortSignal;
  resolve: (release: () => void) => void;
  reject: (reason: unknown) => void;
  onAbort?: () => void;
}

class RequestQueue {
  private active = 0;
  private readonly queue: QueuedRequest[] = [];

  acquire(limit: number, signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const effectiveLimit = Math.max(1, limit);
    if (this.active < effectiveLimit && this.queue.length === 0) {
      this.active++;
      return Promise.resolve(this.createRelease());
    }
    return new Promise((resolve, reject) => {
      const entry: QueuedRequest = { limit: effectiveLimit, signal, resolve, reject };
      if (signal) {
        entry.onAbort = () => {
          const index = this.queue.indexOf(entry);
          if (index >= 0) this.queue.splice(index, 1);
          reject(signal.reason);
        };
        signal.addEventListener("abort", entry.onAbort, { once: true });
      }
      this.queue.push(entry);
    });
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active--;
      this.drain();
    };
  }

  private drain(): void {
    while (this.queue.length > 0) {
      const next = this.queue[0]!;
      if (this.active >= next.limit) break;
      this.queue.shift();
      if (next.signal && next.onAbort) {
        next.signal.removeEventListener("abort", next.onAbort);
      }
      this.active++;
      next.resolve(this.createRelease());
    }
  }
}

const requestQueue = new RequestQueue();

function releaseOnStreamEnd(stream: Readable, release: () => void): void {
  if (stream.readableEnded || stream.destroyed) {
    release();
    return;
  }
  const done = () => {
    stream.removeListener("end", done);
    stream.removeListener("error", done);
    stream.removeListener("close", done);
    release();
  };
  stream.once("end", done);
  stream.once("error", done);
  stream.once("close", done);
}

function connectionOptions(settings: ConnectionSettings) {
  const headers = headersToRecord(settings.headers);
  removeHeaderCaseInsensitive(headers, "authorization");
  removeHeaderCaseInsensitive(headers, "x-opencode-provider-marker");
  removeHeaderCaseInsensitive(headers, "content-length");
  return {
    headers: {
      ...headers,
      Accept: "application/json",
      Authorization: `Bearer ${settings.token}`,
      RqUID: randomUUID(),
    },
    httpsAgent: getHttpsAgent(settings.verifySsl, settings.caBundle),
    timeout: 60000,
    signal: settings.signal,
  };
}

function isRateLimitError(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 429;
}

function retryDelayMs(error: unknown, attempt: number): number {
  if (axios.isAxiosError(error)) {
    const headers = error.response?.headers;
    let retryAfter: unknown;
    if (headers && typeof (headers as { get?: unknown }).get === "function") {
      retryAfter = (headers as { get(name: string): unknown }).get("retry-after");
    } else if (headers && typeof headers === "object") {
      const record = headers as Record<string, unknown>;
      retryAfter = record["retry-after"] ?? record["Retry-After"];
    }
    if (typeof retryAfter === "string" || typeof retryAfter === "number") {
      const text = String(retryAfter).trim();
      const seconds = Number(text);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
      }
      const date = Date.parse(text);
      if (Number.isFinite(date)) {
        return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_DELAY_MS);
      }
    }
  }
  return Math.min(BASE_RETRY_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function withRateLimitRetry<T>(
  request: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= MAX_RATE_LIMIT_RETRIES) {
        throw error;
      }
      signal?.throwIfAborted();
      if (axios.isAxiosError(error) && error.response?.data instanceof Readable) {
        error.response.data.destroy();
      }
      const waitMs = retryDelayMs(error, attempt);
      logger.warn(
        `GigaChat rate limit (429); retrying in ${Math.ceil(waitMs / 1000)}s (attempt ${attempt + 1}/${MAX_RATE_LIMIT_RETRIES}).`,
      );
      await delay(waitMs, signal);
    }
  }
}

export async function sendChatRequest(
  url: string,
  bodyText: string,
  settings: ConnectionSettings,
): Promise<Response> {
  const chatUrl = new URL(url);
  chatUrl.pathname = chatUrl.pathname.replace(/\/$/, "");
  const input = bodyText ? JSON.parse(bodyText) : {};
  const body = await translateOpenAiToGigaChat(
    input,
    settings.token,
    settings.verifySsl,
    settings.caBundle,
    {
      filesUrl: new URL("../files", chatUrl).href,
      runUpload: async (send) => {
        const release = await requestQueue.acquire(concurrencyLimit(settings.scope), settings.signal);
        try {
          return await withRateLimitRetry(send, settings.signal);
        } finally {
          release();
        }
      },
      headers: settings.headers,
      signal: settings.signal,
    },
  );
  const tools = requestTools(input, body.function_call);
  settings.signal?.throwIfAborted();
  const options = connectionOptions(settings);
  removeHeaderCaseInsensitive(options.headers, "content-type");
  const headers = { ...options.headers, "Content-Type": "application/json" };
  logger.log("Forwarding translated request to GigaChat API completions...");
  const release = await requestQueue.acquire(
    concurrencyLimit(settings.scope),
    settings.signal,
  );
  if (body.stream) {
    try {
      const response = await withRateLimitRetry(
        () =>
          axios.post<Readable>(url, body, {
            ...options,
            headers,
            responseType: "stream",
          }),
        settings.signal,
      );
      releaseOnStreamEnd(response.data, release);
      return new Response(translateSseStream(response.data, tools), {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    } catch (error) {
      release();
      throw error;
    }
  }
  try {
    const response = await withRateLimitRetry(
      () => axios.post(url, body, { ...options, headers }),
      settings.signal,
    );
    return Response.json(translateGigaChatToOpenAi(response.data, tools));
  } finally {
    release();
  }
}

export async function sendProxyRequest(
  url: string,
  method: string,
  body: BodyInit | null | undefined,
  settings: ConnectionSettings,
): Promise<Response> {
  const options = connectionOptions(settings);
  settings.signal?.throwIfAborted();
  const release = await requestQueue.acquire(
    concurrencyLimit(settings.scope),
    settings.signal,
  );
  try {
    const response = await withRateLimitRetry(
      () =>
        axios.request<ArrayBuffer>({
          ...options,
          url,
          method,
          data: body,
          responseType: "arraybuffer",
        }),
      settings.signal,
    );
    const responseHeaders = new Headers();
    for (const [key, value] of Object.entries(response.headers)) {
      if (value !== undefined)
        responseHeaders.set(
          key,
          Array.isArray(value) ? value.join(", ") : String(value),
        );
    }
    const emptyBody =
      method.toUpperCase() === "HEAD" ||
      [204, 205, 304].includes(response.status);
    return new Response(emptyBody ? null : response.data, {
      status: response.status,
      headers: responseHeaders,
    });
  } finally {
    release();
  }
}
