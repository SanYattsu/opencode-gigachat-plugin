import { randomUUID } from "node:crypto";
import { once } from "node:events";
import * as http from "node:http";
import type { GigaCodeAuthManager } from "../gigacode/auth.js";
import { logger } from "../gigacode/logger.js";
import { createFetchInterceptor } from "./interceptor.js";

export const DEFAULT_PROXY_PORT = 17893;
const MAX_BODY_BYTES = 32 * 1024 * 1024;
const routes = new Map([
  ["/v1/chat/completions", "POST"],
  ["/v1/models", "GET"],
  ["/v1/files", "POST"],
]);

interface ProxyState {
  server: http.Server;
  authManager: GigaCodeAuthManager;
  port: number;
  authorize(request: Request): void;
}

interface ProxyGlobal {
  __gigachatProxy?: ProxyState;
  __gigachatProxyStarting?: Promise<ProxyState>;
}

const proxyGlobal = globalThis as typeof globalThis & ProxyGlobal;

const SKIP_REQUEST_HEADERS = new Set([
  "host",
  "authorization",
  "connection",
  "content-length",
  "transfer-encoding",
  "keep-alive",
  "proxy-connection",
  "upgrade",
  "accept-encoding",
]);

const SKIP_RESPONSE_HEADERS = new Set([
  "content-length",
  "content-encoding",
  "transfer-encoding",
]);

function resolveConfiguredPort(): number {
  const raw = process.env.GIGACHAT_PROXY_PORT;
  if (raw === undefined || raw.trim() === "") return DEFAULT_PROXY_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid GIGACHAT_PROXY_PORT: ${raw}`);
  }
  return port;
}

export async function startLocalProxy(
  authManager: GigaCodeAuthManager,
  requestedPort: number = resolveConfiguredPort(),
): Promise<ProxyState> {
  const existing = proxyGlobal.__gigachatProxy;
  if (existing) {
    if (requestedPort && existing.port !== requestedPort) {
      throw new Error("GigaChat proxy already running on a different port");
    }
    return existing;
  }
  if (proxyGlobal.__gigachatProxyStarting) {
    return proxyGlobal.__gigachatProxyStarting;
  }

  const starting = (async () => {
    const authorization = `Bearer ${randomUUID()}`;
    const interceptor = createFetchInterceptor(authManager, globalThis.fetch);
    const server = http.createServer(async (req, res) => {
      try {
        const reject = (status: number, message: string) => {
          res.writeHead(status, { "content-type": "application/json", connection: "close" });
          res.end(JSON.stringify({ error: { message } }));
        };
        if (req.headers.authorization !== authorization) return reject(401, "Unauthorized");
        const path = req.url?.split("?")[0] ?? "";
        const method = routes.get(path);
        if (!method) return reject(404, "Unsupported proxy endpoint");
        if (method !== req.method) return reject(405, "Unsupported proxy method");
        if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) {
          return reject(413, "Request body too large");
        }
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) return reject(413, "Request body too large");
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (value !== undefined && !SKIP_REQUEST_HEADERS.has(key.toLowerCase())) {
            headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
        }
        const controller = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        const virtualUrl = "https://api.gigachat.local" + (req.url || "/");
        const response = await interceptor(virtualUrl, {
          method: req.method,
          headers,
          body:
            body && req.method !== "GET" && req.method !== "HEAD"
              ? body
              : undefined,
          signal: controller.signal,
        });
        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          if (!SKIP_RESPONSE_HEADERS.has(key.toLowerCase())) {
            responseHeaders[key] = value;
          }
        });
        res.writeHead(response.status, responseHeaders);
        if (response.body) {
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!res.write(value)) await once(res, "drain", { signal: controller.signal });
          }
        }
        res.end();
      } catch (error) {
        if (res.headersSent) return res.destroy();
        res.writeHead(500, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              message:
                error instanceof Error ? error.message : String(error),
            },
          }),
        );
      }
    });

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => reject(error);
      server.once("error", onError);
      server.listen(requestedPort, "127.0.0.1", () => {
        server.removeListener("error", onError);
        resolve();
      });
    });

    const address = server.address();
    const port =
      address && typeof address === "object" ? address.port : requestedPort;
    const state = {
      server, authManager, port,
      authorize(request: Request) {
        if (new URL(request.url).origin === `http://127.0.0.1:${port}`) {
          request.headers.set("authorization", authorization);
        }
      },
    };
    proxyGlobal.__gigachatProxy = state;
    logger.log(
      `Local GigaChat proxy listening at http://127.0.0.1:${port}/v1`,
    );
    return state;
  })();

  proxyGlobal.__gigachatProxyStarting = starting;
  try {
    return await starting;
  } finally {
    if (proxyGlobal.__gigachatProxyStarting === starting) {
      delete proxyGlobal.__gigachatProxyStarting;
    }
  }
}
