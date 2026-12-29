import test from "node:test";
import assert from "node:assert/strict";
import {
  buildJsonLd,
  buildLlmsTxt,
  buildProductJsonLd,
  buildSitemapXml,
  createKlozonClient,
  isRouteError,
  isRouteErrorCode,
  KlozonClientError,
  resolveMediaUrl,
} from "../dist/index.js";

test("createKlozonClient: timeout triggers fallback degradation", async () => {
  let reportedError: unknown = null;
  const slowFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(init.signal?.reason ?? new Error("aborted"));
      });
    });

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: slowFetch,
    onError: (err) => {
      reportedError = err;
    },
  });

  const res = await klz.list("product", {
    timeoutMs: 25,
    fallback: [],
  });

  assert.equal(res.ok, false);
  assert.equal(res.degraded, true);
  assert.deepEqual(res.data, []);
  assert.ok(reportedError !== null);
});

test("createKlozonClient: deduplicates concurrent identical GET requests", async () => {
  let fetchCount = 0;
  const mockFetch: typeof fetch = async (input) => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 20));
    const url = typeof input === "string" ? input : input.toString();
    assert.ok(url.includes("fields=price%2Ctitle"));
    return new Response(
      JSON.stringify({
        ok: true,
        data: [{ title: "Widget", price: 99 }],
        error: null,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
  });

  const [a, b] = await Promise.all([
    klz.list("product", { fields: ["title", "price"] as const }),
    klz.list("product", { fields: ["price", "title"] as const }),
  ]);

  assert.equal(fetchCount, 1);
  assert.equal(a.data.length, 1);
  assert.equal(b.data[0].title, "Widget");
});

test("createKlozonClient: singleton, get, search, and intake", async () => {
  const seen: string[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    seen.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(
      JSON.stringify({
        ok: true,
        data: url.includes("singletons") ? { brandName: "Acme" } : [],
        error: null,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080/",
    site: "acme-cn",
    mediaBaseUrl: "https://cdn.example.com/assets/",
    fetch: mockFetch,
  });

  const cfg = await klz.singleton("site_config");
  assert.equal(cfg.data?.brandName, "Acme");

  await klz.get("product", "laser-cutter");
  await klz.search("laser", { types: ["product", "page"] });
  await klz.intake("lead", { name: "Alice", email: "alice@example.com" });

  assert.equal(seen[0], "GET http://localhost:8080/api/v1/singletons/site_config?site=acme-cn");
  assert.equal(seen[1], "GET http://localhost:8080/api/v1/contents/product/laser-cutter?site=acme-cn");
  assert.equal(seen[2], "GET http://localhost:8080/api/v1/search?q=laser&site=acme-cn&types=page%2Cproduct");
  assert.equal(seen[3], "POST http://localhost:8080/api/v1/intake/lead?site=acme-cn");
  assert.equal(klz.mediaUrl("images/hero.png"), "https://cdn.example.com/assets/images/hero.png");
});

test("getAiContext sends the site-scoped request and returns the response envelope", async () => {
  const data = {
    query: "pricing",
    contextText: "[1] Product\nPricing information",
    sources: [{ type: "product", slug: "widget", title: "Product", snippet: "Pricing information", publishedAt: null }],
    meta: { mode: "fts", totalCandidates: 1, truncated: false },
  };
  const mockFetch: typeof fetch = async (input, init) => {
    assert.equal(String(input), "http://localhost:8080/api/v1/ai/context");
    assert.equal(init?.method, "POST");
    assert.equal((init?.headers as Record<string, string>)["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      site: "override", query: "pricing", types: ["product"], limit: 3, maxChars: 2000,
    });
    return new Response(JSON.stringify({ ok: true, data, error: null }), { status: 200 });
  };
  const client = createKlozonClient({ baseUrl: "http://localhost:8080", site: "default-site", fetch: mockFetch });
  const result = await client.getAiContext({ site: "override", query: "pricing", types: ["product"], limit: 3, maxChars: 2000 });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, data);
});

test("getAiContext propagates capability errors", async () => {
  const client = createKlozonClient({
    baseUrl: "http://localhost:8080", site: "disabled",
    fetch: async (_input, init) => {
      assert.equal(JSON.parse(String(init?.body)).site, "disabled");
      return new Response(JSON.stringify({ ok: false, data: null, error: { code: "FEATURE_DISABLED", message: "disabled" } }), { status: 403 });
    },
  });
  await assert.rejects(client.getAiContext({ query: "pricing" }), (err: any) => err.code === "FEATURE_DISABLED" && err.status === 403);
});

test("createKlozonClient: does not share responses across different request headers", async () => {
  const seenAuth: string[] = [];
  const mockFetch: typeof fetch = async (_input, init) => {
    const auth = (init?.headers as Record<string, string>)["Authorization"];
    seenAuth.push(auth);
    await new Promise((r) => setTimeout(r, 20));
    return new Response(
      JSON.stringify({ ok: true, data: [{ title: `secret-for-${auth}` }], error: null }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
  });

  const [alice, bob] = await Promise.all([
    klz.list("product", { headers: { Authorization: "Bearer alice" } }),
    klz.list("product", { headers: { Authorization: "Bearer bob" } }),
  ]);

  // Sharing one response across principals would leak data, so the dedup key
  // must include the effective headers.
  assert.equal(seenAuth.length, 2);
  assert.equal((alice.data[0] as { title: string }).title, "secret-for-Bearer alice");
  assert.equal((bob.data[0] as { title: string }).title, "secret-for-Bearer bob");
});

test("createKlozonClient: a shared in-flight request does not swallow another caller's fallback", async () => {
  const failingFetch: typeof fetch = async () => {
    await new Promise((r) => setTimeout(r, 20));
    return new Response(
      JSON.stringify({ ok: false, data: null, error: { code: "BOOM", message: "boom" } }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: failingFetch,
  });

  const [strict, degraded] = await Promise.allSettled([
    klz.list("product"),
    klz.list("product", { fallback: [] as unknown[] }),
  ]);

  // The caller without a fallback must still reject, and the caller with one
  // must still degrade: fallback handling is per-caller, not per-promise.
  assert.equal(strict.status, "rejected");
  assert.equal(degraded.status, "fulfilled");
  if (degraded.status === "fulfilled") {
    assert.equal(degraded.value.ok, false);
    assert.equal(degraded.value.degraded, true);
    assert.deepEqual(degraded.value.data, []);
  }
});

test("createKlozonClient: does not share a request across different timeouts", async () => {
  let fetchCount = 0;
  const mockFetch: typeof fetch = async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 20));
    return new Response(JSON.stringify({ ok: true, data: [], error: null }), { status: 200 });
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
  });

  await Promise.all([
    klz.list("product", { timeoutMs: 1000 }),
    klz.list("product", { timeoutMs: 2000 }),
  ]);

  assert.equal(fetchCount, 2);
});

test("createKlozonClient: never deduplicates POST submissions", async () => {
  let postCount = 0;
  const mockFetch: typeof fetch = async (_input, init) => {
    if (init?.method === "POST") postCount += 1;
    await new Promise((r) => setTimeout(r, 20));
    return new Response(JSON.stringify({ ok: true, data: { id: "rec" }, error: null }), { status: 201 });
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
  });

  const payload = { name: "Alice", email: "alice@example.com" };
  await Promise.all([klz.intake("lead", payload), klz.intake("lead", payload)]);

  // Two identical intake submissions are two distinct records.
  assert.equal(postCount, 2);
});

test("createKlozonClient: intake honours requestInitFactory and fallback", async () => {
  const seenMethods: string[] = [];
  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: async () =>
      new Response(
        JSON.stringify({ ok: false, data: null, error: { code: "VALIDATION_ERROR", message: "bad" } }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    requestInitFactory: (ctx) => {
      seenMethods.push(ctx.method);
      return { credentials: "include" as const };
    },
  });

  const res = await klz.intake("lead", { name: "Alice" }, { fallback: { degraded: true } });

  assert.deepEqual(seenMethods, ["POST"]);
  assert.equal(res.ok, false);
  assert.equal(res.degraded, true);
  assert.deepEqual(res.data, { degraded: true });
});

test("resolveMediaUrl handles relative, absolute, and empty keys", () => {
  assert.equal(resolveMediaUrl(""), "");
  assert.equal(resolveMediaUrl(null), "");
  assert.equal(resolveMediaUrl("/products/a.jpg", "https://cdn.klozon.com/"), "https://cdn.klozon.com/products/a.jpg");
  assert.equal(resolveMediaUrl("https://other.com/a.jpg", "https://cdn.klozon.com"), "https://other.com/a.jpg");
  assert.equal(resolveMediaUrl("products/a.jpg"), "/products/a.jpg");
});

test("SEO/GEO builders produce valid JSON-LD, XML Sitemap, and llms.txt", () => {
  const jsonLd = buildProductJsonLd(
    {
      slug: "cnc-500",
      title: "CNC 500",
      summary: "Precision machine",
      price: 12000,
      currency: "USD",
      coverImage: "cnc.jpg",
    },
    { siteUrl: "https://acme.example.com", mediaBaseUrl: "https://cdn.example.com" },
  );
  assert.equal(jsonLd["@context"], "https://schema.org");
  assert.equal(jsonLd["@type"], "Product");
  assert.equal(jsonLd.image, "https://cdn.example.com/cnc.jpg");
  assert.deepEqual(jsonLd.offers, {
    "@type": "Offer",
    price: 12000,
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
    url: "https://acme.example.com/products/cnc-500",
  });

  const orgLd = buildJsonLd({
    kind: "Organization",
    siteUrl: "https://acme.example.com",
    data: { brandName: "Acme Corp" },
  });
  assert.equal(orgLd["@type"], "Organization");
  assert.equal(orgLd.name, "Acme Corp");

  const xml = buildSitemapXml(
    [
      { loc: "/", priority: 1.0, changefreq: "daily" },
      { loc: "/products/cnc-500", lastmod: "2026-12-09" },
    ],
    "https://acme.example.com",
  );
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes("<loc>https://acme.example.com/</loc>"));
  assert.ok(xml.includes("<loc>https://acme.example.com/products/cnc-500</loc>"));

  const llms = buildLlmsTxt({
    siteUrl: "https://acme.example.com",
    siteConfig: { brandName: "Acme Corp", seoDefaultDescription: "Industrial equipment" },
    sections: [
      {
        heading: "Products",
        items: [{ title: "CNC 500", url: "/products/cnc-500", summary: "Precision machine" }],
      },
    ],
  });
  assert.ok(llms.includes("# Acme Corp"));
  assert.ok(llms.includes("> Industrial equipment"));
  assert.ok(llms.includes("## Products"));
  assert.ok(llms.includes("- [CNC 500](https://acme.example.com/products/cnc-500): Precision machine"));
});

test("getAiContext preserves the retrieval mode reported by the server", async () => {
  for (const mode of ["hybrid", "fts", "vector"] as const) {
    const client = createKlozonClient({
      baseUrl: "http://localhost:8080",
      fetch: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              query: "pricing",
              contextText: "",
              sources: [],
              meta: { mode, totalCandidates: 0, truncated: false },
            },
            error: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });

    const res = await client.getAiContext({ query: "pricing" });
    // The SDK must pass the server value through instead of rewriting it.
    assert.equal(res.data.meta.mode, mode);
  }
});

test("view: encodes params and exposes view metadata", async () => {
  const seen: string[] = [];
  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: async (input) => {
      seen.push(typeof input === "string" ? input : input.toString());
      return new Response(
        JSON.stringify({
          ok: true,
          data: [{ slug: "pro-item", price: 399 }],
          meta: {
            view: "top_products",
            columns: ["slug", "price"],
            rowCount: 1,
            truncated: false,
          },
          error: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const res = await klz.view<{ slug: string; price: number }>("top_products", {
    params: { minPrice: 100 },
  });

  assert.equal(seen[0], "http://localhost:8080/api/v1/views/top_products?minPrice=100&site=acme-cn");
  assert.equal(res.data[0].slug, "pro-item");
  assert.equal(res.meta?.view, "top_products");
  assert.deepEqual(res.meta?.columns, ["slug", "price"]);
  assert.equal(res.meta?.rowCount, 1);
  assert.equal(res.meta?.truncated, false);
});

test("view: reuses the unified request pipeline", async () => {
  let fetchCount = 0;
  const seenHeaders: string[] = [];
  const seenMethods: string[] = [];

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: async (_input, init) => {
      fetchCount += 1;
      seenHeaders.push((init?.headers as Record<string, string>)["Authorization"]);
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({ ok: true, data: [{ total: 1 }], meta: { view: "finance_summary" }, error: null }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
    requestInitFactory: (ctx) => {
      seenMethods.push(ctx.method);
      return { credentials: "include" as const };
    },
  });

  // Restricted views authenticate through request headers, which must be sent as-is.
  const [a, b] = await Promise.all([
    klz.view("finance_summary", { headers: { Authorization: "Bearer tok" } }),
    klz.view("finance_summary", { headers: { Authorization: "Bearer tok" } }),
  ]);

  assert.equal(fetchCount, 1, "identical concurrent view requests must be deduplicated");
  assert.deepEqual(seenHeaders, ["Bearer tok"]);
  assert.deepEqual(seenMethods, ["GET"]);
  assert.equal(a.data.length, 1);
  assert.equal(b.data.length, 1);
});

test("view: timeout degrades to the caller's fallback", async () => {
  let reported: unknown = null;
  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    fetch: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      }),
    onError: (err) => {
      reported = err;
    },
  });

  const res = await klz.view("top_products", { timeoutMs: 25, fallback: [] });

  assert.equal(res.ok, false);
  assert.equal(res.degraded, true);
  assert.deepEqual(res.data, []);
  assert.ok(reported !== null);
});

test("route: writes are never deduplicated and hit /api/v1/ext/{id}", async () => {
  const seen: { method: string; url: string; body: unknown; auth?: string }[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    seen.push({
      method: init?.method ?? "GET",
      url: typeof input === "string" ? input : input.toString(),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: (init?.headers as Record<string, string>)?.["Authorization"],
    });
    await new Promise((r) => setTimeout(r, 10));
    return new Response(
      JSON.stringify({ ok: true, data: { id: "refund-1" }, error: null }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
  });

  const body = { orderNo: "A-1", amount: 10 };
  const [a, b] = await Promise.all([
    klz.route("createRefund", { method: "POST", body, headers: { Authorization: "Bearer bot" } }),
    klz.route("createRefund", { method: "POST", body, headers: { Authorization: "Bearer bot" } }),
  ]);

  // Two identical writes are two business operations: both must reach the server.
  assert.equal(seen.length, 2);
  assert.equal(seen[0].method, "POST");
  assert.equal(seen[0].url, "http://localhost:8080/api/v1/ext/createRefund?site=acme-cn");
  assert.deepEqual(seen[0].body, body);
  assert.equal(seen[0].auth, "Bearer bot");
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
});

test("route: reads reuse the shared pipeline and are deduplicated", async () => {
  let fetchCount = 0;
  let factoryCalls = 0;
  const mockFetch: typeof fetch = async (input, init) => {
    fetchCount += 1;
    assert.equal(init?.method, "GET");
    const url = typeof input === "string" ? input : input.toString();
    assert.ok(url.startsWith("http://localhost:8080/api/v1/ext/refundSummary"));
    await new Promise((r) => setTimeout(r, 20));
    return new Response(
      JSON.stringify({ ok: true, data: { total: 2 }, error: null }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    site: "acme-cn",
    fetch: mockFetch,
    requestInitFactory: () => {
      factoryCalls += 1;
      return { cache: "no-store" };
    },
  });

  const [a, b] = await Promise.all([
    klz.route("refundSummary", { params: { status: "open" } }),
    klz.route("refundSummary", { params: { status: "open" } }),
  ]);

  assert.equal(fetchCount, 1);
  assert.equal(factoryCalls, 1);
  assert.equal((a.data as { total: number }).total, 2);
  assert.equal((b.data as { total: number }).total, 2);
});

test("route: timeout degrades through the local fallback", async () => {
  let reportedError: unknown = null;
  const slowFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(init.signal?.reason ?? new Error("aborted"));
      });
    });

  const klz = createKlozonClient({
    baseUrl: "http://localhost:8080",
    fetch: slowFetch,
    onError: (err) => {
      reportedError = err;
    },
  });

  const res = await klz.route("refundSummary", { method: "GET", timeoutMs: 50, fallback: [] });

  assert.equal(res.ok, false);
  assert.equal(res.degraded, true);
  assert.deepEqual(res.data, []);
  assert.ok(reportedError !== null);
});

test("route: stable error codes and route metadata are surfaced", async () => {
  const deniedFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({ ok: false, data: null, error: { code: "FEATURE_DISABLED", message: "commerce is disabled" } }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    );

  const denied = createKlozonClient({ baseUrl: "http://localhost:8080", fetch: deniedFetch });

  await assert.rejects(
    denied.route("createRefund", { method: "POST", body: { orderNo: "A-1", amount: 10 } }),
    (error: unknown) => {
      assert.ok(error instanceof KlozonClientError);
      assert.ok(isRouteErrorCode(error.code));
      assert.equal(isRouteError(error), true);
      assert.equal(isRouteError(error, "FEATURE_DISABLED"), true);
      assert.equal(isRouteError(error, "FORBIDDEN"), false);
      return true;
    },
  );

  // Transport-level failures are not route errors.
  assert.equal(isRouteError(new KlozonClientError("timed out", "TIMEOUT")), false);
  assert.equal(isRouteError(new Error("boom")), false);
  assert.equal(isRouteErrorCode("SOMETHING_ELSE"), false);

  const listFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({ ok: true, data: [{ id: 1 }], meta: { rowCount: 1, truncated: true }, error: null }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  const reader = createKlozonClient({ baseUrl: "http://localhost:8080", fetch: listFetch });
  const res = await reader.route("refundSummary");

  assert.equal(res.meta?.rowCount, 1);
  assert.equal(res.meta?.truncated, true);
});

test("search and AI context share knowledge language and scope filters", async () => {
  const client = createKlozonClient({
    baseUrl: "http://localhost:8080",
    fetch: async (input, init) => {
      const params = init?.method === "POST"
        ? JSON.parse(String(init.body))
        : Object.fromEntries(new URL(String(input)).searchParams);
      assert.equal(params.lang, "zh");
      assert.equal(params.scope, "docs");
      return Response.json({ok:true,data:[],meta:{mode:"hybrid"},error:null});
    },
  });
  assert.equal((await client.search("headless",{lang:"zh",scope:"docs"})).meta?.mode,"hybrid");
  await client.getAiContext({query:"headless",lang:"zh",scope:"docs"});
});

test("route preview and confirmation use headers only and keep retry scope", async () => {
  const calls: Request[] = [];
  const client = createKlozonClient({baseUrl:"https://site.example", site:"demo",
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({ok:true, data:{}, meta:{replayed:calls.length === 3}});
    },
  });
  const options = {method:"POST" as const, idempotencyKey:"req-1", subject:"member-1", body:{version:2}};
  await client.route("advance", {...options, dryRun:true});
  await client.route("advance", {...options, confirm:"proof", approveDigest:"a".repeat(64)});
  const retry = await client.route("advance", {...options, confirm:"proof"});
  assert.equal(retry.meta?.replayed,true);
  assert.throws(() => client.route("advance", {...options, dryRun:true, confirm:"proof"}));
  assert.throws(() => client.route("advance", {...options, idempotencyKey:" bad "}));
  for (const [i, call] of calls.entries()) {
    assert.equal(call.headers.get("Idempotency-Key"),"req-1");
    assert.equal(call.headers.get("Klz-Subject"),"member-1");
    assert.equal(call.headers.get("Klz-Dry-Run"),i===0?"true":null);
    assert.equal(call.headers.get("Klz-Confirm"),i===0?null:"proof");
    assert.equal(call.headers.get("Klz-Approve-Digest"),i===1?"a".repeat(64):null);
    assert.equal(call.cache,"no-store");
    assert.equal(call.redirect,"error");
    assert.deepEqual(await call.json(),{version:2});
  }
  assert.ok(isRouteErrorCode("REVIEW_REQUIRED"));
  assert.ok(isRouteErrorCode("IDEMPOTENCY_CONFLICT"));
});

test("restricted selected views bypass shared caching and can require complete rows", async () => {
  const calls: Request[] = [];
  const client = createKlozonClient({
    baseUrl: "https://site.example",
    site: "demo",
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({ok:true, data:[{id:"sample"}],
        meta:{view:"sample_get",columns:["id"],rowCount:1,truncated:true}});
    },
  });
  const options = {privateView:true, headers:{Authorization:"Bearer fixture"}, params:{id:"sample"}};
  const res = await client.view("sample_get", options);
  assert.equal(res.meta?.truncated,true);
  await assert.rejects(client.view("sample_get", {...options, requireComplete:true}), /truncated/);
  for (const call of calls) {
    assert.equal(call.cache,"no-store");
    assert.equal(call.redirect,"error");
    assert.equal(call.headers.get("Authorization"),"Bearer fixture");
    assert.equal(new URL(call.url).searchParams.get("site"),"demo");
  }
});

test("restricted financial view preserves exact minor-unit strings", async () => {
  const client = createKlozonClient({
    baseUrl: "https://site.example",
    site: "demo",
    fetch: async () => Response.json({ok:true, data:[{currency:"USD",net:"9007199254740993"}],
      meta:{view:"revenue_incomeByCurrency",columns:["currency","net"],rowCount:1,truncated:false}}),
  });
  const result=await client.view<{currency:string;net:string}>("revenue_incomeByCurrency",{
    privateView:true,requireComplete:true,
  });
  assert.equal(result.data?.[0].net,"9007199254740993");
  assert.equal(BigInt(result.data![0].net),9007199254740993n);
});

test("basic chat uses a fixed site-bound JSON request independently of context retrieval", async () => {
  const calls: Request[]=[];
  const client=createKlozonClient({baseUrl:"https://site.example",site:"demo",fetch:async(url,init)=>{
    calls.push(new Request(url,init));
    return Response.json({ok:true,data:{id:"run",done:true,answer:"answer",sources:[],meta:{mode:"fts",truncated:false,totalCandidates:0},usage:{}}});
  }});
  const response=await client.chat({message:"question",lang:"en"});
  assert.equal(response.data?.answer,"answer");
  assert.equal(new URL(calls[0].url).pathname,"/api/v1/ai/chat");
  assert.equal(calls[0].cache,"no-store");
  assert.deepEqual(await calls[0].json(),{message:"question",lang:"en"});
  await client.getAiContext({query:"question"});
  assert.equal(new URL(calls[1].url).pathname,"/api/v1/ai/context");
  assert.deepEqual(await calls[1].json(),{site:"demo",query:"question"});
});

test("workflowStream invokes selected synchronous AI workflow with optional delegated subject", async () => {
  const calls: Request[] = [];
  const client = createKlozonClient({
    baseUrl: "https://site.example",
    site: "demo",
    headers: { Authorization: "Bearer proxy_token" },
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({
        ok: true,
        data: {
          id: "sync_1",
          workflow: "crm-assistant",
          done: true,
          answer: "Lead score is A.",
          sources: [],
          meta: { mode: "fts", truncated: false, totalCandidates: 0 },
          usage: { totalTokens: 20 },
          toolCalls: [{ alias: "crm__get", action: "crm.get", mode: "read", outcome: "ok" }],
        },
      });
    },
  });
  const res = await client.workflowStream({
    workflow: "crm-assistant",
    input: { message: "Check lead" },
    subject: "member_alice",
  });
  assert.equal(res.data?.answer, "Lead score is A.");
  assert.equal(new URL(calls[0].url).pathname, "/api/v1/workflows/stream");
  assert.equal(calls[0].headers.get("Klz-Subject"), "member_alice");
  assert.equal(calls[0].cache, "no-store");
  assert.deepEqual(await calls[0].json(), { workflow: "crm-assistant", input: { message: "Check lead" } });

  assert.throws(
    () => client.workflowStream({ workflow: "crm-assistant", subject: "bad subject!" }),
    /Invalid delegated subject/,
  );
});

test("search preserves the server-selected retrieval mode", async () => {
  for (const mode of ["fts", "hybrid", "vector"] as const) {
    const client = createKlozonClient({
      baseUrl: "http://localhost:8080",
      fetch: async () => Response.json({ ok: true, data: [], meta: { mode }, error: null }),
    });
    assert.equal((await client.search("example")).meta?.mode, mode);
  }
});
