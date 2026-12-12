import { resolveMediaUrl } from "./media.js";

/**
 * Open interface meant to be augmented by consumer projects via
 * `klz schema export --ts --module @klozon/core`.
 */
export interface ContentMap {}

/**
 * Open interface carrying the per-type query contract: singleton, publicIntake,
 * relations, fieldSets, and the filterable/sortable whitelists.
 *
 * Augmented by the same generated file that augments ContentMap. It stays empty
 * until a project generates its types, which is why every helper below falls back
 * to a permissive type instead of `never` when a type is absent from this map.
 */
export interface ContentMetaMap {}

export type ContentType<TMap = ContentMap> = keyof TMap extends never
  ? string
  : keyof TMap & string;

export type ContentRecord<
  T extends string,
  TMap = ContentMap,
> = T extends keyof TMap ? TMap[T] : Record<string, unknown>;

/** Types declared as singletons, derived from ContentMetaMap. */
export type SingletonType<TMeta = ContentMetaMap> = {
  [K in keyof TMeta]: TMeta[K] extends { singleton: true } ? K : never;
}[keyof TMeta];

/** Types that accept public intake submissions, derived from ContentMetaMap. */
export type PublicIntakeType<TMeta = ContentMetaMap> = {
  [K in keyof TMeta]: TMeta[K] extends { publicIntake: true } ? K : never;
}[keyof TMeta];

/** Relation names declared by content type T. */
export type RelationName<T extends string, TMeta = ContentMetaMap> =
  T extends keyof TMeta
    ? TMeta[T] extends { relations: infer R } ? keyof R & string : never
    : string;

/** Field set names declared by content type T, usable as an `@name` token. */
export type FieldSetName<T extends string, TMeta = ContentMetaMap> =
  T extends keyof TMeta
    ? TMeta[T] extends { fieldSets: infer S } ? keyof S & string : never
    : string;

/** Field names the server accepts in a `filter[...]` parameter for type T. */
export type FilterableField<T extends string, TMeta = ContentMetaMap> =
  T extends keyof TMeta
    ? TMeta[T] extends { filterable: infer F } ? F : never
    : string;

/** Field names the server accepts in a `sort` parameter for type T. */
export type SortableField<T extends string, TMeta = ContentMetaMap> =
  T extends keyof TMeta
    ? TMeta[T] extends { sortable: infer F } ? F : never
    : string;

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
  TMeta = ContentMetaMap,
> = keyof ContentRecord<T, TMap> extends never
  ? readonly string[] | `@${FieldSetName<T, TMeta>}`
  : string extends keyof ContentRecord<T, TMap>
    ? readonly string[] | `@${FieldSetName<T, TMeta>}`
    : readonly (keyof ContentRecord<T, TMap> & string)[] | `@${FieldSetName<T, TMeta>}`;

/** Relation names an `include` parameter may request for content type T. */
export type IncludeName<T extends string, TMeta = ContentMetaMap> = RelationName<T, TMeta>;

/**
 * Shape of a single included relation for type T.
 *
 * Derived from the generated `ContentMetaMap[T].relations` entry: a relation
 * declared `multiple: true` resolves to an array, a single-valued one resolves to
 * the target record or `null` (the server emits `null` when the foreign key is
 * empty or the target is unpublished). Types absent from the metadata map stay
 * permissive, so projects that never ran `klz schema export --ts` keep compiling.
 */
export type RelationValue<
  T extends string,
  R extends string,
  TMap = ContentMap,
  TMeta = ContentMetaMap,
> = T extends keyof TMeta
  ? TMeta[T] extends { relations: infer Rels }
    ? R extends keyof Rels
      ? Rels[R] extends { target: infer Target extends string; multiple: true }
        ? ContentRecord<Target, TMap>[]
        : Rels[R] extends { target: infer Target extends string }
          ? ContentRecord<Target, TMap> | null
          : never
      : never
    : unknown
  : unknown;

/** The relation fields added to a result by an `include` selection. */
export type IncludedRelations<
  T extends string,
  I extends readonly string[] | undefined,
  TMap = ContentMap,
  TMeta = ContentMetaMap,
> = I extends readonly (infer K extends string)[]
  ? { [P in K & RelationName<T, TMeta>]: RelationValue<T, P, TMap, TMeta> }
  : {};

export type ProjectedItem<
  T extends string,
  F extends FieldSelection<T, TMap> | undefined,
  TMap = ContentMap,
  TMeta = ContentMetaMap,
  I extends readonly string[] | undefined = undefined,
> = (F extends readonly (infer K extends keyof ContentRecord<T, TMap> & string)[]
  ? Pick<ContentRecord<T, TMap>, K>
  : ContentRecord<T, TMap>) &
  IncludedRelations<T, I, TMap, TMeta>;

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
  TMeta = ContentMetaMap,
  I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
> extends RequestOptions<ProjectedItem<T, F, TMap, TMeta, I>[]> {
  fields?: F;
  include?: I;
  filter?: Record<string, string | number | boolean>;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface GetOptions<
  T extends string,
  F extends FieldSelection<T, TMap> | undefined = undefined,
  TMap = ContentMap,
  TMeta = ContentMetaMap,
  I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
> extends RequestOptions<ProjectedItem<T, F, TMap, TMeta, I> | null> {
  fields?: F;
  include?: I;
}

export interface SingletonOptions<
  T extends string,
  TMap = ContentMap,
  TMeta = ContentMetaMap,
  I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
> extends RequestOptions<ProjectedItem<T, undefined, TMap, TMeta, I> | null> {
  fields?: FieldSelection<T, TMap, TMeta>;
  include?: I;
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
    /** Retrieval mode reported by the server; hybrid is used when embeddings are available. */
    mode: "fts" | "hybrid";
    totalCandidates: number;
    truncated: boolean;
  };
}

/** Options for a named SQL view request. */
export interface ViewOptions<TRow = Record<string, unknown>> extends RequestOptions<TRow[]> {
  /** View parameters, encoded as query string values. */
  params?: Record<string, string | number | boolean>;
}

/** Metadata the server reports alongside named view rows. */
export interface ViewResultMeta {
  view: string;
  columns: string[];
  rowCount: number;
  truncated: boolean;
}

/** Response envelope of a named view call. */
export interface ViewResponse<TRow = Record<string, unknown>> {
  ok: boolean;
  data: TRow[];
  meta?: ViewResultMeta;
  error: ApiErrorBody | null;
  degraded?: boolean;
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

export interface KlozonClient<TMap = ContentMap, TMeta = ContentMetaMap> {
  mediaUrl(key?: string | null): string;
  list<
    T extends ContentType<TMap>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    options?: ListOptions<T, F, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I>[]>>;
  get<
    T extends ContentType<TMap>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    slug: string,
    options?: GetOptions<T, F, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I> | null>>;
  singleton<
    T extends ContentType<TMap>,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    options?: SingletonOptions<T, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, undefined, TMap, TMeta, I> | null>>;
  search(query: string, options?: SearchOptions): Promise<ApiResponse<SearchResultItem[]>>;
  getAiContext(options: AiContextOptions): Promise<ApiResponse<AiContextResult>>;
  /**
   * Runs a pre-registered named SQL view through `GET /api/v1/views/{name}`.
   * Reuses the same request pipeline as every other read: timeout, in-flight
   * deduplication, `headers` and `requestInitFactory` injection, `fallback`
   * degradation and the error callback. The SDK never builds SQL itself, so the
   * server-side view whitelist and role checks always apply.
   */
  view<TRow = Record<string, unknown>>(
    name: string,
    options?: ViewOptions<TRow>,
  ): Promise<ViewResponse<TRow>>;
  intake(
    type: string,
    payload: Record<string, unknown>,
    options?: RequestOptions<Record<string, unknown>>,
  ): Promise<ApiResponse<Record<string, unknown>>>;
}

export function createKlozonClient<TMap = ContentMap, TMeta = ContentMetaMap>(
  config: KlozonClientConfig,
): KlozonClient<TMap, TMeta> {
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

  /**
   * Stable, order-independent fingerprint of the effective request headers.
   * Header names are case-insensitive, so they are lowercased before sorting.
   */
  function headerFingerprint(headers?: Record<string, string>): string {
    if (!headers) return "";
    return Object.entries(headers)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${k.toLowerCase()}=${v}`)
      .sort((a, b) => a.localeCompare(b))
      .join("&");
  }

  interface ExecuteInit {
    method: "GET" | "POST";
    body?: string;
    /**
     * Whether concurrent identical requests may share one network call.
     * Only safe for idempotent reads: deduplicating a POST would silently drop
     * a submission when two identical payloads are sent at the same time.
     */
    dedupe: boolean;
  }

  /**
   * Performs the network call and validates the response envelope.
   * Throws on transport failure, timeout, or a non-ok envelope.
   * Deliberately knows nothing about `fallback` so that a shared in-flight
   * promise never decides another caller's degradation behaviour.
   */
  async function send<T>(
    url: string,
    init: ExecuteInit,
    options: RequestOptions<T> | undefined,
    timeoutMs: number,
  ): Promise<ApiResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new KlozonClientError(`Request timed out after ${timeoutMs}ms`, "TIMEOUT"));
    }, timeoutMs);

    try {
      const extraInit = config.requestInitFactory?.({ url, method: init.method }) ?? {};
      const res = await fetchFn(url, {
        ...extraInit,
        method: init.method,
        headers: {
          Accept: "application/json",
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...config.headers,
          ...options?.headers,
        },
        ...(init.body !== undefined ? { body: init.body } : {}),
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
    } finally {
      clearTimeout(timer);
    }
  }

  async function execute<T>(
    url: string,
    init: ExecuteInit,
    options?: RequestOptions<T>,
  ): Promise<ApiResponse<T>> {
    const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;

    // The dedup key must cover everything that can change the response. Headers
    // are part of it because two callers may reach the same URL under different
    // principals; sharing one response across them would leak data. timeoutMs is
    // part of it so a short-timeout caller cannot impose its deadline on another.
    const key = init.dedupe
      ? `${init.method}|${url}|${timeoutMs}|${headerFingerprint({
          ...config.headers,
          ...options?.headers,
        })}`
      : undefined;

    let pending = key !== undefined ? (inFlight.get(key) as Promise<ApiResponse<T>> | undefined) : undefined;

    if (!pending) {
      pending = send<T>(url, init, options, timeoutMs);
      if (key !== undefined) {
        const tracked = pending;
        inFlight.set(key, tracked as Promise<ApiResponse<unknown>>);
        const cleanup = () => {
          // Guard against evicting a newer promise registered for the same key.
          if (inFlight.get(key) === tracked) {
            inFlight.delete(key);
          }
        };
        tracked.then(cleanup, cleanup);
      }
    }

    // Fallback handling stays per-caller, so a shared promise never swallows
    // another caller's degradation path.
    try {
      return await pending;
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
    }
  }

  return {
    mediaUrl(key?: string | null): string {
      return resolveMediaUrl(key, config.mediaBaseUrl);
    },

    list<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
      I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
    >(
      type: T,
      options?: ListOptions<T, F, TMap, TMeta, I>,
    ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I>[]>> {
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
      return execute(url, { method: "GET", dedupe: true }, options);
    },

    get<
      T extends ContentType<TMap>,
      F extends FieldSelection<T, TMap> | undefined = undefined,
      I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
    >(
      type: T,
      slug: string,
      options?: GetOptions<T, F, TMap, TMeta, I>,
    ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I> | null>> {
      const url = buildUrl(`/api/v1/contents/${encodeURIComponent(type)}/${encodeURIComponent(slug)}`, {
        site: options?.site ?? config.site,
        fields: normalizeListParam(options?.fields as readonly string[] | string | undefined),
        include: normalizeListParam(options?.include),
      });
      return execute(url, { method: "GET", dedupe: true }, options);
    },

    singleton<
      T extends ContentType<TMap>,
      I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
    >(
      type: T,
      options?: SingletonOptions<T, TMap, TMeta, I>,
    ): Promise<ApiResponse<ProjectedItem<T, undefined, TMap, TMeta, I> | null>> {
      const url = buildUrl(`/api/v1/singletons/${encodeURIComponent(type)}`, {
        site: options?.site ?? config.site,
        fields: normalizeListParam(options?.fields as readonly string[] | string | undefined),
        include: normalizeListParam(options?.include),
      });
      return execute(url, { method: "GET", dedupe: true }, options);
    },

    search(query: string, options?: SearchOptions): Promise<ApiResponse<SearchResultItem[]>> {
      const url = buildUrl("/api/v1/search", {
        site: options?.site ?? config.site,
        q: query,
        types: normalizeListParam(options?.types),
        page: options?.page !== undefined ? String(options.page) : undefined,
        pageSize: options?.pageSize !== undefined ? String(options.pageSize) : undefined,
      });
      return execute(url, { method: "GET", dedupe: true }, options);
    },

    getAiContext(options: AiContextOptions): Promise<ApiResponse<AiContextResult>> {
      const url = buildUrl("/api/v1/ai/context", {});
      return execute<AiContextResult>(
        url,
        {
          method: "POST",
          // POST is never deduplicated: sharing one call between two identical
          // submissions would silently drop one of them.
          dedupe: false,
          body: JSON.stringify({
            site: options.site ?? config.site,
            query: options.query,
            types: options.types,
            limit: options.limit,
            maxChars: options.maxChars,
          }),
        },
        options,
      );
    },

    async view<TRow = Record<string, unknown>>(
      name: string,
      options?: ViewOptions<TRow>,
    ): Promise<ViewResponse<TRow>> {
      const params: Record<string, string | undefined> = {
        site: options?.site ?? config.site,
      };
      for (const [k, v] of Object.entries(options?.params ?? {})) {
        params[k] = v === undefined || v === null ? undefined : String(v);
      }
      const url = buildUrl(`/api/v1/views/${encodeURIComponent(name)}`, params);
      // Same pipeline as list/get: timeout, dedupe, headers, requestInitFactory and
      // per-caller fallback degradation. Never a raw fetch.
      const res = await execute<TRow[]>(url, { method: "GET", dedupe: true }, options);
      return res as ViewResponse<TRow>;
    },

    intake(
      type: string,
      payload: Record<string, unknown>,
      options?: RequestOptions<Record<string, unknown>>,
    ): Promise<ApiResponse<Record<string, unknown>>> {
      const url = buildUrl(`/api/v1/intake/${encodeURIComponent(type)}`, {
        site: options?.site ?? config.site,
      });
      return execute<Record<string, unknown>>(
        url,
        {
          method: "POST",
          // Two identical intake submissions are two distinct records, so they
          // must each reach the server.
          dedupe: false,
          body: JSON.stringify(payload),
        },
        options,
      );
    },
  };
}
