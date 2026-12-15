import {
  createKlozonClient,
  type ApiResponse,
  type ContentMap,
  type ContentRecord,
  type ContentType,
  type FieldSelection,
  type GetOptions,
  type KlozonClient,
  type KlozonClientConfig,
  type ListOptions,
  type ProjectedItem,
  type RouteBody,
  type RouteId,
  type RouteOptions,
  type RouteParams,
  type RouteResponse,
  type RouteResult,
  type SingletonOptions,
} from "@klozon-ai/core";

export type NuxtUseAsyncDataFn = <T>(
  key: string,
  handler: () => Promise<T>,
  options?: Record<string, unknown>,
) => Promise<T> | T;

export interface NitroCacheOptions {
  maxAge?: number;
  swr?: boolean;
  group?: string;
  name?: string;
  getKey?: (key: string) => string;
}

/**
 * Build a deterministic cache key for Nuxt useAsyncData and Nitro caching.
 */
export function buildKlozonAsyncKey(scope: string, params?: Record<string, unknown>): string {
  if (!params) {
    return `klozon:${scope}`;
  }
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => {
      const normalized = Array.isArray(value)
        ? [...value].map(String).sort((a, b) => a.localeCompare(b)).join(",")
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
      return `${key}=${normalized}`;
    });

  return parts.length > 0 ? `klozon:${scope}:${parts.join("&")}` : `klozon:${scope}`;
}

/**
 * Thin wrapper delegating directly to @klozon-ai/core createKlozonClient.
 */
export function createNuxtKlozonClient<TMap = ContentMap>(
  config: KlozonClientConfig,
): KlozonClient<TMap> {
  return createKlozonClient<TMap>(config);
}

function resolveUseAsyncData(custom?: NuxtUseAsyncDataFn): NuxtUseAsyncDataFn {
  if (custom) {
    return custom;
  }
  const globalFn = (globalThis as { useAsyncData?: NuxtUseAsyncDataFn }).useAsyncData;
  if (typeof globalFn === "function") {
    return globalFn;
  }
  return (_key, handler) => handler();
}

/**
 * Create Nuxt composables backed by @klozon-ai/core and Nuxt useAsyncData.
 */
export function createKlozonNuxtComposables<TMap = ContentMap>(
  client: KlozonClient<TMap>,
  useAsyncDataFn?: NuxtUseAsyncDataFn,
) {
  const runAsyncData = resolveUseAsyncData(useAsyncDataFn);

  // `route()` narrows its arguments through a conditional type on the route id,
  // which a generic call site cannot resolve, so it is invoked through this
  // narrow signature while the composable keeps the typed public surface.
  type RouteInvoker = <TResult>(id: string, options?: Record<string, unknown>) => Promise<RouteResponse<TResult>>;
  const invokeRoute = client.route.bind(client) as unknown as RouteInvoker;

  return {
    useKlozonList<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
    >(
      type: T,
      options?: ListOptions<T, F, TMap>,
      asyncDataOptions?: Record<string, unknown>,
    ) {
      const key = buildKlozonAsyncKey(`list:${type}`, options as Record<string, unknown> | undefined);
      return runAsyncData<ApiResponse<ProjectedItem<T, F, TMap>[]>>(
        key,
        () => client.list(type, options),
        asyncDataOptions,
      );
    },

    useKlozonGet<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
    >(
      type: T,
      slug: string,
      options?: GetOptions<T, F, TMap>,
      asyncDataOptions?: Record<string, unknown>,
    ) {
      const key = buildKlozonAsyncKey(`get:${type}:${slug}`, options as Record<string, unknown> | undefined);
      return runAsyncData<ApiResponse<ProjectedItem<T, F, TMap> | null>>(
        key,
        () => client.get(type, slug, options),
        asyncDataOptions,
      );
    },

    useKlozonSingleton<T extends ContentType<TMap>>(
      type: T,
      options?: SingletonOptions<T, TMap>,
      asyncDataOptions?: Record<string, unknown>,
    ) {
      const key = buildKlozonAsyncKey(`singleton:${type}`, options as Record<string, unknown> | undefined);
      return runAsyncData<ApiResponse<ContentRecord<T, TMap> | null>>(
        key,
        () => client.singleton(type, options),
        asyncDataOptions,
      );
    },

    /**
     * Call a declarative business route.
     *
     * Only a public read is wrapped in `useAsyncData`. A write (`POST`, `PUT`,
     * `PATCH`, `DELETE`) and any call carrying per-request `headers` bypass it
     * entirely: key-based payload reuse and SSR deduplication would replay a
     * business operation or share one principal's response with another.
     */
    useKlozonRoute<TId extends RouteId, TResult = RouteResult<TId>>(
      id: TId,
      options?: RouteOptions<RouteBody<TId>, TResult, RouteParams<TId>>,
      asyncDataOptions?: Record<string, unknown>,
    ) {
      const routeOptions = options as Record<string, unknown> | undefined;
      const method = (options?.method ?? "GET") as string;
      if (method !== "GET" || options?.headers !== undefined) {
        return invokeRoute<TResult>(id, routeOptions);
      }
      const key = buildKlozonAsyncKey(`route:${id}`, {
        method,
        params: options?.params,
        body: options?.body,
        site: options?.site,
      });
      return runAsyncData<RouteResponse<TResult>>(key, () => invokeRoute<TResult>(id, routeOptions), asyncDataOptions);
    },
  };
}

/**
 * Build Nitro cachedEventHandler / defineCachedFunction options with Klozon defaults.
 */
export function buildNitroCacheOptions(options: NitroCacheOptions = {}) {
  return {
    maxAge: options.maxAge ?? 60,
    swr: options.swr ?? true,
    group: options.group ?? "klozon",
    name: options.name ?? "api",
    getKey: options.getKey ?? ((key: string) => `klozon:nitro:${key}`),
  };
}
