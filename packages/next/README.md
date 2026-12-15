# @klozon-ai/next

Next.js App Router client, deterministic cache tags, and metadata helpers for Klozon.

```sh
pnpm add @klozon-ai/next @klozon-ai/core next
```

## Usage

```ts
import { createNextKlozonClient, buildNextMetadata } from "@klozon-ai/next";

const klozon = createNextKlozonClient({
  baseUrl: process.env.KLOZON_API_URL!,
  revalidate: 60,
});

const { data } = await klozon.list("posts");

export const metadata = buildNextMetadata({
  title: "Hello",
  description: "A Klozon powered page",
  canonical: "https://example.com/hello",
});
```

`createNextKlozonClient` wraps `@klozon-ai/core` and injects `next.tags` / `next.revalidate`
into every request. Cache tags are derived from the request URL by
`deriveKlozonCacheTags(url, prefix?)`, so revalidation stays stable across renders.
Declarative route reads on `/api/v1/ext/{id}` get a `klozon:ext:{id}` tag.

Cache options apply to reads only. A route write (`POST`, `PUT`, `PATCH`,
`DELETE`) is sent with `cache: "no-store"` and no `next` options, so neither tags
nor `revalidate` — including ones a caller passes through `requestInitFactory` —
can replay or coalesce a business operation.
