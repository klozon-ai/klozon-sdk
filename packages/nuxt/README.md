# @klozon/nuxt

Nuxt composables and Nitro cache helpers backed by `@klozon/core`.

```sh
pnpm add @klozon/nuxt @klozon/core nuxt
```

## Usage

```ts
import { createNuxtKlozonClient, createKlozonNuxtComposables } from "@klozon/nuxt";

const client = createNuxtKlozonClient({ baseUrl: process.env.KLOZON_API_URL! });
const { useKlozonList, useKlozonGet, useKlozonSingleton } =
  createKlozonNuxtComposables(client);

const { data } = await useKlozonList("posts", { page: 1 });
```

Composables delegate to Nuxt `useAsyncData` when available and fall back to calling
the handler directly. Keys are built deterministically by
`buildKlozonAsyncKey(scope, params?)`, so identical parameters produce identical keys.

For server routes, `buildNitroCacheOptions(options?)` returns ready-to-use
`defineCachedFunction` / `cachedEventHandler` options with Klozon defaults.
