# @klozon-ai/nuxt

Nuxt composables and Nitro cache helpers backed by `@klozon-ai/core`.

```sh
pnpm add @klozon-ai/nuxt @klozon-ai/core nuxt
```

## Usage

```ts
import { createNuxtKlozonClient, createKlozonNuxtComposables } from "@klozon-ai/nuxt";

const client = createNuxtKlozonClient({ baseUrl: process.env.KLOZON_API_URL! });
const { useKlozonList, useKlozonGet, useKlozonSingleton, useKlozonRoute } =
  createKlozonNuxtComposables(client);

const { data } = await useKlozonList("posts", { page: 1 });
```

Composables delegate to Nuxt `useAsyncData` when available and fall back to calling
the handler directly. Keys are built deterministically by
`buildKlozonAsyncKey(scope, params?)`, so identical parameters produce identical keys.

`useKlozonRoute(id, options)` wraps a public declarative route read in
`useAsyncData`. A write (`POST`, `PUT`, `PATCH`, `DELETE`) and any call carrying
per-request `headers` bypass it and call the client directly, so a business
operation is never replayed and one principal's response is never shared with
another. Never wrap a route write in `cachedEventHandler` or
`defineCachedFunction`.

For server routes, `buildNitroCacheOptions(options?)` returns ready-to-use
`defineCachedFunction` / `cachedEventHandler` options with Klozon defaults.
