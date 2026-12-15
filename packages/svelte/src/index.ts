import { createKlozonClient, type KlozonClientConfig } from "@klozon-ai/core";

export interface SvelteLoadEventLike {
  fetch: typeof globalThis.fetch;
}

/**
 * Create a Klozon client wired with SvelteKit's event.fetch (or custom fetch).
 */
export function createSvelteKlozonClient(
  config: KlozonClientConfig,
  eventFetch?: typeof globalThis.fetch,
) {
  return createKlozonClient({
    ...config,
    fetch: eventFetch ?? config.fetch,
  });
}

/**
 * Convenience helper for SvelteKit load(event) functions to forward event.fetch to @klozon-ai/core.
 */
export function fromSvelteLoadEvent(
  event: SvelteLoadEventLike,
  config: Omit<KlozonClientConfig, "fetch">,
) {
  return createSvelteKlozonClient(config, event.fetch);
}
