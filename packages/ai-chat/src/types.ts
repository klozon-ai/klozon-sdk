export type ChatMode = "basic" | "support";
export type ChatPosition = "bottom-right" | "bottom-left";
export type ChatStorageMode = "local" | "session" | "none";
export type ChatVariant = "default" | "soft" | "branded";
export type ChatLayout = "floating" | "inline";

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

export type ChatFeedbackValue = "up" | "down";
export type ChatSender = "ai" | "agent" | "system";

export interface ChatFeedbackEvent {
  turnId: string;
  receiptId?: string;
  value: ChatFeedbackValue;
  /** Mapped 1..5 score compatible with ai-support feedbackSubmit (5 for up, 1 for down). */
  rating: 5 | 1;
}

export interface ChatIncomingMessage {
  id?: string;
  sender?: ChatSender;
  author?: string;
  content: string;
  sources?: ChatSource[];
  receiptId?: string;
  createdAt?: number;
}

export interface ChatSubscribeContext {
  /** Push an incoming message from a human agent, AI worker, or system notice into the thread. */
  push: (message: ChatIncomingMessage) => void;
  /** Update the online indicator dot in the header. */
  setOnline: (online: boolean) => void;
  /** Update the header subtitle/status line (e.g. "Human agent joined"). */
  setSubtitle: (text: string) => void;
}

export type ChatSubscriber = (ctx: ChatSubscribeContext) => (() => void) | void;

export interface ChatTurn {
  id: string;
  /** Empty string for server-pushed agent/system messages without a user prompt. */
  prompt: string;
  reply: string;
  sender?: ChatSender;
  author?: string;
  sources: ChatSource[];
  receiptId?: string;
  feedback?: ChatFeedbackValue;
  failed?: boolean;
  createdAt: number;
}

export interface ChatStorageAdapter {
  load(): Promise<ChatTurn[]> | ChatTurn[];
  save(turns: ChatTurn[]): Promise<void> | void;
  clear(): Promise<void> | void;
  recordTurn?(turn: ChatTurn): Promise<void> | void;
}

export interface ChatRetentionOptions {
  /** Explicitly opt in to database session retention (off by default). */
  enabled: boolean;
  /** Same-origin proxy endpoint handling sessionOpen / messageRecord / sessionHistory / sessionPurge. */
  endpoint?: string;
  /** Optional stable session identifier; auto-generated and stored locally when omitted. */
  sessionId?: string;
  /** Optional extra headers sent to the retention proxy. */
  headers?: Record<string, string>;
}

export type ChatErrorMessages =
  | Partial<Record<string, string>>
  | ((code: string, lang: "zh" | "en") => string);

export interface ChatTransportParams {
  endpoint: string;
  allowCrossOrigin?: boolean;
  workflow?: string;
  message: string;
  lang: "zh" | "en";
  previous?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  signal: AbortSignal;
  fetch?: typeof globalThis.fetch;
  onStatus?: (status: string) => void;
  onSources?: (sources: ChatSource[]) => void;
  onDelta?: (chunk: string) => void;
}

export type ChatTransport = (params: ChatTransportParams) => Promise<ChatResponse>;

export interface ChatQuickAction {
  id: string;
  label: string;
  /** Prompt sent directly when clicked, or custom handler via onClick. */
  prompt?: string;
  onClick?: (instance: ChatInstance) => void;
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
  /** Optional subtitle shown under the header title (e.g. "Usually replies in seconds"). */
  subtitle?: string;
  /** Show an online indicator dot in the header. */
  online?: boolean;
  logo?: string;
  /** Custom launcher button label (defaults to "问 {brand}" / "Ask {brand}"). */
  launcherLabel?: string;
  /** Optional unread badge shown on the floating launcher (number or short text). */
  badge?: string | number;
  greeting?: string;
  description?: string;
  placeholder?: string;
  footer?: string;
  questions?: string[];
  theme?: "light" | "dark" | "auto";
  /** Visual style preset: "default", "soft", or "branded" (colored header). */
  variant?: ChatVariant;
  /** Layout mode: "floating" (widget) or "inline" (fills container). */
  layout?: ChatLayout;
  /** Widget corner position when layout="floating". Defaults to "bottom-right". */
  position?: ChatPosition;
  /** Allow toggling wide/expanded panel view on desktop. Defaults to true. */
  expandable?: boolean;
  /** Show HH:mm timestamps on messages. Defaults to false. */
  showTimestamp?: boolean;
  /** Inline CSS variable overrides (e.g. { "--chat-accent": "#0f766e" }). */
  cssVars?: Record<string, string>;
  /** Optional extra CSS injected into the component Shadow DOM for deep style customization. */
  customCSS?: string;
  /** Local-first persistence: "local" (default), "session", "none", or a custom adapter. */
  storage?: ChatStorageMode | ChatStorageAdapter;
  /** Custom storage key for local/session persistence. */
  storageKey?: string;
  /** Max completed turns retained locally. Defaults to 20. */
  maxStoredTurns?: number;
  /** Optional database retention bridge (disabled by default). */
  retention?: ChatRetentionOptions;
  /** Optional quick action chips rendered above the composer. */
  actions?: ChatQuickAction[];
  /** Allow editing previous user prompts inline. Defaults to true. */
  allowEdit?: boolean;
  /** Show thumbs up/down feedback buttons on assistant replies (auto-enabled if onFeedback is set). */
  feedback?: boolean;
  /** Callback invoked when a user rates an assistant reply. */
  onFeedback?: (event: ChatFeedbackEvent) => Promise<void> | void;
  /** Mount container element; defaults to document.body. */
  target?: HTMLElement;
  /** Custom fetch implementation (useful for tests or proxied environments). */
  fetch?: typeof globalThis.fetch;
  /** Optional extra headers sent to the chat endpoint. */
  headers?: Record<string, string>;
  /** Fetch credentials mode for the chat endpoint (defaults to "omit"). */
  credentials?: RequestCredentials;
  /** Custom send transport overriding the default sendChatMessage client. */
  transport?: ChatTransport;
  /** Optional real-time subscriber (WebSocket / SSE / polling) for server-pushed agent replies. */
  subscribe?: ChatSubscriber;
  /** Custom localized error text map (keyed by code or "default") or resolver function. */
  errorMessages?: ChatErrorMessages;
  /** Optional lifecycle callbacks. */
  onSend?: (prompt: string) => void;
  onReply?: (turn: ChatTurn) => void;
  onReset?: () => void;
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
  /** Push a server/agent/system message into the conversation thread. */
  pushMessage(message: ChatIncomingMessage): ChatTurn;
  getHistory(): ChatTurn[];
  clearHistory(): Promise<void>;
  setTheme(theme: "light" | "dark" | "auto"): void;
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
