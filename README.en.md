# GigaChat plugin for OpenCode

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-blue.svg)](https://www.typescriptlang.org/)
[![OpenCode V2 Compatibility](https://img.shields.io/badge/OpenCode-V2-green.svg)](https://github.com/anomalyco/opencode)
[![SBER GigaChat](https://img.shields.io/badge/SBER-GigaChat-00C853.svg)](https://developers.sber.ru/docs/ru/gigachat/overview)

[Русский](README.md)

This plugin connects GigaChat / GigaCode to [OpenCode](https://github.com/anomalyco/opencode) (V2 plugin API).
It converts requests and responses between OpenAI and GigaChat API v1 formats.

The plugin starts a local OpenAI-compatible proxy on `127.0.0.1:17893`, converts requests to GigaChat API v1, obtains OAuth tokens, and verifies TLS certificates for requests to Sber.

> This plugin targets OpenCode V2. The original `v1.0.2` plugin targets OpenCode V1 and does not load in OpenCode 2.x.

## Features

- Works with OpenCode V2 tools, including MCP through Code Mode: the plugin guides the model to search tools by namespace and check signatures, and validates tool names and arguments. Tested with `grafana-mcp`.
- Limits concurrent GigaChat requests to `1` for personal accounts and `10` for B2B/CORP. The queue reduces `429` errors, and `settings.maxConcurrentRequests` sets the limit explicitly.
- Local OpenAI-compatible proxy on `127.0.0.1:17893`, authenticated through the OpenCode V2 `http.request` hook. Direct requests without a token return `401`.
- Native OpenCode V2 config format (`providers`/`settings`, `opencode.jsonc`) with legacy `provider`/`options` support.
- OAuth token caching and refresh, embedded Russian Ministry CA certificates, image uploads through `/files`, and streaming/tool-call translation.
- Retries on `429` honoring `Retry-After` and client cancellation.

## Installation and Build

You need OpenCode V2 and the ready-to-use `gigachat-plugin.js` file.
The file includes the plugin and its dependencies. You do not need to build it or run `npm install`.

### Install the plugin

1. Close OpenCode.
2. Download `gigachat-plugin.js` from the [latest release](https://github.com/SanYattsu/opencode-gigachat-plugin/releases/latest).
3. Open a terminal in the directory that contains the downloaded file.
4. Create the plugins directory:

   ```bash
   mkdir -p "$HOME/.config/opencode/plugins"
   ```

5. Copy the file:

   ```bash
   cp gigachat-plugin.js "$HOME/.config/opencode/plugins/gigachat-plugin.js"
   ```

The installed plugin is at `~/.config/opencode/plugins/gigachat-plugin.js`.
OpenCode loads it at startup.
The `Source code` archives that GitHub shows are for development only.

### Configuration Setup

1. Open `~/.config/opencode/opencode.json`. If the file does not exist, create it.
2. Add the `GigaChat (Sberbank)` entry to `providers`. The plugin also reads global `opencode.jsonc`, which takes precedence if both files exist.

Working configuration:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "GigaChat (Sberbank)": {
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:17893/v1",
        "verifySSL": true,
        "maxConcurrentRequests": 1
      },
      "models": {
        "GigaChat-3-Lightning": {
          "name": "GigaChat 3 Lightning",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Pro": {
          "name": "GigaChat 3 Pro",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Ultra": {
          "name": "GigaChat 3 Ultra",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "variants": [
            { "id": "low", "body": { "reasoning_effort": "low" } },
            { "id": "medium", "body": { "reasoning_effort": "medium" } },
            { "id": "high", "body": { "reasoning_effort": "high" } }
          ]
        }
      }
    }
  }
}
```

If the file contains other settings, keep them. Add only the provider entry.

`http://127.0.0.1:17893/v1` is the local proxy started by the plugin.
The proxy sends requests to `https://api.giga.chat/v1`, so keep `baseURL` on the local address.
OpenCode V2's native `http.request` hook authenticates requests to this proxy automatically. Direct unauthenticated requests return 401. The proxy accepts `POST /v1/chat/completions`, `POST /v1/files`, and `GET /v1/models` with a 32 MiB request limit.
Do not put `credentials` or `scope` in `settings`: the key is added through `/connect` and stored by OpenCode.
If those fields are already in the config, remove them.
`maxConcurrentRequests` sets the maximum concurrent GigaChat requests: `1` for personal accounts, `10` for B2B/CORP.

For all model entries and provider options, see [Configuration](docs/CONFIGURATION.md).

Model IDs depend on the models available to your account from `GET /v1/models`.
The configuration above lists `GigaChat-3-Lightning`, `GigaChat-3-Pro`, and `GigaChat-3-Ultra`, the current models available to personal accounts.
Check [Sber Developers Studio](https://developers.sber.ru/studio) and `GET /v1/models` for current models, context limits, and pricing.
The plugin maps `GigaChat-2-Lite` to `GigaChat-2`; the legacy `GigaChat` ID is not available to every account.
`limit.output` is also used as the fallback `max_tokens` value when OpenCode does not send one.

### Credentials and connecting

1. Get the authorization key in [Sber Developers Studio](https://developers.sber.ru/studio) and copy the `Authorization Key` value as-is. A temporary `access_token` does not work.
2. Start OpenCode.
3. Run `/connect` and select `GigaChat (Sberbank)` (Sber).
4. Paste the key.
5. Open a new chat: already open chats do not pick up the auth.

The default scope is `GIGACHAT_API_PERS` (individual). For B2B and corporate API use `GIGACHAT_API_B2B` and `GIGACHAT_API_CORP`; set the scope through `GIGACHAT_SCOPE` when needed.
The plugin validates OAuth on the first model request.

### Start and test

1. Open a terminal in your project directory.
2. Start OpenCode with the GigaChat model:

   ```bash
   opencode run --model "GigaChat (Sberbank)/GigaChat-3-Lightning" "Reply with one word: works"
   ```

3. Test a tool call: “List the files in the current project”.

Add `--print-logs` to show logs.
If the request fails, see [Troubleshooting](docs/TROUBLESHOOTING.md).

### Update

1. Close OpenCode.
2. Download `gigachat-plugin.js` from the [latest release](https://github.com/SanYattsu/opencode-gigachat-plugin/releases/latest).
3. Replace `~/.config/opencode/plugins/gigachat-plugin.js` with the downloaded file.
4. Start OpenCode.

The key and configuration are stored separately from the plugin file.

## Development

The source code in `src/` is split into modules.
The build generates the installable file without minification and includes source module paths.
You need Node.js 18 or later to build it from source.

### Build from source

1. Clone the repository:

   ```bash
   git clone https://github.com/SanYattsu/opencode-gigachat-plugin.git
   ```

2. Open the repository directory:

   ```bash
   cd opencode-gigachat-plugin
   ```

3. Install dependencies:

   ```bash
   npm ci
   ```

4. Build the plugin:

   ```bash
   npm run build:release
   ```

5. Test the code and release file:

   ```bash
   npm test
   npm run test:release
   ```

| Output | Purpose |
| --- | --- |
| `dist/gigachat-plugin.js` | Ready-to-use file for installation |
| `dist/index.js` | Development entry; requires the other `dist/` modules and npm dependencies |

Builds and updates replace changes to generated files.

## Limits and notes

- The plugin uses one account. The key is stored in OpenCode through `/connect` or set through `GIGACHAT_CREDENTIALS`.
- If the OAuth token expires in less than 5 minutes, the next request refreshes it. The server supplies the expiration time; tokens normally last 30 minutes.
- Concurrent requests share one token refresh request.
- In MCP/Code Mode the plugin guides the model and validates tool calls, but the final choice of tool and arguments remains with the model.
- The plugin shows a warning for each text part larger than 400 KB. It does not reduce the size of that part.

Model IDs depend on your account; use the IDs returned by `GET /v1/models`.
A personal account test returned `GigaChat-2`, `GigaChat-2-Pro`, `GigaChat-2-Max`, `GigaChat-3-Lightning`, `GigaChat-3-Pro`, and `GigaChat-3-Ultra`.
The plugin maps `GigaChat-2-Lite` to `GigaChat-2`.

Set output limits and image support with the [configuration example](docs/CONFIGURATION.md).

## Certificates

TLS verification is on by default.
The plugin reads the configured CA bundle file. If the file does not exist, it uses the embedded Russian Ministry certificates.
The Russian Trusted Root CA and Sub CA certificates can be downloaded from [https://www.gosuslugi.ru/landing/crt](https://www.gosuslugi.ru/landing/crt).

If you need another bundle, set its absolute path in `settings.caBundle` or `GIGACHAT_CA_BUNDLE_FILE`.
For a corporate proxy, add its CA certificate to the bundle with the Russian Ministry certificates.

You can also create the Russian Ministry bundle with these commands:

```bash
mkdir -p "$HOME/.config/opencode/certs"
curl --fail --show-error --location -o "$HOME/.config/opencode/certs/root.crt" https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt
curl --fail --show-error --location -o "$HOME/.config/opencode/certs/sub.crt" https://gu-st.ru/content/lending/russian_trusted_sub_ca_pem.crt
cat "$HOME/.config/opencode/certs/root.crt" "$HOME/.config/opencode/certs/sub.crt" > "$HOME/.config/opencode/certs/russian_trusted_root_ca.pem"
rm "$HOME/.config/opencode/certs/root.crt" "$HOME/.config/opencode/certs/sub.crt"
```

This is the default path.
`verifySSL: false` disables TLS verification. Use it only for temporary diagnostics, then set it to `true`.

If the configuration does not set `verifySSL`, you can use `GIGACHAT_VERIFY_SSL=false` for temporary diagnostics.

## Environment variables

Provider settings and the stored OpenCode key take precedence over environment variables.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GIGACHAT_CREDENTIALS` | None | `Base64(Client_ID:Client_Secret)` key |
| `GIGACHAT_SCOPE` | `GIGACHAT_API_PERS` | Scope for the environment key |
| `GIGACHAT_CA_BUNDLE_FILE` | `~/.config/opencode/certs/russian_trusted_root_ca.pem` | CA bundle path |
| `GIGACHAT_VERIFY_SSL` | `true` | TLS verification; `false` only for diagnostics |
| `GIGACHAT_MAX_CONCURRENT_REQUESTS` | `1` for PERS, `10` for B2B/CORP | Maximum concurrent GigaChat requests |

## Documentation

- [Configuration](docs/CONFIGURATION.md): provider options, models, credentials, certificates, and reasoning parameters.
- [Troubleshooting](docs/TROUBLESHOOTING.md): causes and actions.
- [Architecture](docs/ARCHITECTURE.md): modules, requests, tools, and builds.

## License and project status

License: [MIT](LICENSE).

This repository maintains the GigaChat plugin for OpenCode V2: the local proxy, MCP/Code Mode support, request concurrency limiting, and current configuration.
The project is based on the original OpenCode GigaChat plugin and is maintained independently.
Request conversion and function-call handling draw on ideas from [ai-forever/gigachat](https://github.com/ai-forever/gigachat).
The project is independent of Sberbank and the GigaChat team.
“GigaChat”, “GigaCode”, and “Sber” are registered trademarks of PJSC Sberbank.
