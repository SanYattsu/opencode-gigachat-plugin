import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { loadProviderConfig } from "./config.js";
import {
  setModelOutputLimits,
  translateOpenAiToGigaChat,
} from "./translation.js";

describe("provider config", () => {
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
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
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
