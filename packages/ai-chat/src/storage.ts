import { sanitizeSources, validateEndpoint } from "./client.js";
import type {
  ChatRetentionOptions,
  ChatStorageAdapter,
  ChatStorageMode,
  ChatTurn,
} from "./types.js";

const DEFAULT_MAX_TURNS = 20;

function getWebStorage(mode: "local" | "session"): Storage | null {
  try {
    const store = mode === "session" ? globalThis.sessionStorage : globalThis.localStorage;
    if (!store) return null;
    const probe = "__klozon_probe__";
    store.setItem(probe, "1");
    store.removeItem(probe);
    return store;
  } catch {
    return null;
  }
}

function sanitizeTurn(raw: unknown): ChatTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.prompt !== "string" || typeof r.reply !== "string") {
    return null;
  }
  return {
    id: r.id,
    prompt: r.prompt,
    reply: r.reply,
    sender: r.sender === "agent" || r.sender === "system" || r.sender === "ai" ? r.sender : undefined,
    author: typeof r.author === "string" ? r.author : undefined,
    sources: sanitizeSources(r.sources),
    receiptId: typeof r.receiptId === "string" ? r.receiptId : undefined,
    feedback: r.feedback === "up" || r.feedback === "down" ? r.feedback : undefined,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
  };
}

/** Local-first browser storage adapter backed by localStorage or sessionStorage. */
export class BrowserChatStorage implements ChatStorageAdapter {
  private readonly mode: "local" | "session";
  private readonly key: string;
  private readonly maxTurns: number;

  constructor(key: string, mode: "local" | "session" = "local", maxTurns = DEFAULT_MAX_TURNS) {
    this.key = key;
    this.mode = mode;
    this.maxTurns = Math.max(1, maxTurns);
  }

  load(): ChatTurn[] {
    const store = getWebStorage(this.mode);
    if (!store) return [];
    try {
      const raw = store.getItem(this.key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(sanitizeTurn)
        .filter((item): item is ChatTurn => item !== null)
        .slice(-this.maxTurns);
    } catch {
      return [];
    }
  }

  save(turns: ChatTurn[]): void {
    const store = getWebStorage(this.mode);
    if (!store) return;
    try {
      store.setItem(this.key, JSON.stringify(turns.slice(-this.maxTurns)));
    } catch {
      // Ignore quota exceeded or privacy-mode storage errors.
    }
  }

  clear(): void {
    const store = getWebStorage(this.mode);
    if (!store) return;
    try {
      store.removeItem(this.key);
    } catch {
      // Ignore storage errors.
    }
  }
}

/** Optional remote database retention bridge (off unless explicitly enabled). */
export class RemoteRetentionBridge {
  private readonly endpoint: string;
  private readonly sessionKey: string;
  private readonly headers: Record<string, string>;
  private readonly fetchImpl: typeof globalThis.fetch;
  private sessionId: string | null;

  constructor(
    options: ChatRetentionOptions,
    storageKey: string,
    allowCrossOrigin?: boolean,
    fetchImpl?: typeof globalThis.fetch,
  ) {
    const baseOrigin = typeof globalThis.location === "object" ? globalThis.location.origin : undefined;
    this.endpoint = validateEndpoint(options.endpoint || "/api/v1/support/session", allowCrossOrigin, baseOrigin);
    this.sessionKey = `${storageKey}:sid`;
    this.headers = options.headers || {};
    this.fetchImpl = fetchImpl || globalThis.fetch;
    this.sessionId = options.sessionId || this.readSessionId();
  }

  private readSessionId(): string | null {
    const store = getWebStorage("local");
    return store?.getItem(this.sessionKey) || null;
  }

  private writeSessionId(id: string | null): void {
    this.sessionId = id;
    const store = getWebStorage("local");
    if (!store) return;
    try {
      if (id) store.setItem(this.sessionKey, id);
      else store.removeItem(this.sessionKey);
    } catch {
      // Ignore storage errors.
    }
  }

  private async post(action: string, payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    if (typeof this.fetchImpl !== "function") return null;
    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...this.headers,
        },
        body: JSON.stringify({ action, ...payload }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as Record<string, unknown>;
      return (body.ok === true && body.data && typeof body.data === "object"
        ? (body.data as Record<string, unknown>)
        : body);
    } catch {
      return null;
    }
  }

  async ensureSession(): Promise<string | null> {
    if (this.sessionId) return this.sessionId;
    const data = await this.post("sessionOpen", {});
    const id = typeof data?.session_id === "string"
      ? data.session_id
      : typeof data?.id === "string"
        ? data.id
        : null;
    if (id) this.writeSessionId(id);
    return id;
  }

  async loadHistory(): Promise<ChatTurn[]> {
    if (!this.sessionId) return [];
    const data = await this.post("sessionHistory", { session_id: this.sessionId });
    const rows = Array.isArray(data?.turns) ? data.turns : Array.isArray(data?.messages) ? data.messages : [];
    return rows.map(sanitizeTurn).filter((item): item is ChatTurn => item !== null);
  }

  async recordTurn(turn: ChatTurn): Promise<void> {
    const sid = await this.ensureSession();
    if (!sid) return;
    await this.post("messageRecord", {
      session_id: sid,
      turn_id: turn.id,
      prompt: turn.prompt,
      reply: turn.reply,
      receipt_id: turn.receiptId,
      sources: turn.sources,
      status: "completed",
    });
  }

  async clearSession(): Promise<void> {
    // Only drop the client-side session pointer; admin purge in ai-support requires review.
    this.writeSessionId(null);
  }
}

/** Coordinates local-first persistence with optional database retention. */
export class CompositeChatStorage implements ChatStorageAdapter {
  private readonly local: ChatStorageAdapter | null;
  private readonly remote: RemoteRetentionBridge | null;

  constructor(local: ChatStorageAdapter | null, remote: RemoteRetentionBridge | null) {
    this.local = local;
    this.remote = remote;
  }

  async load(): Promise<ChatTurn[]> {
    const localTurns = this.local ? await this.local.load() : [];
    if (localTurns.length > 0 || !this.remote) {
      return localTurns;
    }
    const remoteTurns = await this.remote.loadHistory();
    if (remoteTurns.length > 0 && this.local) {
      await this.local.save(remoteTurns);
    }
    return remoteTurns;
  }

  async save(turns: ChatTurn[]): Promise<void> {
    if (this.local) await this.local.save(turns);
  }

  async recordTurn(turn: ChatTurn): Promise<void> {
    if (this.remote) {
      await this.remote.recordTurn(turn);
    }
  }

  async clear(): Promise<void> {
    if (this.local) await this.local.clear();
    if (this.remote) await this.remote.clearSession();
  }
}

export function createChatStorage(params: {
  storage?: ChatStorageMode | ChatStorageAdapter;
  storageKey: string;
  maxStoredTurns?: number;
  retention?: ChatRetentionOptions;
  allowCrossOrigin?: boolean;
  fetch?: typeof globalThis.fetch;
}): ChatStorageAdapter {
  const { storage = "local", storageKey, maxStoredTurns = DEFAULT_MAX_TURNS, retention } = params;

  const localAdapter: ChatStorageAdapter | null =
    typeof storage === "object" && storage !== null
      ? storage
      : storage === "none"
        ? null
        : new BrowserChatStorage(storageKey, storage, maxStoredTurns);

  const remoteBridge = retention?.enabled
    ? new RemoteRetentionBridge(retention, storageKey, params.allowCrossOrigin, params.fetch)
    : null;

  return new CompositeChatStorage(localAdapter, remoteBridge);
}
