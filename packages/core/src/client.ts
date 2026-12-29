import { resolveMediaUrl } from "./media.js";

/**
 * Open interface meant to be augmented by consumer projects via
 * `klz schema export --ts --module @klozon-ai/core`.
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

/**
 * Open interface meant to be augmented by `klz route export --ts --module
 * @klozon-ai/core`. Each entry describes one declarative business route: its
 * `method`, query `params`, JSON `body` and `result` type.
 *
 * It stays empty until a project generates its types, which is why every helper
 * below falls back to a permissive type instead of `never`.
 */
export interface RouteMap {}

/** Route ids known to the project; `string` while no augmentation is present. */
export type RouteId<TMap = RouteMap> = keyof TMap extends never
  ? string
  : keyof TMap & string;

/** HTTP methods a declarative route may declare. */
export type RouteMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Method declared by route TId. Falls back to the full union while no
 * augmentation is present, so unaugmented projects keep accepting any method.
 */
export type RouteMethodOf<TId extends string, TMap = RouteMap> = TId extends keyof TMap
  ? TMap[TId] extends { method: infer TDeclared extends RouteMethod }
    ? TDeclared
    : RouteMethod
  : RouteMethod;

/** Query parameters accepted by route TId. */
export type RouteParams<TId extends string, TMap = RouteMap> = TId extends keyof TMap
  ? TMap[TId] extends { params: infer P }
    ? P
    : Record<string, string | number | boolean>
  : Record<string, string | number | boolean>;

/** JSON body accepted by route TId. */
export type RouteBody<TId extends string, TMap = RouteMap> = TId extends keyof TMap
  ? TMap[TId] extends { body: infer B }
    ? B
    : Record<string, unknown>
  : Record<string, unknown>;

/** Result type route TId resolves to. */
export type RouteResult<TId extends string, TMap = RouteMap> = TId extends keyof TMap
  ? TMap[TId] extends { result: infer R }
    ? R
    : unknown
  : unknown;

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

/** Intake records are private even when the endpoint accepts anonymous submissions. */
export type ReadableType<TMap = ContentMap, TMeta = ContentMetaMap> =
  Exclude<ContentType<TMap>, PublicIntakeType<TMeta>>;

export type IntakeTarget<TMeta = ContentMetaMap> =
  keyof TMeta extends never ? string : PublicIntakeType<TMeta> & string;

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

/** Effective response mode. The fulltext workspace setting is reported as fts. */
export type RetrievalMode = "fts" | "vector" | "hybrid";

export interface ApiResponse<T> {
  ok: boolean;
  data: T;
  meta?: {
    pagination?: PaginationMeta;
    mode?: RetrievalMode;
    [key: string]: unknown;
  };
  error: ApiErrorBody | null;
  degraded?: boolean;
}

export interface RequestInitContext {
  url: string;
  method: RouteMethod;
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
  lang?: string;
  scope?: string;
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
  href?: string;
  heading?: string;
  lang?: string;
  scope?: string;
  group?: string;
  snippet?: string;
  published_at?: string;
  [key: string]: unknown;
}

export interface AiChatOptions extends Omit<RequestOptions<AiChatResult>, "site"> {
  message: string;
  lang?: "zh" | "en";
  previous?: string;
}

export interface AiChatResult {
  done: boolean;
  id: string;
  answer: string;
  sources: AiContextResult["sources"];
  meta: AiContextResult["meta"];
  usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

export interface AiContextOptions extends RequestOptions<AiContextResult> {
  query: string;
  lang?: string;
  scope?: string;
  types?: readonly string[];
  limit?: number;
  maxChars?: number;
}

export interface AiContextSource {
  /** Localized citation label for this section. */
  name?: string;
  href?: string;
  heading?: string;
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
    /** Actual server retrieval mode. Hybrid falls back to fts when semantic retrieval is unavailable. */
    mode: RetrievalMode;
    totalCandidates: number;
    truncated: boolean;
  };
}

/** Options for a named SQL view request. */
export interface ViewOptions<TRow = Record<string, unknown>> extends RequestOptions<TRow[]> {
  /** Restricted named views: disable caching and redirects in the request pipeline. */
  privateView?: boolean;
  /** Reject truncated data when the caller needs the whole bounded result. */
  requireComplete?: boolean;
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

/** Options for a declarative business route call. */
export interface RouteOptions<
  TBody = Record<string, unknown>,
  TResult = unknown,
  TParams = Record<string, string | number | boolean>,
  TMethod extends RouteMethod = RouteMethod,
> extends RequestOptions<TResult> {
  /** Keep the same key and confirmation for retries. Use only on the server. */
  idempotencyKey?: string;
  /** Stable subject verified by a site-bound server proxy. Never trust incoming headers. */
  subject?: string;
  confirm?: string;
  /** Independent reviewer: exact digest from the reviewed preview. */
  approveDigest?: string;
  /** For a write preview use RoutePreview as the result type. */
  dryRun?: boolean;
  /** Route method; defaults to GET. */
  method?: TMethod;
  /** Query parameters, encoded as query string values. */
  params?: TParams;
  /** JSON request body. */
  body?: TBody;
}

/**
 * Options accepted by route TId once `RouteMap` is augmented: `method` is
 * narrowed to the declared method, and a non-GET route must state it, because
 * the runtime default is GET and the server answers `ROUTE_NOT_FOUND` otherwise.
 */
export type RouteCallOptions<
  TId extends string,
  TBody,
  TResult,
  TMap = RouteMap,
> = TId extends keyof TMap
  ? RouteMethodOf<TId, TMap> extends "GET"
    ? RouteOptions<TBody, TResult, RouteParams<TId, TMap>, "GET">
    : RouteOptions<TBody, TResult, RouteParams<TId, TMap>, RouteMethodOf<TId, TMap>> & {
        method: RouteMethodOf<TId, TMap>;
      }
  : RouteOptions<TBody, TResult, RouteParams<TId, TMap>>;

/** Argument tuple of `route()`; options become required for a declared write route. */
export type RouteCallArgs<
  TId extends string,
  TBody,
  TResult,
  TMap = RouteMap,
> = TId extends keyof TMap
  ? RouteMethodOf<TId, TMap> extends "GET"
    ? [options?: RouteCallOptions<TId, TBody, TResult, TMap>]
    : [options: RouteCallOptions<TId, TBody, TResult, TMap>]
  : [options?: RouteCallOptions<TId, TBody, TResult, TMap>];

/** Metadata a declarative route reports for its `list` and `single` shapes. */
export interface RoutePreview {
  route: string;
  site: string;
  method: RouteMethod;
  parameters: string[];
  steps: string[];
  events: string[];
  affectedRowsVerified: false;
  expectedVersion?: number;
  difference?: { current: Record<string, unknown>; target: Record<string, unknown> };
  approvalDigest?: string;
  intent: string;
  confirm?: string;
  expiresAt?: number;
}

export interface RouteMeta {
  dryRun?: boolean;
  replayed?: boolean;
  rowCount?: number;
  truncated?: boolean;
  [key: string]: unknown;
}

/** Response envelope of a declarative route call. */
export type RouteResponse<T> = Omit<ApiResponse<T>, "meta"> & { meta?: RouteMeta };

/** Stable error codes returned by `/api/v1/ext/{id}`. */
export type RouteErrorCode =
  | "ROUTE_NOT_FOUND"
  | "INVALID_ROUTE"
  | "INVALID_QUERY"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "FEATURE_DISABLED"
  | "ENGINE_TOO_OLD"
  | "ROUTE_CONFLICT"
  | "REVIEW_REQUIRED"
  | "IDEMPOTENCY_CONFLICT"
  | "RECEIPT_UNAVAILABLE"
  | "ROUTE_TIMEOUT";

/** Every stable route error code, in contract order. */
export const ROUTE_ERROR_CODES: readonly RouteErrorCode[] = [
  "ROUTE_NOT_FOUND",
  "INVALID_ROUTE",
  "INVALID_QUERY",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "FEATURE_DISABLED",
  "ENGINE_TOO_OLD",
  "ROUTE_CONFLICT", "REVIEW_REQUIRED", "IDEMPOTENCY_CONFLICT", "RECEIPT_UNAVAILABLE",
  "ROUTE_TIMEOUT",
];

/** Reports whether value is one of the stable route error codes. */
export function isRouteErrorCode(value: unknown): value is RouteErrorCode {
  return typeof value === "string" && (ROUTE_ERROR_CODES as readonly string[]).includes(value);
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

/**
 * Reports whether a thrown value is a declarative-route failure, optionally
 * narrowed to one stable code. Transport failures and timeouts keep their own
 * codes (`TIMEOUT`, `HTTP_ERROR`, …) and are therefore not route errors.
 */
export function isRouteError(error: unknown, code?: RouteErrorCode): boolean {
  if (!(error instanceof KlozonClientError) || !isRouteErrorCode(error.code)) {
    return false;
  }
  return code === undefined || error.code === code;
}

const DEFAULT_TIMEOUT_MS = 5000;

export interface WorkflowToolCall {
  callId?: string;
  alias: string;
  action: string;
  mode: "read" | "propose" | string;
  durationMs?: number;
  outcome: string;
}

export interface WorkflowWriteProposal {
  proposalId: string;
  action: string;
  route?: string;
  draft?: string;
  subject?: string;
  params: Record<string, unknown>;
  preview?: unknown;
  digest: string;
  intentHash: string;
  idempotencyKey: string;
  expiresAt?: number;
}

export interface WorkflowStreamOptions extends RequestOptions<WorkflowStreamResult> {
  workflow: string;
  input?: Record<string, unknown>;
  subject?: string;
}

export interface WorkflowStreamResult {
  id: string;
  workflow: string;
  done: boolean;
  answer: string;
  sources: AiContextResult["sources"];
  meta: AiContextResult["meta"];
  usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  toolCalls?: WorkflowToolCall[];
  proposals?: WorkflowWriteProposal[];
}

export interface KlozonClient<TMap = ContentMap, TMeta = ContentMetaMap> {
  mediaUrl(key?: string | null): string;
  list<
    T extends ReadableType<TMap, TMeta>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    options?: ListOptions<T, F, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I>[]>>;
  get<
    T extends ReadableType<TMap, TMeta>,
    F extends FieldSelection<T, TMap> | undefined = undefined,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    slug: string,
    options?: GetOptions<T, F, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, F, TMap, TMeta, I> | null>>;
  singleton<
    T extends ReadableType<TMap, TMeta>,
    I extends readonly IncludeName<T, TMeta>[] | undefined = undefined,
  >(
    type: T,
    options?: SingletonOptions<T, TMap, TMeta, I>,
  ): Promise<ApiResponse<ProjectedItem<T, undefined, TMap, TMeta, I> | null>>;
  search(query: string, options?: SearchOptions): Promise<ApiResponse<SearchResultItem[]>>;
  getAiContext(options: AiContextOptions): Promise<ApiResponse<AiContextResult>>;
  chat(options: AiChatOptions): Promise<ApiResponse<AiChatResult>>;
  workflowStream(options: WorkflowStreamOptions): Promise<ApiResponse<WorkflowStreamResult>>;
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
  /**
   * Calls a declarative business route through `POST|GET|PUT|PATCH|DELETE
   * /api/v1/ext/{id}`. Reuses the same request pipeline as every other method:
   * timeout, `headers` and `requestInitFactory` injection, `fallback`
   * degradation and the error callback. Write methods are never deduplicated and
   * never cached, so two identical submissions both reach the server. The SDK
   * never builds SQL: the server-side route whitelist, RBAC and audit always
   * apply.
   *
   * With an augmented `RouteMap`, `method` is narrowed to the declared method
   * and a non-GET route must pass it explicitly; without augmentation the call
   * stays permissive and defaults to GET.
   */
  route<
    TId extends RouteId,
    TBody extends RouteBody<TId> = RouteBody<TId>,
    TResult = RouteResult<TId>,
  >(
    id: TId,
    ...args: RouteCallArgs<TId, TBody, TResult>
  ): Promise<RouteResponse<TResult>>;
  intake(
    type: IntakeTarget<TMeta>,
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
    method: RouteMethod;
    body?: string;
    /**
     * Whether concurrent identical requests may share one network call.
     * Only safe for idempotent reads: deduplicating a POST would silently drop
     * a submission when two identical payloads are sent at the same time.
     */
    dedupe: boolean;
    privateRoute?: boolean;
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
        ...(init.privateRoute ? {cache: "no-store" as const, redirect: "error" as const} : {}),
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
      T extends ReadableType<TMap, TMeta>,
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
      T extends ReadableType<TMap, TMeta>,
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
      T extends ReadableType<TMap, TMeta>,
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
        lang: options?.lang,
        scope: options?.scope,
        types: normalizeListParam(options?.types),
        page: options?.page !== undefined ? String(options.page) : undefined,
        pageSize: options?.pageSize !== undefined ? String(options.pageSize) : undefined,
      });
      return execute(url, { method: "GET", dedupe: true }, options);
    },

    chat(options: AiChatOptions): Promise<ApiResponse<AiChatResult>> {
      const url = buildUrl("/api/v1/ai/chat", {});
      return execute<AiChatResult>(url, {
        method: "POST",
        dedupe: false,
        privateRoute: true,
        body: JSON.stringify({message: options.message, lang: options.lang, previous: options.previous}),
      }, options);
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
            lang: options.lang,
            scope: options.scope,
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
      const res = await execute<TRow[]>(url, {
        method: "GET",
        dedupe: !options?.privateView,
        privateRoute: options?.privateView,
      }, options) as ViewResponse<TRow>;
      if (options?.requireComplete && res.meta?.truncated)
        throw new KlozonClientError("Named view result truncated", "VIEW_TRUNCATED");
      return res;
    },

    intake(
      type: IntakeTarget<TMeta>,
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

    route<
      TId extends RouteId,
      TBody extends RouteBody<TId> = RouteBody<TId>,
      TResult = RouteResult<TId>,
    >(
      id: TId,
      ...args: RouteCallArgs<TId, TBody, TResult>
    ): Promise<RouteResponse<TResult>> {
      // The argument shape is a conditional type; at runtime there is at most
      // one options object, and an omitted one still means GET.
      const options = args[0] as RouteOptions<TBody, TResult, RouteParams<TId>> | undefined;
      const method = options?.method ?? "GET";
      const params: Record<string, string | undefined> = {
        site: options?.site ?? config.site,
      };
      for (const [k, v] of Object.entries(options?.params ?? {})) {
        params[k] = v === undefined || v === null ? undefined : String(v);
      }
      const url = buildUrl(`/api/v1/ext/${encodeURIComponent(id)}`, params);
      const isWrite = method !== "GET";
      const writeHeaders: Record<string, string> = {};
      if (options?.idempotencyKey !== undefined) {
        if (!/^[!-~](?:[ -~]{0,126}[!-~])?$/.test(options.idempotencyKey))
          throw new KlozonClientError("Invalid request key", "INVALID_QUERY");
        writeHeaders["Idempotency-Key"] = options.idempotencyKey;
      }
      if (options?.dryRun) writeHeaders["Klz-Dry-Run"] = "true";
      if (options?.confirm !== undefined) {
        if (!options.confirm || options.dryRun)
          throw new KlozonClientError("Invalid route confirmation", "INVALID_QUERY");
        writeHeaders["Klz-Confirm"] = options.confirm;
      }
      if (options?.approveDigest !== undefined) {
        if (!options.confirm || options.dryRun || !/^[a-f0-9]{64}$/.test(options.approveDigest))
          throw new KlozonClientError("Invalid approval digest", "INVALID_QUERY");
        writeHeaders["Klz-Approve-Digest"] = options.approveDigest;
      }
      if (!isWrite && Object.keys(writeHeaders).length)
        throw new KlozonClientError("Write options require a write method", "INVALID_QUERY");
      if (options?.subject !== undefined) {
        if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(options.subject))
          throw new KlozonClientError("Invalid delegated subject", "INVALID_QUERY");
        writeHeaders["Klz-Subject"] = options.subject;
      }
      // `RouteMeta` narrows the generic envelope meta to the fields a route
      // actually reports; the wire shape is unchanged.
      return execute<TResult>(
        url,
        {
          method,
          // Reads may share one in-flight call; a write must never be dropped.
          dedupe: !isWrite && !options?.subject,
          privateRoute: isWrite || !!options?.subject,
          ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        },
        { ...options, headers: { ...options?.headers, ...writeHeaders } },
      ) as Promise<RouteResponse<TResult>>;
    },

    workflowStream(
      options: WorkflowStreamOptions,
    ): Promise<ApiResponse<WorkflowStreamResult>> {
      const headers: Record<string, string> = { ...options.headers };
      if (options.subject !== undefined) {
        if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(options.subject))
          throw new KlozonClientError("Invalid delegated subject", "INVALID_QUERY");
        headers["Klz-Subject"] = options.subject;
      }
      return execute<WorkflowStreamResult>(
        buildUrl("/api/v1/workflows/stream", {}),
        {
          method: "POST",
          dedupe: false,
          privateRoute: true,
          body: JSON.stringify({
            workflow: options.workflow,
            ...(options.input !== undefined ? { input: options.input } : {}),
          }),
        },
        { ...options, headers },
      );
    },
  };
}
