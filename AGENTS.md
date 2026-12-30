# AI Coding Assistant Guidelines (AGENTS.md)

Guidance for AI agents working with this repository.

## Overview

OpenCode V2 plugin for GigaChat / GigaCode API.
It starts a local OpenAI-compatible proxy on `127.0.0.1:17893`, transforms requests to GigaChat API v1, handles OAuth, image uploads, TLS certificates, and provider configuration.
Source is TypeScript in `src/`; `dist/gigachat-plugin.js` is the bundled release file loaded by OpenCode.

---

## Build & Test Commands

```bash
npm install                                     # Install dependencies
npm run build                                   # Compile TypeScript (tsc)
npm run build:release                           # Build dist/gigachat-plugin.js
npm test                                        # Run all tests (vitest run)
npm run test:release                            # Test the standalone release file
npx vitest run src/plugin/request.test.ts       # Single test file
npx vitest run -t "should translate"            # Single test by name
```

No linter or formatter is configured. Style is enforced by convention.

---

## TypeScript Configuration

* `strict: true` with `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`
* `verbatimModuleSyntax: true` — use `import type` / `export type` for type-only imports and exports
* `target: ES2022`, `module: node16`, `moduleResolution: node16`
* Use `.js` extensions in relative imports
* No path aliases — all imports are relative
* `tsconfig.json` controls `tsc` output in `dist/`; `esbuild` builds the standalone release file

---

## Code Style

### Imports and exports

* Use `import type` for type-only imports
* Named imports only — no default imports in `src/`
* Relative paths with `.js` extensions
* Order: Node builtins > external packages > local modules
* Named exports only; the V2 plugin entrypoint is exported from `src/plugin.ts` and re-exported by `src/index.ts`

### Naming

* `camelCase` for functions, variables, parameters
* `PascalCase` for types, interfaces, classes, enums
* `UPPER_SNAKE_CASE` for constants
* `kebab-case` for file names
* Test files: `*.test.ts` colocated with source

### Types and functions

* No `I` prefix on interfaces, no `Type` suffix
* Never use `as any` unless mapping untyped API payloads; no `@ts-ignore` or `@ts-expect-error`
* `export function` for public APIs
* Arrow functions for callbacks, factories, and inline closures
* Targeted try/catch; log and return clear errors instead of silently swallowing failures

### Formatting and logging

* 2-space indentation, double quotes, semicolons, trailing commas in multiline constructs
* Logger uses `[GigaChat]` prefix and is enabled with `GIGACHAT_DEBUG=true` or `OPENCODE_DEBUG=true`
* Never log or return credentials, OAuth tokens, or Authorization headers
