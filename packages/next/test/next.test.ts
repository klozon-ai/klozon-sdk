import assert from "node:assert/strict";
import test from "node:test";
import { buildNextMetadata, createNextKlozonClient, deriveKlozonCacheTags } from "../src/index.ts";

test("createNextKlozonClient injects next.tags and next.revalidate into fetch init", async () => {
  let capturedInit: (RequestInit & { next?: { tags?: string[]; revalidate?: number | false } }) | undefined;

  const mockFetch: typeof globalThis.fetch = async (_input, init) => {
    capturedInit = init as typeof capturedInit;
    return new Response(JSON.stringify({ ok: true, data: [], meta: { pagination: { page: 1, pageSize: 20, total: 0, pageCount: 0 } }, error: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = createNextKlozonClient({
    baseUrl: "http://127.0.0.1:8080",
    site: "acme-cn",
    revalidate: 60,
    tags: ["custom-tag"],
    fetch: mockFetch,
  });

  const res = await client.list("product", { fields: "@card" });
  assert.equal(res.ok, true);
  assert.ok(capturedInit?.next);
  assert.equal(capturedInit.next.revalidate, 60);
  assert.deepEqual(capturedInit.next.tags, ["custom-tag", "klozon", "klozon:product"]);
});

test("deriveKlozonCacheTags handles detail, singleton, and view paths", () => {
  assert.deepEqual(
    deriveKlozonCacheTags("http://localhost:8080/api/v1/contents/product/valve-x1?site=acme"),
    ["klozon", "klozon:product", "klozon:product:valve-x1"],
  );
  assert.deepEqual(
    deriveKlozonCacheTags("http://localhost:8080/api/v1/singletons/site_config"),
    ["klozon", "klozon:singleton:site_config"],
  );
  assert.deepEqual(
    deriveKlozonCacheTags("http://localhost:8080/api/v1/views/top_products"),
    ["klozon", "klozon:view:top_products"],
  );
});

test("buildNextMetadata formats alternates and openGraph fields", () => {
  const meta = buildNextMetadata({
    title: "Klozon",
    description: "AI-Native Headless CMS",
    canonical: "https://example.com/products",
    ogImage: "https://cdn.example.com/og.png",
  });
  assert.equal(meta.title, "Klozon");
  assert.equal(meta.alternates?.canonical, "https://example.com/products");
  assert.deepEqual(meta.openGraph?.images, [{ url: "https://cdn.example.com/og.png" }]);
});

test("deriveKlozonCacheTags tags declarative route reads", () => {
  assert.deepEqual(
    deriveKlozonCacheTags("http://localhost:8080/api/v1/ext/refundSummary?site=acme"),
    ["klozon", "klozon:ext:refundSummary"],
  );
});

test("declarative route reads are tagged and revalidated", async () => {
  const inits: Array<Record<string, unknown>> = [];
  const mockFetch: typeof globalThis.fetch = async (_input, init) => {
    inits.push(init as Record<string, unknown>);
    return new Response(JSON.stringify({ ok: true, data: null, error: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = createNextKlozonClient({
    baseUrl: "http://127.0.0.1:8080",
    site: "acme-cn",
    revalidate: 60,
    tags: ["custom-tag"],
    fetch: mockFetch,
  });

  await client.route("refundSummary");

  const readInit = inits[0] as { next?: { tags?: string[]; revalidate?: number | false } };
  assert.deepEqual(readInit.next?.tags, ["custom-tag", "klozon", "klozon:ext:refundSummary"]);
  assert.equal(readInit.next?.revalidate, 60);
});

test("declarative route writes are never cached or tagged", async () => {
  const inits: Array<Record<string, unknown>> = [];
  const mockFetch: typeof globalThis.fetch = async (_input, init) => {
    inits.push(init as Record<string, unknown>);
    return new Response(JSON.stringify({ ok: true, data: { id: "refund-1" }, error: null }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = createNextKlozonClient({
    baseUrl: "http://127.0.0.1:8080",
    site: "acme-cn",
    revalidate: 60,
    tags: ["custom-tag"],
    fetch: mockFetch,
    // A caller-provided next option must not resurrect caching for a write.
    requestInitFactory: () => ({ next: { tags: ["user-tag"], revalidate: 30 } }),
  });

  await client.route("createRefund", { method: "POST", body: { orderNo: "A-1", amount: 10 } });

  const writeInit = inits[0] as { cache?: string; next?: unknown; method?: string };
  assert.equal(writeInit.method, "POST");
  assert.equal(writeInit.cache, "no-store");
  assert.equal(writeInit.next, undefined);
});
