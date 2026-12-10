import { resolveMediaUrl } from "./media.js";

/**
 * Open interface meant to be augmented by consumer projects via
 * `klz schema export --ts --module @klozon/sdk`.
 */
export interface ContentMap {}

export type ContentType<TMap = ContentMap> = keyof TMap extends never
  ? string
  : keyof TMap & string;

export type ContentRecord<
  T extends string,
  TMap = ContentMap,
> = T extends keyof TMap ? TMap[T] : Record<string, unknown>;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  ok: boolean;
  data: T;
  meta?: {
    pagination?: PaginationMeta;
    [key: string]: unknown;
  };
  error: ApiErrorBody | null;
  degraded?: boolean;
}

export interface RequestInitContext {
  url: string;
  method: "GET" | "POST";
}

export interface KlozonClientConfig {
  baseUrl: string;
  site?: string;
  mediaBaseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
  headers?: Record<string, string>;
  requestInitFactory?: (ctx: RequestInitContext) => Record<string, unknown> | undefined;
  onError?: (error: unknown, context: { url: string }) => void;
}

export type FieldSelection<
  T extends string,
  TMap = ContentMap,
> = keyof ContentRecord<T, TMap> extends never
  ? readonly string[] | `@${string}`
  : string extends keyof ContentRecord<T, TMap>
    ? readonly string[] | `@${string}`
    : readonly (keyof ContentRecord<T, TMap> & string)[] | `@${string}`;

export type ProjectedItem<
  T extends string,
  F extends FieldSelection<T, TMap> | undefined,
  TMap = ContentMap,
> = F extends readonly (infer K extends keyof ContentRecord<T, TMap> & string)[]
  ? Pick<ContentRecord<T, TMap>, K>
  : ContentRecord<T, TMap>;

export interface RequestOptions<TFallback = never> {
  site?: string;
  timeoutMs?: number;
  fallback?: TFallback;
  headers?: Record<string, string>;
}

export interface ListOptions<
  T extends string,
  F extends FieldSelection<T, TMap> | undefined = undefined,
  TMap = ContentMap,
> extends RequestOptions<ProjectedItem<T, F, TMap>[]> {
  fields?: F;
  include?: readonly string[];
  filter?: Record<string, string | number | boolean>;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface GetOptions<
  T extends string,
  F extends FieldSelection<T, TMap> | undefined = undefined,
  TMap = ContentMap,
> extends RequestOptions<ProjectedItem<T, F, TMap> | null> {
  fields?: F;
  include?: readonly string[];
}

export interface SingletonOptions<T extends string, TMap = ContentMap>
  extends RequestOptions<ContentRecord<T, TMap> | null> {
  fields?: FieldSelection<T, TMap>;
  include?: readonly string[];
}

export interface SearchOptions extends RequestOptions<SearchResultItem[]> {
  types?: readonly string[];
  page?: number;
  pageSize?: number;
}

export interface SearchResultItem {
  id: string;
  type: string;
  slug: string;
  title: string;
  summary?: string;
  published_at?: string;
  [key: string]: unknown;
}

export interface AiContextOptions extends RequestOptions<AiContextResult> {
  query: string;
  types?: readonly string[];
  limit?: number;
  maxChars?: number;
}

export interface AiContextSource {
  type: string;
  slug: string;
  title: string;
  snippet: string;
  publishedAt: string | null;
}

export interface AiContextResult {
  query: string;
  contextText: string;
  sources: AiContextSource[];
  meta: {
    mode: "fts";
    totalCandidates: number;
    truncated: boolean;
  };
}

export class KlozonClientError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code = "REQUEST_FAILED", status?: number) {
    super(message);
    this.name = "KlozonClientError";
    this.code = code;
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 5000;

export interface KlozonClient<TMap = ContentMap> {
  mediaUrl(key?: string | null): string;
  list<
    T extends ContentType<TMap>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
  >(
    type: T,
    options?: ListOptions<T, F, TMap>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap>[]>>;
  get<
    T extends ContentType<TMap>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
  >(
    type: T,
    slug: string,
    options?: GetOptions<T, F, TMap>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap> | null>>;
  singleton<T extends ContentType<TMap>>(
    type: T,
    options?: SingletonOptions<T, TMap>,
  ): Promise<ApiResponse<ContentRecord<T, TMap> | null>>;
  search(query: string, options?: SearchOptions): Promise<ApiResponse<SearchResultItem[]>>;
  getAiContext(options: AiContextOptions): Promise<ApiResponse<AiContextResult>>;
  intake(
    type: string,
    payload: Record<string, unknown>,
    options?: RequestOptions<Record<string, unknown>>,
  ): Promise<ApiResponse<Record<string, unknown>>>;
}

export function createKlozonClient<TMap = ContentMap>(
  config: KlozonClientConfig,
): KlozonClient<TMap> {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = config.fetch ?? globalThis.fetch;
  const inFlight = new Map<string, Promise<ApiResponse<unknown>>>();

  function buildUrl(path: string, queryParams: Record<string, string | undefined>): string {
    const entries = Object.entries(queryParams)
      .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "")
      .sort(([a], [b]) => a.localeCompare(b));

    const search = new URLSearchParams();
    for (const [k, v] of entries) {
      search.set(k, v);
    }
    const qs = search.toString();
    return qs ? `${baseUrl}${path}?${qs}` : `${baseUrl}${path}`;
  }

  function normalizeListParam(val?: readonly string[] | string): string | undefined {
    if (!val) return undefined;
    if (typeof val === "string") return val;
    if (val.length === 0) return undefined;
    return [...val].sort((a, b) => a.localeCompare(b)).join(",");
  }

  async function executeGet<T>(url: string, options?: RequestOptions<T>): Promise<ApiResponse<T>> {
    const existing = inFlight.get(url);
    if (existing) {
      return existing as Promise<ApiResponse<T>>;
    }

    const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
    const promise = (async (): Promise<ApiResponse<T>> => {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort(new KlozonClientError(`Request timed out after ${timeoutMs}ms`, "TIMEOUT"));
      }, timeoutMs);

      try {
        const extraInit = config.requestInitFactory?.({ url, method: "GET" }) ?? {};
        const res = await fetchFn(url, {
          ...extraInit,
          method: "GET",
          headers: {
            Accept: "application/json",
            ...config.headers,
            ...options?.headers,
          },
          signal: controller.signal,
        });

        const body = (await res.json()) as ApiResponse<T>;
        if (!res.ok || !body.ok) {
          throw new KlozonClientError(
            body.error?.message ?? `HTTP ${res.status}`,
            body.error?.code ?? "HTTP_ERROR",
            res.status,
          );
        }
        return body;
      } catch (err) {
        if (options && "fallback" in options && options.fallback !== undefined) {
          config.onError?.(err, { url });
          return {
            ok: false,
            data: options.fallback,
            error: {
              code: err instanceof KlozonClientError ? err.code : "DEGRADED",
              message: err instanceof Error ? err.message : String(err),
            },
            degraded: true,
          };
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    })();

    inFlight.set(url, promise as Promise<ApiResponse<unknown>>);
    try {
      return await promise;
    } finally {
      inFlight.delete(url);
    }
  }

  return {
    mediaUrl(key?: string | null): string {
      return resolveMediaUrl(key, config.mediaBaseUrl);
    },

    list<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
    >(
      type: T,
      options?: ListOptions<T, F, TMap>,
    ): Promise<ApiResponse<ProjectedItem<T, F, TMap>[]>> {
      const params: Record<string, string | undefined> = {
        site: options?.site ?? config.site,
        fields: normalizeListParam(options?.fields as readonly string[] | string | undefined),
        include: normalizeListParam(options?.include),
        sort: options?.sort,
        page: options?.page !== undefined ? String(options.page) : undefined,
        pageSize: options?.pageSize !== undefined ? String(options.pageSize) : undefined,
      };
      if (options?.filter) {
        for (const [k, v] of Object.entries(options.filter)) {
          params[`filter[${k}]`] = String(v);
        }
      }
      const url = buildUrl(`/api/v1/contents/${encodeURIComponent(type)}`, params);
      return executeGet(url, options);
    },

    get<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
    >(
      type: T,
      slug: string,
      options?: GetOptions<T, F, TMap>,
    ): Promise<ApiResponse<ProjectedItem<T, F, TMap> | null>> {
      const url = buildUrl(`/api/v1/contents/${encodeURIComponent(type)}/${encodeURIComponent(slug)}`, {
        site: options?.site ?? config.site,
        fields: normalizeListParam(options?.fields as readonly string[] | string | undefined),
        include: normalizeListParam(options?.include),
      });
      return executeGet(url, options);
    },

    singleton<T extends ContentType<TMap>>(
      type: T,
      options?: SingletonOptions<T, TMap>,
    ): Promise<ApiResponse<ContentRecord<T, TMap> | null>> {
      const url = buildUrl(`/api/v1/singletons/${encodeURIComponent(type)}`, {
        site: options?.site ?? config.site,
        fields: normalizeListParam(options?.fields as readonly string[] | string | undefined),
        include: normalizeListParam(options?.include),
      });
      return executeGet(url, options);
    },

    search(query: string, options?: SearchOptions): Promise<ApiResponse<SearchResultItem[]>> {
      const url = buildUrl("/api/v1/search", {
        site: options?.site ?? config.site,
        q: query,
        types: normalizeListParam(options?.types),
        page: options?.page !== undefined ? String(options.page) : undefined,
        pageSize: options?.pageSize !== undefined ? String(options.pageSize) : undefined,
      });
      return executeGet(url, options);
    },

    async getAiContext(options: AiContextOptions): Promise<ApiResponse<AiContextResult>> {
      const url = buildUrl("/api/v1/ai/context", {});
      const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort(new KlozonClientError(`Request timed out after ${timeoutMs}ms`, "TIMEOUT"));
      }, timeoutMs);
      try {
        const extraInit = config.requestInitFactory?.({ url, method: "POST" }) ?? {};
        const res = await fetchFn(url, {
          ...extraInit,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...config.headers,
            ...options.headers,
          },
          body: JSON.stringify({
            site: options.site ?? config.site,
            query: options.query,
            types: options.types,
            limit: options.limit,
            maxChars: options.maxChars,
          }),
          signal: controller.signal,
        });
        const body = (await res.json()) as ApiResponse<AiContextResult>;
        if (!res.ok || !body.ok) {
          throw new KlozonClientError(
            body.error?.message ?? `HTTP ${res.status}`,
            body.error?.code ?? "HTTP_ERROR",
            res.status,
          );
        }
        return body;
      } catch (err) {
        if (options.fallback !== undefined) {
          config.onError?.(err, { url });
          return {
            ok: false,
            data: options.fallback,
            error: {
              code: err instanceof KlozonClientError ? err.code : "DEGRADED",
              message: err instanceof Error ? err.message : String(err),
            },
            degraded: true,
          };
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    },

    async intake(
      type: string,
      payload: Record<string, unknown>,
      options?: RequestOptions<Record<string, unknown>>,
    ): Promise<ApiResponse<Record<string, unknown>>> {
      const url = buildUrl(`/api/v1/intake/${encodeURIComponent(type)}`, {
        site: options?.site ?? config.site,
      });
      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort(new KlozonClientError(`Request timed out after ${timeoutMs}ms`, "TIMEOUT"));
      }, timeoutMs);

      try {
        const res = await fetchFn(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...config.headers,
            ...options?.headers,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const body = (await res.json()) as ApiResponse<Record<string, unknown>>;
        if (!res.ok || !body.ok) {
          throw new KlozonClientError(
            body.error?.message ?? `HTTP ${res.status}`,
            body.error?.code ?? "HTTP_ERROR",
            res.status,
          );
        }
        return body;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
