import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { translateStreamChunk, type PendingCalls } from "./responses.js";
import type { ToolRegistry } from "./tools.js";

export function translateSseStream(
  source: Readable,
  tools: ToolRegistry = new Map(),
): ReadableStream<Uint8Array> {
  const decoder = new StringDecoder("utf8");
  const encoder = new TextEncoder();
  const pending: PendingCalls = new Map();
  const fallback = {
    id: `chatcmp-${randomUUID()}`,
    created: Math.floor(Date.now() / 1000),
  };
  let buffer = "";
  let eventLines: string[] = [];
  let closed = false;

  return new ReadableStream({
    start(controller) {
      const fail = (message: string) => {
        const error = JSON.stringify({ error: { message } });
        controller.enqueue(encoder.encode(`data: ${error}\n\ndata: [DONE]\n\n`));
        closed = true;
        controller.close();
        source.destroy();
      };
      const emitEvent = () => {
        if (!eventLines.length || closed) return;
        const lines = eventLines;
        eventLines = [];
        const data = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        let output = `${lines.join("\n")}\n\n`;
        if (data === "[DONE]") {
          if (pending.size) return fail("GigaChat stream ended with an incomplete tool call");
          output = "data: [DONE]\n\n";
        } else if (data) {
          let payload;
          try {
            payload = JSON.parse(data);
          } catch {
            // Preserve non-JSON server diagnostics.
          }
          if (Array.isArray(payload?.choices)) {
            try {
              const translated = translateStreamChunk(
                payload,
                pending,
                fallback,
                tools,
              );
              output = `data: ${JSON.stringify(translated)}\n\n`;
            } catch (error) {
              return fail(error instanceof Error ? error.message : "Invalid tool call");
            }
          }
        }
        controller.enqueue(encoder.encode(output));
      };
      const consumeLines = () => {
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.replace(/\r$/, "");
          if (line === "") emitEvent();
          else eventLines.push(line);
        }
      };
      source.on("data", (chunk: Buffer | string) => {
        if (closed) return;
        buffer += typeof chunk === "string" ? chunk : decoder.write(chunk);
        consumeLines();
        if ((controller.desiredSize ?? 0) <= 0) source.pause();
      });
      source.once("end", () => {
        if (closed) return;
        buffer += decoder.end();
        consumeLines();
        if (closed) return;
        if (buffer) eventLines.push(buffer.replace(/\r$/, ""));
        emitEvent();
        if (closed) return;
        if (pending.size) return fail("GigaChat stream ended with an incomplete tool call");
        closed = true;
        controller.close();
      });
      source.once("error", (error: Error) => {
        if (closed) return;
        closed = true;
        controller.error(error);
      });
      source.once("close", () => {
        if (closed) return;
        closed = true;
        controller.error(new Error("GigaChat stream closed before completion"));
      });
      if (source.destroyed) {
        closed = true;
        controller.error(new Error("GigaChat stream is already closed"));
      }
    },
    pull() {
      if (!closed) source.resume();
    },
    cancel() {
      closed = true;
      source.destroy();
    },
  });
}
