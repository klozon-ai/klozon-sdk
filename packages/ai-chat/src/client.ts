import type {
  ChatIncomingMessage,
  ChatModeCapabilities,
  ChatResponse,
  ChatSource,
  ChatSubscriber,
  ResolvedChatSelection,
} from "./types.js";

const SAFE_RELATIVE_HREF = /^\/(?![/\\])/;

/**
 * Resolves whether chat should mount and which mode/endpoint it must use.
 * - Both off or explicitly disabled -> disabled (zero download / zero request).
 * - Only one enabled -> use that mode.
 * - Both enabled without explicit preference -> default to "basic".
 * - Explicit preference unavailable -> fail closed, never cross-downgrade.
 */
export function resolveChatMode(caps: ChatModeCapabilities): ResolvedChatSelection {
  if (caps.aiChatDisabled) {
    return { enabled: false, reason: "disabled_by_site" };
  }
  const basicReady = Boolean(caps.aiChat);
  const supportReady = Boolean(caps.aiSupport && caps.supportEndpoint);
  if (caps.preferredMode === "support") {
    if (!supportReady) {
      return { enabled: false, reason: "support_unavailable" };
    }
    return { enabled: true, mode: "support", endpoint: caps.supportEndpoint };
  }
  if (caps.preferredMode === "basic") {
    if (!basicReady) {
      return { enabled: false, reason: "basic_unavailable" };
    }
    return { enabled: true, mode: "basic", endpoint: caps.basicEndpoint || "/api/v1/ai/chat" };
  }
  if (basicReady) {
    return { enabled: true, mode: "basic", endpoint: caps.basicEndpoint || "/api/v1/ai/chat" };
  }
  if (supportReady) {
    return { enabled: true, mode: "support", endpoint: caps.supportEndpoint };
  }
  return { enabled: false, reason: "no_mode_enabled" };
}

/** Rejects cross-origin endpoints unless explicitly allowed by host code. */
export function validateEndpoint(endpoint: string, allowCrossOrigin = false, baseOrigin?: string): string {
  const trimmed = (endpoint || "/api/v1/ai/chat").trim();
  if (!trimmed) return "/api/v1/ai/chat";
  if (SAFE_RELATIVE_HREF.test(trimmed)) return trimmed;
  const parsed = new URL(trimmed, baseOrigin || "https://localhost");
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Unsupported chat endpoint protocol");
  }
  if (!allowCrossOrigin && baseOrigin && parsed.origin !== baseOrigin) {
    throw new Error("Cross-origin chat endpoint is not allowed");
  }
  return trimmed;
}

/** Filters source links to safe same-origin relative paths. */
export function sanitizeSources(sources: unknown): ChatSource[] {
  if (!Array.isArray(sources)) return [];
  const out: ChatSource[] = [];
  for (const item of sources) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const href = typeof raw.href === "string" && SAFE_RELATIVE_HREF.test(raw.href) ? raw.href : undefined;
    const label =
      (typeof raw.name === "string" && raw.name) ||
      (typeof raw.title === "string" && raw.title) ||
      (typeof raw.slug === "string" && raw.slug) ||
      "";
    out.push({
      id: typeof raw.id === "string" ? raw.id : undefined,
      type: typeof raw.type === "string" ? raw.type : undefined,
      slug: typeof raw.slug === "string" ? raw.slug : undefined,
      name: label,
      title: typeof raw.title === "string" ? raw.title : undefined,
      href,
    });
  }
  return out;
}

export async function readSSEStream(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    throw new Error(String(response.status || "STREAM_ERROR"));
  }
  if (!response.body) {
    throw new Error("EMPTY_STREAM");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("INTERRUPTED");
      buffer = (buffer + value).replaceAll("\r\n", "\n");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const lines = buffer.slice(0, end).split("\n");
        buffer = buffer.slice(end + 2);
        const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
        if (!event) continue;
        if (event === "error") throw new Error("UNAVAILABLE");
        const payloadText = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        const data = payloadText ? JSON.parse(payloadText) : null;
        onEvent(event, data);
        if (event === "done") return;
      }
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export interface SendMessageParams {
  endpoint: string;
  allowCrossOrigin?: boolean;
  workflow?: string;
  message: string;
  lang?: string;
  previous?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
  onStatus?: (status: string) => void;
  onSources?: (sources: ChatSource[]) => void;
  onDelta?: (chunk: string) => void;
}

/** Sends one message over SSE (falling back to JSON envelope if server responds with JSON). */
export async function sendChatMessage(params: SendMessageParams): Promise<ChatResponse> {
  const baseOrigin = typeof globalThis.location === "object" ? globalThis.location.origin : undefined;
  const endpoint = validateEndpoint(params.endpoint, params.allowCrossOrigin, baseOrigin);
  const fetchFn = params.fetch ?? globalThis.fetch;

  const body = params.workflow
    ? {
        workflow: params.workflow,
        input: {
          message: params.message,
          ...(params.lang ? { lang: params.lang } : {}),
          ...(params.previous ? { previous: params.previous } : {}),
        },
      }
    : {
        message: params.message,
        ...(params.lang ? { lang: params.lang } : {}),
        ...(params.previous ? { previous: params.previous } : {}),
      };

  const response = await fetchFn(endpoint, {
    method: "POST",
    credentials: params.credentials ?? "omit",
    cache: "no-store",
    signal: params.signal,
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
      ...(params.headers || {}),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(String(response.status));
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    let answer = "";
    let sourceId = "";
    let id = "";
    let sources: ChatSource[] = [];
    let usage: ChatResponse["usage"];
    await readSSEStream(response, (event, data) => {
      if (event === "status" && typeof data === "string") {
        params.onStatus?.(data);
      } else if (event === "sources" && data && typeof data === "object") {
        const obj = data as Record<string, unknown>;
        if (obj.id !== undefined) {
          if (typeof obj.id !== "string" || !obj.id.trim() || (sourceId && sourceId !== obj.id)) throw new Error("INCOMPLETE");
          sourceId = obj.id;
        }
        sources = sanitizeSources(obj.sources);
        params.onSources?.(sources);
      } else if (event === "delta" && typeof data === "string") {
        answer += data;
        params.onDelta?.(data);
      } else if (event === "done" && data && typeof data === "object") {
        const obj = data as Record<string, unknown>;
        if (typeof obj.id === "string") id = obj.id;
        if (obj.usage && typeof obj.usage === "object") {
          usage = obj.usage as ChatResponse["usage"];
        }
      }
    });
    if (!id.trim() || (sourceId && id !== sourceId) || !answer.trim()) throw new Error("INCOMPLETE");
    return { id, done: true, answer, sources, usage };
  }

  const raw = (await response.json()) as Record<string, unknown>;
  const data = (raw.ok === true && raw.data && typeof raw.data === "object"
    ? raw.data
    : raw) as Record<string, unknown>;
  const answer = typeof data.answer === "string" ? data.answer : "";
  const id = typeof data.id === "string" ? data.id : "";
  const sources = sanitizeSources(data.sources);
  if (!id.trim() || !answer.trim() || (data.done !== undefined && data.done !== true)) throw new Error("INCOMPLETE");
  params.onSources?.(sources);
  params.onDelta?.(answer);
  return {
    id,
    done: Boolean(data.done ?? true),
    answer,
    sources,
    usage: data.usage as ChatResponse["usage"] | undefined,
  };
}

export interface PollingSubscriberOptions {
  /** Async fetcher returning incoming messages (e.g. human agent replies from klz or custom backend). */
  poll: (signal: AbortSignal) => Promise<ChatIncomingMessage[]>;
  /** Poll interval in milliseconds. Defaults to 4000ms. */
  intervalMs?: number;
  /** Whether to run an immediate poll on mount. Defaults to false. */
  immediate?: boolean;
}

/** Creates a framework-free polling subscriber with automatic ID deduplication and cleanup. */
export function createPollingSubscriber(options: PollingSubscriberOptions): ChatSubscriber {
  const intervalMs = Math.max(1000, options.intervalMs ?? 4000);
  return ({ push }) => {
    const seen = new Set<string>();
    const controller = new AbortController();
    let timer: ReturnType<typeof setInterval> | null = null;
    let running = false;

    const tick = async () => {
      if (running || controller.signal.aborted) return;
      running = true;
      try {
        const list = await options.poll(controller.signal);
        if (controller.signal.aborted || !Array.isArray(list)) return;
        for (const msg of list) {
          if (!msg?.content) continue;
          const key = msg.id || `${msg.sender || "agent"}:${msg.createdAt || ""}:${msg.content}`;
          if (seen.has(key)) continue;
          seen.add(key);
          push(msg);
        }
      } catch {
        // Ignore transient network errors and retry on next interval.
      } finally {
        running = false;
      }
    };

    if (options.immediate) void tick();
    timer = setInterval(() => void tick(), intervalMs);

    return () => {
      controller.abort();
      if (timer !== null) clearInterval(timer);
    };
  };
}
