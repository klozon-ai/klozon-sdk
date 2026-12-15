import assert from "node:assert/strict";
import test from "node:test";
import { createSvelteKlozonClient, fromSvelteLoadEvent } from "../src/index.ts";

test("fromSvelteLoadEvent forwards event.fetch to @klozon-ai/core", async () => {
  let fetchCalled = 0;
  let requestedUrl = "";

  const eventFetch: typeof globalThis.fetch = async (input) => {
    fetchCalled += 1;
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        ok: true,
        data: { id: "s1", type: "site_config", slug: "site_config", title: "Acme" },
        error: null,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const client = fromSvelteLoadEvent(
    { fetch: eventFetch },
    { baseUrl: "http://127.0.0.1:8080", site: "acme-cn" },
  );

  const res = await client.singleton("site_config");
  assert.equal(res.ok, true);
  assert.equal(fetchCalled, 1);
  assert.match(requestedUrl, /\/api\/v1\/singletons\/site_config\?site=acme-cn/);
});

test("createSvelteKlozonClient prefers explicit eventFetch over config.fetch", async () => {
  let usedEventFetch = false;

  const client = createSvelteKlozonClient(
    {
      baseUrl: "http://127.0.0.1:8080",
      fetch: async () => {
        throw new Error("config.fetch should not be called");
      },
    },
    async () => {
      usedEventFetch = true;
      return new Response(JSON.stringify({ ok: true, data: [], error: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );

  const res = await client.search("valve");
  assert.equal(res.ok, true);
  assert.equal(usedEventFetch, true);
});
