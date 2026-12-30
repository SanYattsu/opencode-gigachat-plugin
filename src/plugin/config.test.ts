import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { GigaCodeAuthManager } from "../gigacode/auth.js";
import { configureAuthManager, loadProviderConfig } from "./config.js";
import {
  setModelOutputLimits,
  translateOpenAiToGigaChat,
} from "./translation.js";

describe("provider config", () => {
  it("reads native provider settings and model limits from JSONC", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gigachat-config-"));
    try {
      fs.writeFileSync(path.join(dir, "opencode.jsonc"), `{
        // Native V2 configuration
        "providers": { "gigachat": {
          "settings": { "maxConcurrentRequests": 3, },
          "models": { "test": { "limit": { "output": 4096 } } },
        } }
      }`);
      expect(loadProviderConfig(dir)).toMatchObject({
        providerID: "gigachat",
        maxConcurrentRequests: 3,
        outputLimits: { test: 4096 },
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("loads provider options and model output limits", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gigachat-config-"));
    try {
      fs.writeFileSync(
        path.join(dir, "opencode.json"),
        JSON.stringify({
          provider: {
            "GigaChat (Sberbank)": {
              options: {
                baseURL: "http://127.0.0.1:17893/v1",
                scope: "GIGACHAT_API_PERS",
                maxConcurrentRequests: 10,
              },
              models: {
                "GigaChat-3-Lightning": {
                  limit: { context: 128000, output: 8192 },
                },
              },
            },
          },
        }),
      );
      const config = loadProviderConfig(dir);
      expect(config.options.scope).toBe("GIGACHAT_API_PERS");
      expect(config.outputLimits).toEqual({ "GigaChat-3-Lightning": 8192 });
      expect(config.maxConcurrentRequests).toBe(10);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("applies GIGACHAT_SCOPE to stored credentials", async () => {
    const previous = process.env.GIGACHAT_SCOPE;
    process.env.GIGACHAT_SCOPE = "GIGACHAT_API_B2B";
    try {
      const authManager = new GigaCodeAuthManager();
      const setCredentials = vi.spyOn(authManager, "setCredentials");
      await configureAuthManager(
        authManager,
        {
          integration: {
            connection: {
              active: async () => ({ id: "conn", type: "key" }),
              resolve: async () => ({ type: "key", key: "stored-key" }),
            },
          },
        },
        {},
      );
      expect(setCredentials).toHaveBeenCalledWith(
        "stored-key",
        "GIGACHAT_API_B2B",
      );
    } finally {
      if (previous === undefined) delete process.env.GIGACHAT_SCOPE;
      else process.env.GIGACHAT_SCOPE = previous;
    }
  });

  it("uses the configured model output limit as max_tokens fallback", async () => {
    setModelOutputLimits({ "GigaChat-3-Lightning": 8192 });
    try {
      const request = await translateOpenAiToGigaChat(
        {
          model: "GigaChat-3-Lightning",
          messages: [{ role: "user", content: "test" }],
        },
        "token",
        false,
        "",
      );
      expect(request.max_tokens).toBe(8192);
    } finally {
      setModelOutputLimits({});
    }
  });
});
