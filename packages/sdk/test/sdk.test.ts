import test from "node:test";
import assert from "node:assert/strict";
import {
  buildJsonLd,
  buildLlmsTxt,
  buildProductJsonLd,
  buildSitemapXml,
  createKlozonClient,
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
