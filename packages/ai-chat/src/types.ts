export type ChatMode = "basic" | "support";

export interface ChatSource {
  id?: string;
  type?: string;
  slug?: string;
  name?: string;
  title?: string;
  href?: string;
}

export interface ChatUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ChatResponse {
  id: string;
  done: boolean;
  answer: string;
  sources: ChatSource[];
  usage?: ChatUsage;
}

export interface ChatOptions {
  /** Target API endpoint. Defaults to same-origin "/api/v1/ai/chat". */
  endpoint?: string;
  /** Explicitly allow cross-origin endpoint (disabled by default for safety). */
  allowCrossOrigin?: boolean;
  /** Explicit chat mode: "basic" or "support". */
  mode?: ChatMode;
  /** Workflow name when calling "/api/v1/workflows/stream". */
  workflow?: string;
  /** Display language ("zh" | "en"). */
  lang?: string;
  brand?: string;
  logo?: string;
  greeting?: string;
  description?: string;
  questions?: string[];
  theme?: "light" | "dark" | "auto";
  /** Mount container element; defaults to document.body. */
  target?: HTMLElement;
  /** Custom fetch implementation (useful for tests or proxied environments). */
  fetch?: typeof globalThis.fetch;
  /** Optional lifecycle error callback (sanitized message only). */
  onError?: (code: string) => void;
}

export interface ChatInstance {
  readonly id: string;
  readonly mode: ChatMode;
  readonly endpoint: string;
  readonly element: HTMLElement | null;
  open(prompt?: string): void;
  close(): void;
  send(message: string): Promise<ChatResponse | null>;
  destroy(): void;
}

export interface ChatModeCapabilities {
  aiChat?: boolean;
  aiSupport?: boolean;
  aiChatDisabled?: boolean;
  preferredMode?: ChatMode;
  supportEndpoint?: string;
  basicEndpoint?: string;
}

export interface ResolvedChatSelection {
  enabled: boolean;
  mode?: ChatMode;
  endpoint?: string;
  reason?: string;
}
