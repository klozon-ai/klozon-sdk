import { sendChatMessage, validateEndpoint } from "./client.js";
import { WIDGET_STYLE } from "./styles.js";
import type { ChatInstance, ChatMode, ChatOptions, ChatResponse } from "./types.js";

const REGISTRY_KEY = "__klozonChatInstances";
const TAG_NAME = "klozon-chat";

interface InternalController {
  instance: ChatInstance;
  target: HTMLElement;
}

function getRegistry(): Map<HTMLElement, InternalController> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[REGISTRY_KEY] instanceof Map)) {
    g[REGISTRY_KEY] = new Map<HTMLElement, InternalController>();
  }
  return g[REGISTRY_KEY] as Map<HTMLElement, InternalController>;
}

/** Lazily defines the <klozon-chat> custom element only inside a browser DOM. */
export function ensureChatElement(): boolean {
  if (typeof globalThis.customElements === "undefined" || typeof globalThis.HTMLElement === "undefined") {
    return false;
  }
  if (globalThis.customElements.get(TAG_NAME)) {
    return true;
  }

  class KlozonChatElement extends globalThis.HTMLElement {
    private _instance: ChatInstance | null = null;

    connectedCallback(): void {
      if (this._instance || this.dataset.managed === "true") return;
      const questionsRaw = this.getAttribute("questions");
      let questions: string[] = [];
      if (questionsRaw) {
        try {
          const parsed = JSON.parse(questionsRaw);
          if (Array.isArray(parsed)) questions = parsed.map(String);
        } catch {
          // Ignore malformed attribute JSON.
        }
      }
      const modeAttr = this.getAttribute("mode");
      const mode: ChatMode = modeAttr === "support" ? "support" : "basic";
      this._instance = mountIntoElement(this, {
        endpoint: this.getAttribute("endpoint") || "/api/v1/ai/chat",
        mode,
        workflow: this.getAttribute("workflow") || undefined,
        lang: this.getAttribute("lang") || this.lang || "zh",
        brand: this.getAttribute("brand") || "Klozon",
        logo: this.getAttribute("logo") || undefined,
        greeting: this.getAttribute("greeting") || undefined,
        description: this.getAttribute("description") || undefined,
        questions,
        theme: (this.getAttribute("theme") as ChatOptions["theme"]) || undefined,
      });
    }

    disconnectedCallback(): void {
      if (this._instance && this.dataset.managed !== "true") {
        this._instance.destroy();
        this._instance = null;
      }
    }
  }

  globalThis.customElements.define(TAG_NAME, KlozonChatElement);
  return true;
}

function mountIntoElement(host: HTMLElement, options: ChatOptions): ChatInstance {
  const lang = (options.lang || "zh").toLowerCase().startsWith("zh") ? "zh" : "en";
  const t = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const brand = options.brand || "Klozon";
  const mode: ChatMode = options.mode === "support" ? "support" : "basic";
  const baseOrigin = typeof globalThis.location === "object" ? globalThis.location.origin : undefined;
  const endpoint = validateEndpoint(options.endpoint || "/api/v1/ai/chat", options.allowCrossOrigin, baseOrigin);

  if (options.theme && options.theme !== "auto") {
    host.setAttribute("theme", options.theme);
  }

  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  const label = t("问 ", "Ask ") + brand;
  root.innerHTML = `<style>${WIDGET_STYLE}</style>
    <button class="launch" part="launcher" type="button" aria-expanded="false" aria-controls="panel">${label}</button>
    <section role="dialog" id="panel" part="panel" hidden aria-labelledby="title">
      <header part="header">
        <strong id="title"></strong>
        <button class="reset" type="button" aria-label="${t("新对话", "New conversation")}">+</button>
        <button class="close" type="button" aria-label="${t("收起", "Minimize")}">&times;</button>
      </header>
      <main part="messages">
        <div class="intro"><h2></h2><p></p></div>
        <div class="suggestions"></div>
        <div class="thread" role="log" aria-live="polite"></div>
      </main>
      <form part="composer">
        <textarea rows="1" maxlength="2000" aria-label="${t("输入消息", "Type a message")}" placeholder="${t("输入消息…", "Type a message…")}"></textarea>
        <button class="send" type="submit" aria-label="${t("发送", "Send")}">&uarr;</button>
      </form>
      <footer>${t("AI 回答仅供参考，请勿输入敏感信息", "Check AI answers. Avoid sharing private information.")}</footer>
    </section>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $<HTMLElement>("section");
  const launcher = $<HTMLButtonElement>(".launch");
  const closeBtn = $<HTMLButtonElement>(".close");
  const resetBtn = $<HTMLButtonElement>(".reset");
  const form = $<HTMLFormElement>("form");
  const input = $<HTMLTextAreaElement>("textarea");
  const sendBtn = $<HTMLButtonElement>(".send");
  const thread = $<HTMLElement>(".thread");
  const intro = $<HTMLElement>(".intro");
  const suggestions = $<HTMLElement>(".suggestions");
  const main = $<HTMLElement>("main");

  $("#title").textContent = `${brand} ${t("助手", "Assistant")}`;
  $(".intro h2").textContent = options.greeting || t("你好，有什么可以帮你？", "Hi, how can I help?");
  $(".intro p").textContent =
    options.description ||
    t("我可以帮你查找站内资料并附上出处。", "I can search published site sources and link references.");

  let pending: AbortController | null = null;
  let history: string[] = [];
  let focusBefore: Element | null = null;
  let destroyed = false;

  const setOpen = (open: boolean) => {
    if (destroyed) return;
    if (open && panel.hidden && typeof document !== "undefined") {
      focusBefore = document.activeElement;
    }
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      input.focus?.({ preventScroll: true });
    } else if (focusBefore && "focus" in focusBefore && typeof (focusBefore as HTMLElement).focus === "function") {
      (focusBefore as HTMLElement).focus({ preventScroll: true });
    }
  };

  const send = async (rawMessage: string): Promise<ChatResponse | null> => {
    const message = rawMessage.trim();
    if (destroyed || !message || pending) return null;
    const controller = new AbortController();
    pending = controller;
    sendBtn.disabled = false;
    sendBtn.textContent = "■";
    intro.hidden = true;
    suggestions.hidden = true;

    const userDiv = document.createElement("div");
    userDiv.className = "user";
    userDiv.textContent = message;
    thread.appendChild(userDiv);

    const article = document.createElement("article");
    const author = document.createElement("strong");
    author.textContent = brand;
    const answerEl = document.createElement("p");
    answerEl.textContent = t("正在查找资料…", "Searching sources…");
    const linksEl = document.createElement("div");
    linksEl.className = "links";
    article.append(author, answerEl, linksEl);
    thread.appendChild(article);
    main.scrollTop = main.scrollHeight;

    let text = "";
    try {
      const res = await sendChatMessage({
        endpoint,
        allowCrossOrigin: options.allowCrossOrigin,
        workflow: options.workflow,
        message,
        lang,
        previous: history.join("\n").slice(-2000) || undefined,
        signal: controller.signal,
        fetch: options.fetch,
        onSources: (sources) => {
          if (destroyed) return;
          linksEl.replaceChildren();
          for (const src of sources) {
            if (!src.href) continue;
            const a = document.createElement("a");
            a.href = src.href;
            a.target = "_blank";
            a.rel = "noopener";
            a.textContent = src.name || src.title || src.href;
            linksEl.appendChild(a);
          }
        },
        onDelta: (chunk) => {
          if (destroyed) return;
          text += chunk;
          answerEl.textContent = text;
          main.scrollTop = main.scrollHeight;
        },
      });
      if (destroyed) return null;
      history = [...history, `Q: ${message}\nA: ${res.answer}`].slice(-4);
      return res;
    } catch (err) {
      if (destroyed) return null;
      const code = controller.signal.aborted
        ? "ABORTED"
        : err instanceof Error
          ? err.message
          : "UNAVAILABLE";
      answerEl.textContent =
        code === "ABORTED"
          ? t("已停止生成", "Generation stopped")
          : code === "429"
            ? t("请求过多，请稍后再试。", "Busy, please try again later.")
            : t("回复中断，请重试。", "Reply interrupted. Please retry.");
      options.onError?.(code);
      return null;
    } finally {
      if (pending === controller) pending = null;
      if (!destroyed) {
        sendBtn.textContent = "↑";
      }
    }
  };

  for (const q of options.questions || []) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "suggest";
    chip.textContent = q;
    chip.addEventListener("click", () => {
      setOpen(true);
      void send(q);
    });
    suggestions.appendChild(chip);
  }

  const onKeyDown = (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Escape" && !panel.hidden) {
      setOpen(false);
    }
  };

  launcher.addEventListener("click", () => setOpen(panel.hidden as boolean));
  closeBtn.addEventListener("click", () => setOpen(false));
  resetBtn.addEventListener("click", () => {
    pending?.abort();
    history = [];
    thread.replaceChildren();
    intro.hidden = false;
    suggestions.hidden = false;
    input.value = "";
  });
  sendBtn.addEventListener("click", (e) => {
    if (pending) {
      e.preventDefault();
      pending.abort();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value;
    input.value = "";
    void send(val);
  });
  root.addEventListener("keydown", onKeyDown);

  const instance: ChatInstance = {
    id: `chat_${Math.random().toString(36).slice(2, 10)}`,
    mode,
    endpoint,
    element: host,
    open(prompt?: string) {
      setOpen(true);
      if (prompt) void send(prompt);
    },
    close() {
      setOpen(false);
    },
    send,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      pending?.abort();
      pending = null;
      root.removeEventListener("keydown", onKeyDown);
      history = [];
      const reg = getRegistry();
      for (const [k, entry] of reg.entries()) {
        if (entry.instance === instance) {
          reg.delete(k);
        }
      }
      if (host.dataset.managed === "true") {
        host.remove();
      }
    },
  };

  return instance;
}

/**
 * Mounts or reuses a single <klozon-chat> instance on the target container.
 * Safe to import in SSR environments; calling createChat() requires a DOM.
 */
export function createChat(options: ChatOptions = {}): ChatInstance {
  if (typeof document === "undefined") {
    throw new Error("createChat() requires a browser DOM environment");
  }
  ensureChatElement();
  const target = options.target || document.body;
  const reg = getRegistry();
  const existing = reg.get(target);
  if (existing) {
    const requestedEndpoint = options.endpoint || "/api/v1/ai/chat";
    const requestedMode: ChatMode = options.mode === "support" ? "support" : "basic";
    if (existing.instance.endpoint !== requestedEndpoint || existing.instance.mode !== requestedMode) {
      console.warn("[klozon/ai-chat] Instance already mounted on target with different config; keeping existing instance.");
    }
    return existing.instance;
  }

  const host = (target.querySelector<HTMLElement>(TAG_NAME) || document.createElement(TAG_NAME)) as HTMLElement;
  host.dataset.managed = "true";
  if (!host.parentElement) {
    target.appendChild(host);
  }
  const instance = mountIntoElement(host, options);
  reg.set(target, { instance, target });
  return instance;
}
