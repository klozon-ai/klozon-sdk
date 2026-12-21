import { createChat, ensureChatElement } from "./widget.js";
import type { ChatInstance, ChatMode, ChatOptions } from "./types.js";

interface KlozonChatGlobal {
  createChat: typeof createChat;
  ready: Promise<ChatInstance>;
  instance?: ChatInstance;
}

function optionsFromScript(script: HTMLScriptElement | null): ChatOptions {
  if (!script) return {};
  const data = script.dataset;
  let questions: string[] | undefined;
  if (data.questions) {
    try {
      const parsed = JSON.parse(data.questions);
      if (Array.isArray(parsed)) questions = parsed.map(String);
    } catch {
      // Ignore malformed data-questions JSON.
    }
  }
  const mode: ChatMode = data.mode === "support" ? "support" : "basic";
  return {
    endpoint: data.endpoint || "/api/v1/ai/chat",
    mode,
    workflow: data.workflow || undefined,
    lang: data.lang || document.documentElement.lang || "zh",
    brand: data.brand || undefined,
    logo: data.logo || undefined,
    greeting: data.greeting || undefined,
    description: data.description || undefined,
    questions,
    theme: (data.theme as ChatOptions["theme"]) || undefined,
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
