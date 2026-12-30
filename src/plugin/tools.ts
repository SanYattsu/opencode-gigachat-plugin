import { createHash } from "node:crypto";

export function getToolAlias(originalName: string | undefined | null): string {
  if (!originalName) return "";

  if (/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(originalName) && !originalName.startsWith("giga_")) {
    return originalName;
  }
  return `giga_${createHash("sha256").update(originalName).digest("hex").slice(0, 32)}`;
}

interface ToolDefinition {
  name: string;
  parameters?: { required?: string[] };
}

export type ToolRegistry = ReadonlyMap<string, ToolDefinition>;

export function requestTools(
  input: { tools?: { function: ToolDefinition }[]; functions?: ToolDefinition[] },
  choice?: string | { name: string },
): ToolRegistry {
  const tools = new Map<string, ToolDefinition>();
  if (choice === "none") return tools;
  const declared = input.tools?.map((tool) => tool.function) ?? input.functions ?? [];
  for (const fn of declared) {
    const alias = getToolAlias(fn.name);
    if (typeof choice === "object" && choice.name !== alias) continue;
    tools.set(alias, fn);
  }
  return tools;
}

export function getOriginalToolName(alias: string, tools: ToolRegistry, args: object): string {
  const fn = tools.get(alias);
  if (!fn) throw new Error("GigaChat returned a tool outside the request's tool list");
  if (fn.parameters?.required?.some((key) => !Object.hasOwn(args, key))) {
    throw new Error("GigaChat omitted required tool arguments");
  }
  return fn.name;
}

/**
 * Sanitize a JSON Schema object for GigaChat compatibility.
 * GigaChat rejects: additionalProperties, $schema, nullable (use anyOf instead).
 * Arguments within function_call must be sent as objects, not JSON strings.
 */
export function sanitizeFunctionParameters(params: any): any {
  if (!params || typeof params !== "object") return params;
  if (Array.isArray(params)) return params.map(sanitizeFunctionParameters);
  const out: any = {};
  for (const key of Object.keys(params)) {
    // Drop fields GigaChat API rejects
    if (
      key === "additionalProperties" ||
      key === "$schema" ||
      key === "nullable"
    )
      continue;
    const val = params[key];
    if (key === "properties" && val !== null && typeof val === "object") {
      out[key] = {};
      for (const propKey of Object.keys(val)) {
        out[key][propKey] = sanitizeFunctionParameters(val[propKey]);
      }
    } else if (Array.isArray(val)) {
      out[key] = val.map((item: any) =>
        typeof item === "object" ? sanitizeFunctionParameters(item) : item,
      );
    } else if (typeof val === "object") {
      out[key] = sanitizeFunctionParameters(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Parse function call arguments into an object.
 * GigaChat v1 API expects arguments as Map<String, Object>, not a JSON string.
 */
export function parseArgumentsToObject(args: any): any {
  if (args === null || args === undefined) return {};
  if (typeof args === "object") return args;
  if (typeof args === "string") {
    try {
      return JSON.parse(args);
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Ensure function call arguments are a JSON string for the OpenAI response format.
 * OpenAI clients expect arguments as a JSON string.
 */
export function stringifyArguments(args: any): string {
  if (typeof args === "string") return args;
  try {
    return JSON.stringify(args ?? {}) ?? "{}";
  } catch {
    return "{}";
  }
}
