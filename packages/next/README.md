# @klozon/next

Next.js App Router client, deterministic cache tags, and metadata helpers for Klozon.

```sh
pnpm add @klozon/next @klozon/core next
```

## Usage

```ts
import { createNextKlozonClient, buildNextMetadata } from "@klozon/next";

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

`createNextKlozonClient` wraps `@klozon/core` and injects `next.tags` / `next.revalidate`
into every request. Cache tags are derived from the request URL by
`deriveKlozonCacheTags(url, prefix?)`, so revalidation stays stable across renders.
