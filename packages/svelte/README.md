# @klozon-ai/svelte

SvelteKit load helpers that wire the Klozon client to SvelteKit's `event.fetch`.

```sh
pnpm add @klozon-ai/svelte @klozon-ai/core @sveltejs/kit
```

## Usage

```ts
// src/routes/+page.ts
import { fromSvelteLoadEvent } from "@klozon-ai/svelte";

export async function load(event) {
  const klozon = fromSvelteLoadEvent(event, {
    baseUrl: import.meta.env.KLOZON_API_URL,
  });

  const { data } = await klozon.list("posts");
  return { posts: data };
}
```

`fromSvelteLoadEvent` forwards `event.fetch` to `@klozon-ai/core`, so requests made
during a load function participate in SvelteKit's SSR fetch deduplication and
invalidation. Use `createSvelteKlozonClient(config, eventFetch?)` directly when
you need a custom fetch.
