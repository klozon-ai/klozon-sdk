import { createChat, ensureChatElement } from "./widget.js";
import type {
  ChatInstance,
  ChatLayout,
  ChatMode,
  ChatOptions,
  ChatPosition,
  ChatStorageMode,
  ChatVariant,
} from "./types.js";

interface KlozonChatGlobal {
  createChat: typeof createChat;
  ready: Promise<ChatInstance>;
  instance?: ChatInstance;
}

function parseJson<T>(raw: string | undefined): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function optionsFromScript(script: HTMLScriptElement | null): ChatOptions {
  if (!script) return {};
  const data = script.dataset;
  const parsedQuestions = parseJson<unknown>(data.questions);
  const questions = Array.isArray(parsedQuestions) ? parsedQuestions.map(String) : undefined;
  const cssVars = parseJson<Record<string, string>>(data.cssVars);
  const headers = parseJson<Record<string, string>>(data.headers);
  const errorMessages = parseJson<Record<string, string>>(data.errorMessages);
  const mode: ChatMode = data.mode === "support" ? "support" : "basic";
  const storage: ChatStorageMode | undefined =
    data.storage === "none" || data.storage === "session" || data.storage === "local" ? data.storage : undefined;
  const position: ChatPosition | undefined = data.position === "bottom-left" ? "bottom-left" : undefined;
  const variant: ChatVariant | undefined =
    data.variant === "soft" || data.variant === "branded" || data.variant === "default" ? data.variant : undefined;
  const layout: ChatLayout | undefined = data.layout === "inline" ? "inline" : undefined;
  const credentials: RequestCredentials | undefined =
    data.credentials === "include" || data.credentials === "same-origin" || data.credentials === "omit"
      ? data.credentials
      : undefined;
  const retentionEnabled = data.retention === "true" || Boolean(data.retentionEndpoint);

  return {
    endpoint: data.endpoint || "/api/v1/ai/chat",
    allowCrossOrigin: data.allowCrossOrigin === "true",
    mode,
    workflow: data.workflow || undefined,
    lang: data.lang || document.documentElement.lang || "zh",
    brand: data.brand || undefined,
    subtitle: data.subtitle || undefined,
    online: data.online === "true",
    logo: data.logo || undefined,
    launcherLabel: data.launcherLabel || undefined,
    badge: data.badge || undefined,
    greeting: data.greeting || undefined,
    description: data.description || undefined,
    placeholder: data.placeholder || undefined,
    footer: data.footer || undefined,
    questions,
    theme: (data.theme as ChatOptions["theme"]) || undefined,
    variant,
    layout,
    position,
    expandable: data.expandable !== "false",
    showTimestamp: data.showTimestamp === "true",
    cssVars,
    customCSS: data.customCss || undefined,
    headers,
    credentials,
    errorMessages,
    storage,
    storageKey: data.storageKey || undefined,
    allowEdit: data.allowEdit !== "false",
    feedback: data.feedback === "true",
    retention: retentionEnabled
      ? {
          enabled: true,
          endpoint: data.retentionEndpoint || undefined,
          sessionId: data.sessionId || undefined,
        }
      : undefined,
  };
}

function bootstrap(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  ensureChatElement();
  const script = document.currentScript as HTMLScriptElement | null;
  const options = optionsFromScript(script);

  const w = window as unknown as { KlozonChat?: KlozonChatGlobal };
  if (w.KlozonChat?.instance) {
    return;
  }

  let resolveReady!: (inst: ChatInstance) => void;
  const ready = new Promise<ChatInstance>((resolve) => {
    resolveReady = resolve;
  });

  w.KlozonChat = {
    createChat,
    ready,
  };

  const mount = () => {
    const inst = createChat(options);
    if (w.KlozonChat) w.KlozonChat.instance = inst;
    resolveReady(inst);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
}

bootstrap();
