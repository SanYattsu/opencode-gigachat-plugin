import { randomUUID } from "node:crypto";
import { getOriginalToolName, type ToolRegistry } from "./tools.js";

interface PendingCall {
  name?: string;
  arguments?: unknown;
  id?: string;
  state?: string;
}

export type PendingCalls = Map<number, Map<number, PendingCall>>;

function toolCall(call: PendingCall, tools: ToolRegistry) {
  let args = call.arguments === undefined ? {} : call.arguments;
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      throw new Error("GigaChat returned invalid tool argument JSON");
    }
  }
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new Error("GigaChat tool arguments must be a JSON object");
  }
  const name = getOriginalToolName(call.name ?? "", tools, args);
  return {
    id: call.id || `call_${randomUUID()}`,
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
}

function messageFields(message: any) {
  return {
    role: message?.role,
    content: message?.content ?? "",
    reasoning_content: message?.reasoning_content,
    functions_state_id: message?.functions_state_id,
  };
}

export function translateStreamChunk(
  payload: any,
  pending: PendingCalls,
  fallback: { id: string; created: number },
  tools: ToolRegistry,
) {
  return {
    id: payload.id || fallback.id,
    object: "chat.completion.chunk",
    created: payload.created ?? fallback.created,
    model: payload.model || "GigaChat-Max",
    usage: payload.usage,
    choices: payload.choices.map((choice: any) => {
      const index = choice.index ?? 0;
      const source = choice.delta ?? {};
      const delta: any = messageFields(source);
      const calls = pending.get(index) ?? new Map<number, PendingCall>();
      const updates = source.function_call
        ? [{ index: 0, function: source.function_call }]
        : source.tool_calls ?? [];
      for (const [position, update] of updates.entries()) {
        const key = update.index ?? position;
        const call = calls.get(key) ?? {};
        const fn = update.function;
        if (fn.name && call.name && fn.name !== call.name) {
          throw new Error("GigaChat changed tool name during streaming");
        }
        call.name = fn.name || call.name;
        call.id ??= update.id;
        call.state ??= source.functions_state_id;
        // Objects are GigaChat snapshots; OpenAI string deltas are fragments.
        if (typeof fn.arguments === "string") {
          call.arguments = (typeof call.arguments === "string" ? call.arguments : "") + fn.arguments;
        } else if (fn.arguments !== undefined) {
          call.arguments = fn.arguments;
        }
        calls.set(key, call);
        pending.set(index, calls);
      }
      let finish = choice.finish_reason ?? null;
      if (finish && calls.size) {
        pending.delete(index);
        if (["function_call", "tool_calls", "stop"].includes(finish)) {
          delta.tool_calls = Array.from(calls, ([key, call]) => {
            delta.functions_state_id ??= call.state;
            return { index: key, ...toolCall(call, tools) };
          });
          finish = "tool_calls";
        }
      }
      return { index, delta, finish_reason: finish };
    }),
  };
}

export function translateGigaChatToOpenAi(response: any, tools: ToolRegistry = new Map()) {
  return {
    id: response.id || `chatcmp-${randomUUID()}`,
    object: "chat.completion",
    created: response.created ?? Math.floor(Date.now() / 1000),
    model: response.model,
    choices: (response.choices ?? []).map((choice: any) => {
      const source = choice.message ?? {};
      const message: any = messageFields(source);
      message.role ??= "assistant";
      const complete = !choice.finish_reason ||
        ["function_call", "tool_calls", "stop"].includes(choice.finish_reason);
      if (complete && source.function_call) {
        message.tool_calls = [toolCall(source.function_call, tools)];
      } else if (complete && source.tool_calls?.length) {
        message.tool_calls = source.tool_calls.map((call: any) =>
          toolCall({ ...call.function, id: call.id }, tools),
        );
      }
      return {
        index: choice.index ?? 0,
        message,
        finish_reason: message.tool_calls ? "tool_calls" : choice.finish_reason || "stop",
      };
    }),
    usage: response.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}
