import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  createChat,
  ensureChatElement,
  resolveChatMode,
  sanitizeSources,
  sendChatMessage,
  validateEndpoint,
} from "../dist/index.js";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("ESM root import has zero DOM side effects in Node/SSR", () => {
  assert.equal(typeof globalThis.window, "undefined");
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(ensureChatElement(), false);
  assert.throws(() => createChat(), /requires a browser DOM/);
});

test("five-mode resolution covers basic, support, both, disabled, and unavailable without cross-downgrade", () => {
  // 1. Basic only
  assert.deepEqual(resolveChatMode({ aiChat: true }), {
    enabled: true,
    mode: "basic",
    endpoint: "/api/v1/ai/chat",
  });

  // 2. Support only (requires explicit endpoint)
  assert.deepEqual(resolveChatMode({ aiSupport: true, supportEndpoint: "/api/v1/workflows/stream" }), {
    enabled: true,
    mode: "support",
    endpoint: "/api/v1/workflows/stream",
  });

  // 3. Both enabled: default to basic when no preference
  assert.deepEqual(
    resolveChatMode({ aiChat: true, aiSupport: true, supportEndpoint: "/api/v1/workflows/stream" }),
    { enabled: true, mode: "basic", endpoint: "/api/v1/ai/chat" },
  );

  // 3b. Both enabled: explicit support preference wins
  assert.deepEqual(
    resolveChatMode({
      aiChat: true,
      aiSupport: true,
      preferredMode: "support",
      supportEndpoint: "/api/v1/workflows/stream",
    }),
    { enabled: true, mode: "support", endpoint: "/api/v1/workflows/stream" },
  );

  // 4. Explicit support preference unavailable -> never falls back to basic
  assert.deepEqual(
    resolveChatMode({ aiChat: true, aiSupport: false, preferredMode: "support" }),
    { enabled: false, reason: "support_unavailable" },
  );

  // 5. Both off or explicitly disabled -> zero mount
  assert.deepEqual(resolveChatMode({}), { enabled: false, reason: "no_mode_enabled" });
  assert.deepEqual(resolveChatMode({ aiChat: true, aiChatDisabled: true }), {
    enabled: false,
    reason: "disabled_by_site",
  });
});

test("endpoint validation blocks unauthorized cross-origin URLs and sanitizes source links", () => {
  assert.equal(validateEndpoint("/api/v1/ai/chat", false, "https://site.example"), "/api/v1/ai/chat");
  assert.throws(
    () => validateEndpoint("https://evil.example/chat", false, "https://site.example"),
    /Cross-origin/,
  );
  assert.equal(
    validateEndpoint("https://cdn-api.example/chat", true, "https://site.example"),
    "https://cdn-api.example/chat",
  );

  const safe = sanitizeSources([
    { name: "Guide", href: "/docs/guide" },
    { name: "XSS", href: "javascript:alert(1)" },
    { name: "External", href: "//evil.example/phish" },
  ]);
  assert.equal(safe[0].href, "/docs/guide");
  assert.equal(safe[1].href, undefined);
  assert.equal(safe[2].href, undefined);
});

test("sendChatMessage supports basic JSON and workflow SSE streams with source filtering", async () => {
  // Basic JSON response
  const basic = await sendChatMessage({
    endpoint: "/api/v1/ai/chat",
    message: "Hello",
    lang: "en",
    fetch: async (_url, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)), { message: "Hello", lang: "en" });
      return Response.json({
        ok: true,
        data: {
          id: "chat_1",
          done: true,
          answer: "Hi there!",
          sources: [{ name: "FAQ", href: "/faq" }],
        },
      });
    },
  });
  assert.equal(basic.answer, "Hi there!");
  assert.equal(basic.sources[0].href, "/faq");

  // Enhanced workflow SSE response
  const deltas = [];
  const sseBody = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      controller.enqueue(enc.encode('event: status\ndata: "search"\n\n'));
      controller.enqueue(enc.encode('event: sources\ndata: {"id":"wf_1","sources":[{"name":"Order","href":"/orders"}]}\n\n'));
      controller.enqueue(enc.encode('event: delta\ndata: "Order "\n\n'));
      controller.enqueue(enc.encode('event: delta\ndata: "shipped."\n\n'));
      controller.enqueue(enc.encode('event: done\ndata: {"id":"wf_1","usage":{"totalTokens":15}}\n\n'));
      controller.close();
    },
  });

  const wf = await sendChatMessage({
    endpoint: "/api/v1/workflows/stream",
    workflow: "ai-support-chat",
    message: "Where is my order?",
    onDelta: (c) => deltas.push(c),
    fetch: async (_url, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        workflow: "ai-support-chat",
        input: { message: "Where is my order?" },
      });
      return new Response(sseBody, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    },
  });
  assert.equal(wf.id, "wf_1");
  assert.equal(wf.answer, "Order shipped.");
  assert.deepEqual(deltas, ["Order ", "shipped."]);
  assert.equal(wf.usage?.totalTokens, 15);
});

test("build artifacts (ESM, DTS, IIFE, legacy) match integrity manifest", () => {
  const manifestPath = resolve(pkgRoot, "dist/integrity.json");
  assert.equal(existsSync(manifestPath), true);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.name, "@klozon-ai/ai-chat");

  for (const [rel, meta] of Object.entries(manifest.files)) {
    const full = resolve(pkgRoot, rel);
    assert.equal(existsSync(full), true, `missing artifact ${rel}`);
    const buf = readFileSync(full);
    assert.equal(createHash("sha256").update(buf).digest("hex"), meta.sha256);
    assert.equal(`sha384-${createHash("sha384").update(buf).digest("base64")}`, meta.sri);
  }
});

test("2.1 stream maps titles, filters links and never exposes workflow internals", async () => {
  const { legacyChatResponse, readSSEStream } = await import("../dist/index.js");
  const stream = text => new Response(text, { headers: { "Content-Type": "text/event-stream" } });
  const data = 'event: sources\ndata: {"sources":[{"href":"/p","title":"Page"},{"href":"//outside"}]}\n\n' +
    'event: delta\ndata: "answer"\n\nevent: proposals\ndata: ["private"]\n\n';
  const events = [];
  await readSSEStream(legacyChatResponse(stream(data + 'event: done\ndata: {"id":"123","toolCalls":["private"]}\n\n'), false),
    (event, value) => events.push([event, value]));
  assert.deepEqual(events, [["sources", { sources: [{ name: "Page", href: "/p" }], workflow: false }],
    ["delta", "answer"], ["done", { id: "123" }]]);
  await assert.rejects(readSSEStream(legacyChatResponse(stream(data), true), () => {}), /UNAVAILABLE/);
  assert.equal(legacyChatResponse(new Response(null, { status: 403 }), true).status, 403);
});
