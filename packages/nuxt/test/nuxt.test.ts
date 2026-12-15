import assert from "node:assert/strict";
import test from "node:test";
import {
  buildKlozonAsyncKey,
  buildNitroCacheOptions,
  createKlozonNuxtComposables,
  createNuxtKlozonClient,
} from "../src/index.ts";

test("buildKlozonAsyncKey produces deterministic keys regardless of property order", () => {
  const keyA = buildKlozonAsyncKey("list:product", {
    page: 1,
    site: "acme-cn",
    fields: ["title", "slug"],
  });
  const keyB = buildKlozonAsyncKey("list:product", {
    fields: ["slug", "title"],
    site: "acme-cn",
    page: 1,
  });
  assert.equal(keyA, keyB);
  assert.equal(keyA, "klozon:list:product:fields=slug,title&page=1&site=acme-cn");
});

test("createKlozonNuxtComposables delegates to useAsyncData and @klozon-ai/core", async () => {
  const calls: Array<{ key: string; url: string }> = [];

  const client = createNuxtKlozonClient({
    baseUrl: "http://127.0.0.1:8080",
    site: "acme-cn",
    fetch: async (input) => {
      calls.push({ key: "fetch", url: String(input) });
      return new Response(
        JSON.stringify({
          ok: true,
          data: [{ id: "p1", type: "product", slug: "valve", title: "Valve" }],
          meta: { pagination: { page: 1, pageSize: 20, total: 1, pageCount: 1 } },
          error: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const composables = createKlozonNuxtComposables(client, async (key, handler) => {
    calls.push({ key, url: "useAsyncData" });
    return handler();
  });

  const res = await composables.useKlozonList("product", { page: 1 });
  assert.equal(res.ok, true);
  assert.equal(res.data.length, 1);
  assert.equal(calls[0].key, "klozon:list:product:page=1");
  assert.match(calls[1].url, /\/api\/v1\/contents\/product/);
});

test("buildNitroCacheOptions provides sensible defaults", () => {
  const opts = buildNitroCacheOptions({ maxAge: 120, name: "products" });
  assert.equal(opts.maxAge, 120);
  assert.equal(opts.swr, true);
  assert.equal(opts.group, "klozon");
  assert.equal(opts.getKey("list"), "klozon:nitro:list");
});

test("useKlozonRoute caches public reads and bypasses useAsyncData for writes and token reads", async () => {
  const calls: Array<{ key: string; url: string; method: string }> = [];

  const client = createNuxtKlozonClient({
    baseUrl: "http://127.0.0.1:8080",
    site: "acme-cn",
    fetch: async (input, init) => {
      calls.push({ key: "fetch", url: String(input), method: init?.method ?? "GET" });
      return new Response(JSON.stringify({ ok: true, data: { id: "r1" }, meta: { rowCount: 1, truncated: false }, error: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  const composables = createKlozonNuxtComposables(client, async (key, handler) => {
    calls.push({ key, url: "useAsyncData", method: "-" });
    return handler();
  });

  const read = await composables.useKlozonRoute("refundSummary", { params: { status: "open" } });
  assert.equal(read.meta?.rowCount, 1);
  assert.equal(calls[0].key, 'klozon:route:refundSummary:method=GET&params={"status":"open"}');
  assert.equal(calls[1].key, "fetch");
  assert.match(calls[1].url, /\/api\/v1\/ext\/refundSummary/);

  const beforeWrite = calls.length;
  await composables.useKlozonRoute("createRefund", { method: "POST", body: { orderNo: "A-1", amount: 10 } });
  assert.equal(calls.length, beforeWrite + 1);
  assert.equal(calls[beforeWrite].key, "fetch");
  assert.equal(calls[beforeWrite].method, "POST");

  const beforeTokenRead = calls.length;
  await composables.useKlozonRoute("refundSummary", { headers: { Authorization: "Bearer bot" } });
  assert.equal(calls.length, beforeTokenRead + 1);
  assert.equal(calls[beforeTokenRead].key, "fetch");
});
