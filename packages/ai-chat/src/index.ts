export {
  createPollingSubscriber,
  readSSEStream,
  resolveChatMode,
  sanitizeSources,
  sendChatMessage,
  validateEndpoint,
} from "./client.js";
export type { PollingSubscriberOptions, SendMessageParams } from "./client.js";
export { isSafeMarkdownHref, parseMarkdownBlocks, renderMarkdownToFragment } from "./markdown.js";
export type { MarkdownBlock } from "./markdown.js";
export {
  BrowserChatStorage,
  CompositeChatStorage,
  RemoteRetentionBridge,
  createChatStorage,
} from "./storage.js";
export { createChat, ensureChatElement, resolveErrorMessage } from "./widget.js";
export type {
  ChatErrorMessages,
  ChatFeedbackEvent,
  ChatFeedbackValue,
  ChatIncomingMessage,
  ChatInstance,
  ChatLayout,
  ChatMode,
  ChatModeCapabilities,
  ChatOptions,
  ChatPosition,
  ChatQuickAction,
  ChatResponse,
  ChatRetentionOptions,
  ChatSender,
  ChatSource,
  ChatStorageAdapter,
  ChatStorageMode,
  ChatSubscribeContext,
  ChatSubscriber,
  ChatTransport,
  ChatTransportParams,
  ChatTurn,
  ChatUsage,
  ChatVariant,
  ResolvedChatSelection,
} from "./types.js";
export { legacyChatResponse } from "./legacy.js";
