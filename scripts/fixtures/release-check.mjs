import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const isolatedDir = process.cwd();
process.env.HOME = isolatedDir;
process.env.GIGACHAT_PROXY_PORT = "0";
const configDir = path.join(isolatedDir, ".config", "opencode");
fs.mkdirSync(configDir, { recursive: true });
fs.writeFileSync(
  path.join(configDir, "opencode.jsonc"),
  JSON.stringify({
    providers: {
      gigachat: {
        settings: {
          baseURL: "http://127.0.0.1:17893/v1",
          verifySSL: true,
        },
      },
    },
  }),
);

const plugin = await import("./gigachat-plugin.js");
assert.equal(typeof plugin.default, "object");
assert.equal(plugin.default.id, "gigachat");
assert.equal(typeof plugin.default.setup, "function");
assert.equal(plugin.default, plugin.GigaCodeConnectorPlugin);
assert.equal(globalThis.__gigachatProxy, undefined);
let authorize;
const ctx = {
  session: {
    async hook(name, callback) {
      assert.equal(name, "http.request");
      authorize = callback;
    },
  },
  integration: {
    connection: {
      active: async (integrationID) => {
        assert.equal(integrationID, "gigachat");
        return { id: "cred", type: "credential" };
      },
      resolve: async (connection) => {
        assert.equal(connection.id, "cred");
        return { type: "key", key: "test-only" };
      },
    },
  },
};
await plugin.default.setup(ctx);
const proxyState = globalThis.__gigachatProxy;
assert.ok(proxyState && proxyState.port > 0);
const localBase = `http://127.0.0.1:${proxyState.port}/v1`;
const localFetch = async (url, init) => {
  const request = new Request(url, init);
  await authorize({ request });
  return fetch(request);
};

let oauthCalls = 0;
let scenario = "text";
let uploaded = false;
let uploads = 0;
const apiBase = "https://api.giga.chat/v1";
let chatCalls = 0;
let abortStarted = () => {};
let abortClosed = () => {};
let lastToolAlias;
const js = `return "tools.example.method and require('tools')"`;
const fixtureErrors = [];
const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.headers["x-fixture-target"]);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    response.setHeader("Content-Type", "application/json");
    if (url.pathname.endsWith("/oauth")) {
      assert.equal(url.host, "ngw.devices.sberbank.ru:9443");
      assert.equal(request.headers.authorization, "Basic test-only");
      assert.equal(raw, "scope=GIGACHAT_API_PERS");
      oauthCalls++;
      response.end(
        JSON.stringify({
          access_token: "fixture-token",
          expires_at: Date.now() + 3600000,
        }),
      );
      return;
    }
    assert.equal(request.headers.authorization, "Bearer fixture-token");
    assert.ok(request.headers.rquid);
    if (url.pathname.endsWith("/models")) {
      assert.equal(url.href, "https://api.giga.chat/v1/models");
      if (scenario === "abort") {
        response.once("close", abortClosed);
        abortStarted();
        return;
      }
      response.end(JSON.stringify({ data: [{ id: "GigaChat" }] }));
      return;
    }
    if (url.pathname.endsWith("/files")) {
      assert.equal(url.href, `${apiBase}/files`);
      assert.match(
        request.headers["content-type"],
        /^multipart\/form-data; boundary=/,
      );
      assert.ok(raw.includes('name="file"'));
      uploads++;
      if (scenario === "image" && uploads === 1) {
        response.writeHead(429, { "retry-after": "0" });
        response.end("{}");
        return;
      }
      if (scenario === "image-error") {
        response.writeHead(403);
        response.end(JSON.stringify({ message: "image upload rejected" }));
        return;
      }
      if (scenario === "proxy-image")
        assert.equal(request.headers["x-client-id"], "proxy-client");
      assert.equal(request.headers["x-opencode-provider-marker"], undefined);
      uploaded = true;
      response.end(JSON.stringify({ id: "fixture-image" }));
      return;
    }
    chatCalls++;
    assert.equal(url.href, `${apiBase}/chat/completions`);
    const body = JSON.parse(raw);
    if (scenario === "error") {
      response.writeHead(429);
      response.end(JSON.stringify({ message: "fixture quota exhausted" }));
      return;
    }
    if (scenario === "stream") {
      response.setHeader("Content-Type", "text/event-stream");
      const event = Buffer.from(
        "data: " +
          JSON.stringify({
            choices: [
              {
                index: 0,
                delta: { content: "Привет 👋" },
                finish_reason: "stop",
              },
            ],
          }) +
          "\n\n",
      );
      const split = event.indexOf(Buffer.from("П")) + 1;
      response.write(event.subarray(0, split));
      setTimeout(
        () =>
          response.end(
            Buffer.concat([event.subarray(split), Buffer.from("data: [DONE]")]),
          ),
        5,
      );
      return;
    }
    let message = { role: "assistant", content: "works" };
    let finishReason = "stop";
    if (scenario === "execute" || scenario === "unknown") {
      assert.equal(body.messages[0].role, "system");
      assert.match(body.messages[0].content, /return search\(/);
      assert.deepEqual(body.messages.slice(1), messages);
      assert.equal(body.functions[0].name, "execute");
      message = {
        role: "assistant",
        function_call: { name: scenario === "execute" ? "execute" : lastToolAlias, arguments: { js } },
      };
      finishReason = "function_call";
    } else if (scenario === "tool") {
      assert.equal(body.tools, undefined);
      const fn = body.functions[0];
      assert.equal(fn.parameters.additionalProperties, undefined);
      assert.equal(body.function_call.name, fn.name);
      lastToolAlias = fn.name;
      message = {
        role: "assistant",
        content: null,
        function_call: { name: fn.name, arguments: { value: "ok" } },
        functions_state_id: "fixture-state",
      };
      finishReason = "function_call";
    } else if (scenario === "tool-result") {
      assert.match(body.messages[0].content, /Before retrying/);
      assert.deepEqual(body.messages[2].function_call, {
        name: lastToolAlias,
        arguments: { value: "ok" },
      });
      assert.equal(body.messages[2].functions_state_id, "fixture-state");
      assert.deepEqual(body.messages[3], {
        role: "function",
        content: '{"ok":true}',
        name: lastToolAlias,
      });
    } else if (["image", "proxy-image"].includes(scenario)) {
      assert.ok(uploaded);
      assert.deepEqual(body.messages[0].attachments, ["fixture-image"]);
    }
    response.end(
      JSON.stringify({
        choices: [{ index: 0, message, finish_reason: finishReason }],
      }),
    );
  } catch (error) {
    fixtureErrors.push(error);
    response.writeHead(500);
    response.end(JSON.stringify({ message: error.message }));
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
// Keep all HTTP traffic inside this fixture while exercising bundled Axios and
// FormData. TLS certificate signatures are checked by the separate CA tests.
const originalHttpsRequest = https.request;
https.request = (options, callback) => {
  const target =
    "https://" +
    options.hostname +
    (options.port ? ":" + options.port : "") +
    options.path;
  return http.request(
    {
      ...options,
      protocol: "http:",
      hostname: "127.0.0.1",
      host: "127.0.0.1",
      port: server.address().port,
      agent: false,
      headers: { ...options.headers, "x-fixture-target": target },
    },
    callback,
  );
};
for (const key of [
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "ALL_PROXY",
  "https_proxy",
  "http_proxy",
  "all_proxy",
])
  process.env[key] = "";
for (const key of ["NO_PROXY", "no_proxy"]) process.env[key] = "";
const send = (body) =>
  localFetch(`${localBase}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const messages = [{ role: "user", content: "test" }];
try {
  const external = new Request("https://example.org/v1/chat/completions");
  await authorize({ request: external });
  assert.equal(external.headers.has("authorization"), false);
  assert.equal((await fetch(`${localBase}/models`)).status, 401);
  assert.equal((await localFetch(`${localBase}/other`)).status, 404);
  assert.equal((await localFetch(`${localBase}/chat/completions`)).status, 405);
  const oversized = new Request(`${localBase}/files`, { method: "POST" });
  await authorize({ request: oversized });
  const status = await new Promise((resolve, reject) => {
    const request = http.request(oversized.url, {
      method: "POST",
      headers: { ...Object.fromEntries(oversized.headers), "content-length": 33 * 1024 * 1024 },
    }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on("error", reject);
    request.end();
  });
  assert.equal(status, 413);
  assert.equal(oauthCalls, 0);
  const normal = await send({ messages });
  assert.equal(normal.status, 200);
  assert.equal((await normal.json()).choices[0].message.content, "works");
  const models = await localFetch(`${localBase}/models`);
  assert.equal(models.status, 200);
  assert.equal((await models.json()).data[0].id, "GigaChat");

  scenario = "tool";
  const tools = [
    {
      type: "function",
      function: {
        name: "mcp/server.probe",
        parameters: { type: "object", additionalProperties: false },
      },
    },
  ];
  const toolResponse = await send({
    messages,
    tools,
    tool_choice: { type: "function", function: { name: "mcp/server.probe" } },
  });
  assert.equal(toolResponse.status, 200);
  const completion = await toolResponse.json();
  const call = completion.choices[0].message.tool_calls[0];
  assert.equal(call.function.name, "mcp/server.probe");
  assert.deepEqual(JSON.parse(call.function.arguments), { value: "ok" });
  assert.equal(completion.choices[0].finish_reason, "tool_calls");
  scenario = "tool-result";
  const roundtrip = await send({
    messages: [
      ...messages,
      completion.choices[0].message,
      { role: "tool", tool_call_id: call.id, content: '{"ok":true}' },
    ],
    tools,
  });
  assert.equal(roundtrip.status, 200);
  await roundtrip.text();

  const codeMode = { messages, tools: [{ type: "function", function: { name: "execute" } }] };
  scenario = "execute";
  const executed = await (await send(codeMode)).json();
  const fn = executed.choices[0].message.tool_calls[0].function;
  assert.equal(fn.name, "execute");
  assert.deepEqual(JSON.parse(fn.arguments), { js });
  scenario = "unknown";
  const unknown = await send(codeMode);
  assert.equal(unknown.status, 500);
  assert.match((await unknown.json()).error.message, /outside the request/);

  scenario = "stream";
  const streaming = await send({ messages, stream: true });
  assert.equal(streaming.status, 200);
  const sse = await streaming.text();
  assert.ok(sse.includes("Привет 👋"));
  assert.ok(sse.includes("data: [DONE]"));

  scenario = "image";
  const image = await send({
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "image test" },
          {
            type: "image_url",
            image_url: { url: "data:image/png;base64,aW1hZ2U=" },
          },
        ],
      },
    ],
  });
  assert.equal(image.status, 200);
  assert.equal(uploads, 2);
  await image.text();

  const imageBody = {
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: "data:image/png;base64,aW1hZ2U=" },
          },
        ],
      },
    ],
  };
  scenario = "proxy-image";
  const customImage = await localFetch(`${localBase}/chat/completions`, {
    method: "POST",
    headers: {
      "x-opencode-provider-marker": "gigachat",
      "X-Client-ID": "proxy-client",
    },
    body: JSON.stringify(imageBody),
  });
  assert.equal(customImage.status, 200);
  await customImage.text();

  scenario = "image-error";
  const beforeFailedUpload = chatCalls;
  const failedImage = await send(imageBody);
  assert.equal(failedImage.status, 403);
  await failedImage.text();
  assert.equal(chatCalls, beforeFailedUpload);

  scenario = "abort";
  const started = new Promise((resolve) => {
    abortStarted = resolve;
  });
  const closed = new Promise((resolve) => {
    abortClosed = resolve;
  });
  const controller = new AbortController();
  const abortRequest = localFetch(`${localBase}/models`, {
    signal: controller.signal,
  });
  await started;
  controller.abort();
  await assert.rejects(abortRequest, { name: "AbortError" });
  await closed;

  scenario = "error";
  const rejected = await send({ messages });
  assert.equal(rejected.status, 429);
  assert.match(
    (await rejected.json()).error.message,
    /fixture quota exhausted/,
  );
  assert.equal(oauthCalls, 1);
  assert.deepEqual(fixtureErrors, []);
  console.log(
    `${process.argv[2] || "Standalone"} release: initialization, OAuth cache, chat, tool round trip, SSE, multipart/proxy uploads, cancellation and HTTP errors passed without node_modules.`,
  );
} finally {
  https.request = originalHttpsRequest;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  if (proxyState) {
    proxyState.server.closeAllConnections?.();
    await new Promise((resolve) => proxyState.server.close(resolve));
    delete globalThis.__gigachatProxy;
  }
}
