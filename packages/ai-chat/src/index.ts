export {
  readSSEStream,
  resolveChatMode,
  sanitizeSources,
  sendChatMessage,
  validateEndpoint,
} from "./client.js";
export type { SendMessageParams } from "./client.js";
export { createChat, ensureChatElement } from "./widget.js";
export type {
  ChatInstance,
  ChatMode,
  ChatModeCapabilities,
  ChatOptions,
  ChatResponse,
  ChatSource,
  ChatUsage,
  ResolvedChatSelection,
} from "./types.js";
export { legacyChatResponse } from "./legacy.js";
