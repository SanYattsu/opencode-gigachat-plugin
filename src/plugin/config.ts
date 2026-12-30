import * as fs from "node:fs";
import * as path from "node:path";
import { CONFIG_DIR } from "../constants.js";
import type { GigaCodeAuthManager } from "../gigacode/auth.js";
import { logger } from "../gigacode/logger.js";
import { configureProvider, isGigaProvider } from "./provider.js";

interface ConnectionInfo {
  id?: string;
  type?: string;
}

interface ResolvedCredential {
  type?: string;
  key?: string;
}

interface ProviderConfigEntry {
  options?: Record<string, unknown>;
  models?: Record<string, { limit?: { output?: unknown } }>;
}

export interface ProviderConfig {
  options: Record<string, unknown>;
  outputLimits: Record<string, number>;
  maxConcurrentRequests?: number;
}

export interface PluginContext {
  integration?: {
    connection: {
      active(integrationID: string): Promise<ConnectionInfo | undefined>;
      resolve(connection: ConnectionInfo): Promise<ResolvedCredential | undefined>;
    };
  };
}

export function loadProviderConfig(
  configDir = CONFIG_DIR,
): ProviderConfig {
  const empty: ProviderConfig = { options: {}, outputLimits: {} };
  const configPath = path.join(configDir, "opencode.json");
  if (!fs.existsSync(configPath)) return empty;

  try {
    const config = JSON.parse(fs.readFileSync(configPath, "utf8")) as {
      provider?: Record<string, ProviderConfigEntry>;
    };
    const providers = config.provider || {};
    const key = Object.keys(providers).find(isGigaProvider);
    const entry = key ? providers[key] : undefined;
    if (!entry) return empty;

    const outputLimits: Record<string, number> = {};
    for (const [modelID, model] of Object.entries(entry.models || {})) {
      const output = model?.limit?.output;
      if (typeof output === "number" && output > 0) {
        outputLimits[modelID] = output;
      }
    }
    const options = entry.options || {};
    const rawConcurrency = options.maxConcurrentRequests;
    let maxConcurrentRequests: number | undefined;
    if (rawConcurrency !== undefined) {
      if (
        typeof rawConcurrency === "number" &&
        Number.isInteger(rawConcurrency) &&
        rawConcurrency > 0
      ) {
        maxConcurrentRequests = rawConcurrency;
      } else {
        logger.warn(
          "Invalid provider options.maxConcurrentRequests; using account default.",
        );
      }
    }
    return { options, outputLimits, maxConcurrentRequests };
  } catch (error) {
    logger.warn(
      "Failed to read OpenCode provider options:",
      error instanceof Error ? error.message : String(error),
    );
    return empty;
  }
}

export async function configureAuthManager(
  authManager: GigaCodeAuthManager,
  ctx: PluginContext,
  options: Record<string, unknown> = loadProviderConfig().options,
): Promise<void> {
  const inlineCredentials =
    typeof options.credentials === "string" && options.credentials.trim() !== "";

  if (!inlineCredentials && ctx.integration) {
    try {
      const connection = await ctx.integration.connection.active(
        "GigaChat (Sberbank)",
      );
      if (connection) {
        const resolved =
          await ctx.integration.connection.resolve(connection);
        if (
          resolved &&
          resolved.type === "key" &&
          typeof resolved.key === "string" &&
          resolved.key
        ) {
          const scope =
            typeof options.scope === "string"
              ? options.scope
              : process.env.GIGACHAT_SCOPE;
          authManager.setCredentials(resolved.key, scope);
        }
      }
    } catch (error) {
      logger.warn(
        "Failed to load stored GigaChat credentials:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  configureProvider(authManager, options);
}
