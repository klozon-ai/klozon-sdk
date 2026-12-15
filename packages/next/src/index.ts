import { createKlozonClient, type KlozonClientConfig } from "@klozon-ai/core";

export interface NextFetchCacheConfig {
  revalidate?: number | false;
  tags?: string[];
}

export interface KlozonNextClientConfig extends KlozonClientConfig {
  revalidate?: number | false;
  tags?: readonly string[];
  tagPrefix?: string;
}

export interface NextMetadataInput {
  title: string;
  description?: string;
  canonical?: string;
  ogImage?: string;
}

export interface NextMetadataLike {
  title: string;
  description?: string;
  alternates?: {
    canonical: string;
  };
  openGraph?: {
    title: string;
    description?: string;
    url?: string;
    images?: Array<{ url: string }>;
  };
}

/**
 * Derive deterministic Next.js cache tags from a Klozon API request URL.
 */
export function deriveKlozonCacheTags(url: string, prefix = "klozon"): string[] {
  const tags = [prefix];
  let pathname = url;
  try {
    pathname = new URL(url, "http://localhost").pathname;
  } catch {
    // Fallback to raw url when parsing fails.
  }

  const contentMatch = pathname.match(/^\/api\/v1\/contents\/([^/]+)(?:\/([^/]+))?$/);
  if (contentMatch) {
    const type = decodeURIComponent(contentMatch[1]);
    tags.push(`${prefix}:${type}`);
    if (contentMatch[2]) {
      tags.push(`${prefix}:${type}:${decodeURIComponent(contentMatch[2])}`);
    }
    return tags;
  }

  const singletonMatch = pathname.match(/^\/api\/v1\/singletons\/([^/]+)$/);
  if (singletonMatch) {
    tags.push(`${prefix}:singleton:${decodeURIComponent(singletonMatch[1])}`);
    return tags;
  }

  const viewMatch = pathname.match(/^\/api\/v1\/views\/([^/]+)$/);
  if (viewMatch) {
    tags.push(`${prefix}:view:${decodeURIComponent(viewMatch[1])}`);
    return tags;
  }

  const extMatch = pathname.match(/^\/api\/v1\/ext\/([^/]+)$/);
  if (extMatch) {
    tags.push(`${prefix}:ext:${decodeURIComponent(extMatch[1])}`);
  }

  return tags;
}

/**
 * Thin Next.js App Router wrapper delegating to @klozon-ai/core with next.tags and next.revalidate injection.
 *
 * Cache options apply to reads only. A declarative route write (`POST`, `PUT`,
 * `PATCH`, `DELETE` on `/api/v1/ext/{id}`) is a business operation: it is sent
 * with `cache: "no-store"` and no `next` options, so neither tags nor
 * `revalidate` can replay or coalesce it.
 */
export function createNextKlozonClient(config: KlozonNextClientConfig) {
  const { revalidate, tags: baseTags, tagPrefix = "klozon", requestInitFactory, ...sdkConfig } = config;

  return createKlozonClient({
    ...sdkConfig,
    requestInitFactory: (ctx) => {
      const userInit = requestInitFactory?.(ctx) ?? {};

      if (ctx.method !== "GET") {
        const { next: _ignoredNextOptions, ...rest } = userInit as Record<string, unknown> & { next?: unknown };
        return { ...rest, cache: "no-store" };
      }

      const derivedTags = deriveKlozonCacheTags(ctx.url, tagPrefix);
      const mergedTags = Array.from(new Set([...(baseTags ?? []), ...derivedTags]));

      const nextConfig: NextFetchCacheConfig = {
        tags: mergedTags,
      };
      if (revalidate !== undefined) {
        nextConfig.revalidate = revalidate;
      }

      return {
        ...userInit,
        next: {
          ...nextConfig,
          ...((userInit.next as Record<string, unknown> | undefined) ?? {}),
        },
      };
    },
  });
}

/**
 * Build a Next.js App Router compatible Metadata object.
 */
export function buildNextMetadata(input: NextMetadataInput): NextMetadataLike {
  const meta: NextMetadataLike = {
    title: input.title,
  };
  if (input.description) {
    meta.description = input.description;
  }
  if (input.canonical) {
    meta.alternates = { canonical: input.canonical };
  }
  if (input.description || input.canonical || input.ogImage) {
    meta.openGraph = {
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      ...(input.canonical ? { url: input.canonical } : {}),
      ...(input.ogImage ? { images: [{ url: input.ogImage }] } : {}),
    };
  }
  return meta;
}
