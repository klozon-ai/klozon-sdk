# Klozon SDK

Klozon SDK is a collection of client libraries for TypeScript frontend projects. It helps websites read from the Klozon Content API, submit forms, and generate data for SEO/GEO. This pnpm monorepo includes a framework-agnostic core SDK, framework adapters, and a site creation tool.

## Packages

| Package | Purpose |
| --- | --- |
| [`@klozon-ai/core`](packages/core/README.md) | Core API client, media URL resolution, and JSON-LD, sitemap, and `llms.txt` generators |
| `@klozon-ai/next` | Next.js App Router client, cache tags, and Metadata helpers |
| `@klozon-ai/nuxt` | Nuxt client, `useAsyncData` composables, and Nitro cache options |
| [`@klozon-ai/astro`](packages/astro/README.md) | Astro integration and client factory |
| `@klozon-ai/svelte` | SvelteKit client factory and `load` event adapter |
| `@klozon-ai/create-site` | CLI for creating frontend sites from starters |

## Requirements

- Node.js 20 or later. Astro and the site creation tool require Node.js 20.19 or later.
- Install the framework used by your project when using its adapter. See each package's `package.json` for peer dependency versions.

## Installation

Install the core SDK:

```sh
npm install @klozon-ai/core
```

Optionally install a framework adapter (each adapter depends on `@klozon-ai/core`):

```sh
npm install @klozon-ai/next next
# or
npm install @klozon-ai/nuxt nuxt
# or
npm install @klozon-ai/astro astro
# or
npm install @klozon-ai/svelte @sveltejs/kit
```

## Quick Start

Pass the Klozon API base URL when creating a client. Use `site` to set the default site; individual requests can override it.

```ts
import { createKlozonClient } from "@klozon-ai/core";

type ContentSchema = {
  product: {
    slug: string;
    title: string;
    price: number;
  };
};

const klozon = createKlozonClient<ContentSchema>({
  baseUrl: process.env.KLOZON_BASE_URL!,
  site: process.env.KLOZON_SITE,
});

const response = await klozon.list("product", {
  page: 1,
  pageSize: 12,
  sort: "-published_at",
  fields: ["slug", "title", "price"],
});

if (response.ok) {
  console.log(response.data);
  console.log(response.meta?.pagination);
}
```

`baseUrl` is the API origin; do not append `/api/v1`. Do not put admin credentials in browser code. The SDK is intended for the public content API.

### Client Methods

- `list(type, options)`: List content with pagination. Supports `fields`, `include`, `filter`, and `sort`.
- `get(type, slug, options)`: Get a content item by slug.
- `singleton(type, options)`: Get singleton content, such as site configuration.
- `search(query, options)`: Search content, optionally limiting results with `types`.
- `getAiContext(options)`: Retrieve AI context from content.
- `view(name, options)`: Run a named SQL view and return its rows plus `view`, `columns`, `rowCount`, and `truncated` metadata.
- `route(id, options)`: Call a declarative business route on `/api/v1/ext/{id}`.
- `intake(type, payload, options)`: Submit data to the intake API.
- `mediaUrl(key)`: Resolve a media key to a full URL.

Requests return `ApiResponse<T>`, which includes `ok`, `data`, and `error`. Paginated responses may also include `meta.pagination`. Network and API errors throw `KlozonClientError`; read requests can use `fallback` to provide fallback data. See [`KlozonClientConfig`](packages/core/src/client.ts) for additional options (`timeoutMs`, `headers`, a custom `fetch`, `requestInitFactory`, and `onError`).

## Declarative Business Routes

Business endpoints are declared in the site workspace (`routes/*.yaml` + `sql/*.sql`) and always served from `/api/v1/ext/{id}`. The SDK never builds SQL: authorization, capability gating, transactions, audit and outbox delivery stay on the server.

```ts
const refund = await klozon.route("createRefund", {
  method: "POST",
  body: { orderNo: "A-1", amount: 10 },
});

const summary = await klozon.route("refundSummary", { params: { status: "open" } });
```

Writes (`POST`, `PUT`, `PATCH`, `DELETE`) are never deduplicated and never cached. Generate the route types to get compile-time ids, params, body and result:

```sh
klz routes export --ts --module @klozon-ai/core --out src/klozon.routes.d.ts
```

With that augmentation, `method` is narrowed to the declared method and a non-GET route must pass it explicitly. Stable failures (`ROUTE_NOT_FOUND`, `INVALID_ROUTE`, `INVALID_QUERY`, `UNAUTHORIZED`, `FORBIDDEN`, `FEATURE_DISABLED`, `ENGINE_TOO_OLD`, `ROUTE_TIMEOUT`) can be matched with `isRouteError`. See [`@klozon-ai/core`](packages/core/README.md) for details.

## Framework Adapters

### Next.js

`createNextKlozonClient` adds Next.js fetch cache options and derives cache tags from API paths. `buildNextMetadata` creates a metadata object compatible with the App Router. Cache options apply to reads only: a declarative route write is sent with `cache: "no-store"` and no `next` options, so tags and `revalidate` can never replay it.

```ts
import { createNextKlozonClient, buildNextMetadata } from "@klozon-ai/next";

export const klozon = createNextKlozonClient({
  baseUrl: process.env.KLOZON_BASE_URL!,
  site: process.env.KLOZON_SITE,
  revalidate: 60,
});

export const metadata = buildNextMetadata({
  title: "Product catalog",
  description: "Browse our products",
});
```

### Nuxt

```ts
import {
  createNuxtKlozonClient,
  createKlozonNuxtComposables,
} from "@klozon-ai/nuxt";

const client = createNuxtKlozonClient({
  baseUrl: useRuntimeConfig().public.klozonBaseUrl,
  site: useRuntimeConfig().public.klozonSite,
});
const { useKlozonList, useKlozonRoute } = createKlozonNuxtComposables(client);
const products = await useKlozonList("product", { page: 1, pageSize: 12 });
```

`useKlozonRoute(id, options)` wraps a public route read in `useAsyncData`. Writes and calls carrying per-request `headers` bypass it, so a business operation is never replayed and one principal's response is never shared with another.

### Astro

```ts
// astro.config.mjs
import { defineConfig } from "astro/config";
import { klozon } from "@klozon-ai/astro";

export default defineConfig({
  integrations: [
    klozon({
      baseUrl: process.env.KLOZON_BASE_URL,
      site: process.env.KLOZON_SITE,
      mediaBaseUrl: process.env.KLOZON_MEDIA_BASE_URL,
    }),
  ],
});
```

Render SEO tags directly in your layout. `@klozon-ai/core` provides the JSON-LD
builders, so the head markup stays in your own project:

```astro
---
import { buildJsonLd } from "@klozon-ai/core";

const jsonLd = buildJsonLd({ kind: "WebSite", siteUrl: Astro.url.origin, data: siteConfig });
const serialized = JSON.stringify(jsonLd);
---

<title>Product catalog</title>
<meta name="description" content="Browse our products" />
<link rel="canonical" href="https://example.com/products" />
<script type="application/ld+json" set:html={serialized} />
```

### SvelteKit

Pass the SvelteKit `event` to `fromSvelteLoadEvent` in a `load` function. The adapter forwards `event.fetch` to the SDK:

```ts
// src/routes/products/+page.server.ts
import { fromSvelteLoadEvent } from "@klozon-ai/svelte";

export async function load(event) {
  const klozon = fromSvelteLoadEvent(event, {
    baseUrl: process.env.KLOZON_BASE_URL!,
    site: process.env.KLOZON_SITE,
  });

  return { products: await klozon.list("product", { page: 1, pageSize: 12 }) };
}
```

## SEO and Media Utilities

The core package also exports these framework-agnostic utilities:

- `resolveMediaUrl(key, mediaBaseUrl?)`: Resolve a relative media key; absolute URLs and `data:` URLs are returned unchanged.
- `buildJsonLd`, `buildProductJsonLd`, `buildArticleJsonLd`: Generate Schema.org JSON-LD.
- `buildSitemapXml(entries, siteUrl)`: Generate an XML sitemap.
- `buildLlmsTxt(options)`: Generate `llms.txt` content.

## Create a Site

Use the `@klozon-ai/create-site` CLI to generate a frontend project from a starter:

```sh
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site ./my-site
```

You can also specify an npm or HTTPS starter:

```sh
npm exec --yes --package @klozon-ai/create-site -- \
  create-klozon-site ./my-site --starter <npm-package[@range]|https-url>
```

Pass `--framework <name>` when the starter declares more than one framework; it defaults to `astro`. Capability and framework names are data, not an SDK whitelist: a starter may require any capability name the engine accepts, and its `engine` / `sdk` ranges are checked with the same grammar as `klz init`. See [`@klozon-ai/create-site`](packages/create-site/README.md).

HTTPS tarballs require `--integrity sha256-...`. List featured starters, use the offline cache, or view other options:

```sh
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site --list
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site --help
```

After generating the project, follow the prompts to copy `.env.example` to `.env` and configure `KLOZON_BASE_URL` and `KLOZON_SITE`. Then install dependencies and start the development server. The CLI does not configure admin credentials, a database, or OpsVault.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

You can also run a package's `typecheck`, `test`, or `build` script from its directory. The site creation tool's install integration test must be explicitly enabled: `pnpm --filter @klozon-ai/create-site test:install`.
