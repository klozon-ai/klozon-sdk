import { sendChatMessage, validateEndpoint } from "./client.js";
import { renderMarkdownToFragment } from "./markdown.js";
import { createChatStorage } from "./storage.js";
import { WIDGET_STYLE } from "./styles.js";
import type {
  ChatErrorMessages,
  ChatFeedbackEvent,
  ChatFeedbackValue,
  ChatIncomingMessage,
  ChatInstance,
  ChatLayout,
  ChatMode,
  ChatOptions,
  ChatPosition,
  ChatResponse,
  ChatStorageMode,
  ChatTurn,
  ChatVariant,
} from "./types.js";

const REGISTRY_KEY = "__klozonChatInstances";
const TAG_NAME = "klozon-chat";
const SVG_NS = "http://www.w3.org/2000/svg";

const ICONS = {
  chat: "M4 4h16v13H9l-5 4zM8 9h8m-8 4h5",
  chevronDown: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  send: "M12 20V4m-7 7 7-7 7 7",
  stop: "M6 6h12v12H6z",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  edit: "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z",
  retry: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5",
  expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  collapse: "M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7",
  thumbUp: "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
  thumbDown: "M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
} as const;

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function createTypingIndicator(doc: Document, label: string): HTMLElement {
  const wrap = doc.createElement("div");
  wrap.className = "typing";
  const dots = doc.createElement("span");
  dots.className = "dots";
  dots.append(doc.createElement("i"), doc.createElement("i"), doc.createElement("i"));
  const text = doc.createElement("span");
  text.textContent = label;
  wrap.append(dots, text);
  return wrap;
}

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

function createIcon(doc: Document, pathData: string, size = 16): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", pathData);
  svg.appendChild(path);
  return svg;
}

function buildPreviousContext(turns: ChatTurn[]): string | undefined {
  const entries = turns
    .filter((item) => item.reply && item.sender !== "system")
    .slice(-4)
    .map((item) => (item.prompt ? `Q: ${item.prompt}\nA: ${item.reply}` : `A: ${item.reply}`));
  return entries.join("\n").slice(-2000) || undefined;
}

function applyHostCustomization(host: HTMLElement, options: ChatOptions): void {
  if (options.theme && options.theme !== "auto") {
    host.setAttribute("theme", options.theme);
  } else {
    host.removeAttribute("theme");
  }
  if (options.variant && options.variant !== "default") {
    host.setAttribute("variant", options.variant);
  } else {
    host.removeAttribute("variant");
  }
  if (options.layout === "inline") {
    host.setAttribute("layout", "inline");
  } else {
    host.removeAttribute("layout");
  }
  if (options.position === "bottom-left") {
    host.setAttribute("position", "bottom-left");
  } else {
    host.removeAttribute("position");
  }
  if (options.cssVars) {
    for (const [key, value] of Object.entries(options.cssVars)) {
      if (key.startsWith("--")) {
        host.style.setProperty(key, value);
      }
    }
  }
}

function parseJsonAttr<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

/** Resolve localized user-facing error text with optional custom overrides. */
export function resolveErrorMessage(
  code: string,
  lang: "zh" | "en",
  custom?: ChatErrorMessages,
): string {
  if (typeof custom === "function") {
    const resolved = custom(code, lang);
    if (resolved) return resolved;
  } else if (custom && typeof custom === "object") {
    if (typeof custom[code] === "string" && custom[code]) return custom[code]!;
    if (typeof custom.default === "string" && custom.default) return custom.default;
  }
  if (code === "ABORTED") {
    return lang === "zh" ? "已停止生成" : "Generation stopped";
  }
  if (code === "429") {
    return lang === "zh" ? "请求过多，请稍后再试。" : "Busy, please try again later.";
  }
  return lang === "zh" ? "回复中断，请重试。" : "Reply interrupted. Please retry.";
}

function optionsFromElement(el: HTMLElement): ChatOptions {
  const questionsRaw = parseJsonAttr<unknown>(el.getAttribute("questions"));
  const questions = Array.isArray(questionsRaw) ? questionsRaw.map(String) : [];
  const cssVars = parseJsonAttr<Record<string, string>>(el.getAttribute("css-vars"));
  const headers = parseJsonAttr<Record<string, string>>(el.getAttribute("headers"));
  const errorMessages = parseJsonAttr<Record<string, string>>(el.getAttribute("error-messages"));
  const mode: ChatMode = el.getAttribute("mode") === "support" ? "support" : "basic";
  const storageAttr = el.getAttribute("storage");
  const storage: ChatStorageMode | undefined =
    storageAttr === "none" || storageAttr === "session" || storageAttr === "local" ? storageAttr : undefined;
  const retentionEnabled = el.getAttribute("retention") === "true" || el.hasAttribute("retention-endpoint");
  const positionAttr = el.getAttribute("position");
  const position: ChatPosition | undefined = positionAttr === "bottom-left" ? "bottom-left" : undefined;
  const variantAttr = el.getAttribute("variant");
  const variant: ChatVariant | undefined =
    variantAttr === "soft" || variantAttr === "branded" || variantAttr === "default" ? variantAttr : undefined;
  const layoutAttr = el.getAttribute("layout");
  const layout: ChatLayout | undefined = layoutAttr === "inline" ? "inline" : undefined;
  const credentialsAttr = el.getAttribute("credentials");
  const credentials: RequestCredentials | undefined =
    credentialsAttr === "include" || credentialsAttr === "same-origin" || credentialsAttr === "omit"
      ? credentialsAttr
      : undefined;

  return {
    endpoint: el.getAttribute("endpoint") || "/api/v1/ai/chat",
    allowCrossOrigin: el.getAttribute("allow-cross-origin") === "true",
    mode,
    workflow: el.getAttribute("workflow") || undefined,
    lang: el.getAttribute("lang") || el.lang || "zh",
    brand: el.getAttribute("brand") || "Klozon",
    subtitle: el.getAttribute("subtitle") || undefined,
    online: el.getAttribute("online") === "true",
    logo: el.getAttribute("logo") || undefined,
    launcherLabel: el.getAttribute("launcher-label") || undefined,
    badge: el.getAttribute("badge") || undefined,
    greeting: el.getAttribute("greeting") || undefined,
    description: el.getAttribute("description") || undefined,
    placeholder: el.getAttribute("placeholder") || undefined,
    footer: el.getAttribute("footer") || undefined,
    questions,
    theme: (el.getAttribute("theme") as ChatOptions["theme"]) || undefined,
    variant,
    layout,
    position,
    expandable: el.getAttribute("expandable") !== "false",
    showTimestamp: el.getAttribute("show-timestamp") === "true",
    cssVars,
    customCSS: el.getAttribute("custom-css") || undefined,
    headers,
    credentials,
    errorMessages,
    storage,
    storageKey: el.getAttribute("storage-key") || undefined,
    allowEdit: el.getAttribute("allow-edit") !== "false",
    feedback: el.getAttribute("feedback") === "true",
    retention: retentionEnabled
      ? {
          enabled: true,
          endpoint: el.getAttribute("retention-endpoint") || undefined,
          sessionId: el.getAttribute("session-id") || undefined,
        }
      : undefined,
  };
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

    get chat(): ChatInstance | null {
      return this._instance;
    }

    connectedCallback(): void {
      if (this._instance || this.dataset.managed === "true") return;
      this._instance = mountIntoElement(this, optionsFromElement(this));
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
  const doc = host.ownerDocument;
  const lang = (options.lang || "zh").toLowerCase().startsWith("zh") ? "zh" : "en";
  const t = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const brand = options.brand || "Klozon";
  const mode: ChatMode = options.mode === "support" ? "support" : "basic";
  const isInline = options.layout === "inline";
  const expandable = !isInline && options.expandable !== false;
  const showTimestamp = Boolean(options.showTimestamp);
  const allowEdit = options.allowEdit !== false;
  const feedbackEnabled = Boolean(options.feedback || options.onFeedback);
  const codeCopyLabel = t("复制", "Copy");
  const baseOrigin = typeof globalThis.location === "object" ? globalThis.location.origin : undefined;
  const endpoint = validateEndpoint(options.endpoint || "/api/v1/ai/chat", options.allowCrossOrigin, baseOrigin);

  const emitEvent = <T>(name: string, detail?: T) => {
    if (typeof CustomEvent === "function") {
      host.dispatchEvent(new CustomEvent(`klozon:${name}`, { detail, bubbles: true, composed: true }));
    }
  };

  applyHostCustomization(host, options);

  const storageKey = options.storageKey || `klozon-chat:${mode}:${endpoint}:${lang}`;
  const storage = createChatStorage({
    storage: options.storage,
    storageKey,
    maxStoredTurns: options.maxStoredTurns,
    retention: options.retention,
    allowCrossOrigin: options.allowCrossOrigin,
    fetch: options.fetch,
  });

  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  const label = options.launcherLabel || (t("问 ", "Ask ") + brand);
  root.innerHTML = `<style>${WIDGET_STYLE}</style>
    <div class="launcher-wrap">
      <slot name="launcher">
        <button class="launch" part="launcher" type="button" aria-expanded="false" aria-controls="panel"></button>
      </slot>
      <span class="badge" part="badge" hidden></span>
    </div>
    <section role="dialog" id="panel" part="panel" ${isInline ? "" : "hidden"} aria-labelledby="title">
      <slot name="header">
        <header part="header">
          <div class="logo" part="logo" hidden></div>
          <div class="title-wrap">
            <slot name="header-title">
              <div class="title-row">
                <strong id="title"></strong>
                <span class="online-dot" part="online-dot" hidden></span>
              </div>
              <span class="subtitle" part="subtitle" hidden></span>
            </slot>
          </div>
          <div class="header-tools">
            <slot name="header-actions"></slot>
            <button class="expand" type="button" hidden title="${t("展开", "Expand")}" aria-label="${t("展开", "Expand")}"></button>
            <button class="reset" type="button" title="${t("新对话", "New conversation")}" aria-label="${t("新对话", "New conversation")}"></button>
            <button class="close" type="button" ${isInline ? "hidden" : ""} title="${t("收起", "Minimize")}" aria-label="${t("收起", "Minimize")}"></button>
          </div>
        </header>
      </slot>
      <div class="slot-banner" part="banner"><slot name="banner"></slot></div>
      <main part="messages">
        <div class="intro"><slot name="intro"><h2></h2><p></p></slot></div>
        <div class="suggestions"><slot name="suggestions"></slot></div>
        <div class="thread" role="log" aria-live="polite"></div>
      </main>
      <div class="slot-toolbar" part="toolbar"><slot name="toolbar"></slot></div>
      <nav class="quick-bar" part="quick-actions" aria-label="${t("快捷操作", "Quick actions")}"></nav>
      <div class="composer-wrap" part="composer">
        <div class="composer-extra"><slot name="composer-extra"></slot></div>
        <form>
          <div class="composer-prefix"><slot name="composer-prefix"></slot></div>
          <textarea rows="1" maxlength="2000" aria-label="${t("输入消息", "Type a message")}" placeholder="${options.placeholder || t("输入消息…", "Type a message…")}"></textarea>
          <button class="send" part="send" type="submit" aria-label="${t("发送", "Send")}"></button>
        </form>
      </div>
      <footer part="footer"><slot name="footer"><span class="footer-default"></span></slot></footer>
    </section>`;

  if (options.customCSS) {
    const customStyle = doc.createElement("style");
    customStyle.dataset.custom = "true";
    customStyle.textContent = options.customCSS;
    root.appendChild(customStyle);
  }

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $<HTMLElement>("section");
  const launcherWrap = $<HTMLElement>(".launcher-wrap");
  const launcher = $<HTMLButtonElement>(".launch");
  const badgeEl = $<HTMLElement>(".badge");
  const logoWrap = $<HTMLElement>(".logo");
  const onlineDot = $<HTMLElement>(".online-dot");
  const subtitleEl = $<HTMLElement>(".subtitle");
  const expandBtn = $<HTMLButtonElement>(".expand");
  const closeBtn = $<HTMLButtonElement>(".close");
  const resetBtn = $<HTMLButtonElement>(".reset");
  const quickBar = $<HTMLElement>(".quick-bar");
  const form = $<HTMLFormElement>("form");
  const input = $<HTMLTextAreaElement>("textarea");
  const sendBtn = $<HTMLButtonElement>(".send");
  const thread = $<HTMLElement>(".thread");
  const intro = $<HTMLElement>(".intro");
  const suggestions = $<HTMLElement>(".suggestions");
  const main = $<HTMLElement>("main");

  $("#title").textContent = `${brand} ${t("助手", "Assistant")}`;
  if (options.online) onlineDot.hidden = false;
  if (options.subtitle) {
    subtitleEl.textContent = options.subtitle;
    subtitleEl.hidden = false;
  }
  if (options.badge !== undefined && String(options.badge) !== "") {
    badgeEl.textContent = String(options.badge);
    badgeEl.hidden = false;
  }
  $(".intro h2").textContent = options.greeting || t("你好，有什么可以帮你？", "Hi, how can I help?");
  $(".intro p").textContent =
    options.description ||
    t("我可以帮你查找站内资料并附上出处。", "I can search published site sources and link references.");
  $(".footer-default").textContent =
    options.footer || t("AI 回答仅供参考，请勿输入敏感信息", "Check AI answers. Avoid sharing private information.");

  if (options.logo) {
    const img = doc.createElement("img");
    img.src = options.logo;
    img.alt = "";
    logoWrap.appendChild(img);
    logoWrap.hidden = false;
  }

  let expanded = false;
  const renderExpandButton = () => {
    expandBtn.replaceChildren(createIcon(doc, expanded ? ICONS.collapse : ICONS.expand, 16));
    const tip = expanded ? t("还原宽度", "Restore size") : t("展开宽屏", "Expand panel");
    expandBtn.title = tip;
    expandBtn.setAttribute("aria-label", tip);
  };
  if (expandable) {
    expandBtn.hidden = false;
    renderExpandButton();
  }

  resetBtn.appendChild(createIcon(doc, ICONS.plus, 18));
  closeBtn.appendChild(createIcon(doc, ICONS.close, 18));

  const renderLauncher = (open: boolean) => {
    launcher.replaceChildren();
    launcher.appendChild(createIcon(doc, open ? ICONS.chevronDown : ICONS.chat, 20));
    if (!open) {
      const span = doc.createElement("span");
      span.textContent = label;
      launcher.appendChild(span);
    }
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? t("收起", "Minimize") : label);
  };

  const renderSendButton = (busy: boolean) => {
    sendBtn.replaceChildren(createIcon(doc, busy ? ICONS.stop : ICONS.send, 18));
    sendBtn.setAttribute("aria-label", busy ? t("停止生成", "Stop generating") : t("发送", "Send"));
  };

  renderLauncher(false);
  renderSendButton(false);

  let pending: AbortController | null = null;
  let turns: ChatTurn[] = [];
  let unreadCount = 0;
  let unsubscribe: (() => void) | null = null;
  let focusBefore: Element | null = null;
  let destroyed = false;

  const syncEmptyState = () => {
    const hasTurns = turns.length > 0;
    intro.hidden = hasTurns;
    suggestions.hidden = hasTurns;
  };

  const scrollToBottom = () => {
    if (main.scrollHeight - main.scrollTop - main.clientHeight < 140) {
      main.scrollTop = main.scrollHeight;
    }
  };

  const resizeInput = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(106, input.scrollHeight)}px`;
  };

  const copyToClipboard = async (text: string, labelEl: HTMLElement) => {
    try {
      await navigator.clipboard.writeText(text);
      const prev = labelEl.textContent;
      labelEl.textContent = t("已复制", "Copied");
      setTimeout(() => {
        if (!destroyed) labelEl.textContent = prev;
      }, 1600);
    } catch {
      // Ignore clipboard denial in restricted contexts.
    }
  };

  const createActionButton = (iconPath: string, text: string, onClick: () => void) => {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "action-btn";
    const span = doc.createElement("span");
    span.textContent = text;
    btn.append(createIcon(doc, iconPath, 14), span);
    btn.addEventListener("click", onClick);
    return { btn, span };
  };

  const renderSources = (container: HTMLElement, sources: ChatTurn["sources"]) => {
    container.replaceChildren();
    sources.forEach((src, index) => {
      if (!src.href) return;
      const a = doc.createElement("a");
      a.href = src.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      const idx = doc.createElement("span");
      idx.className = "link-idx";
      idx.textContent = String(index + 1);
      const labelEl = doc.createElement("span");
      labelEl.textContent = src.name || src.title || src.href;
      a.append(idx, labelEl);
      container.appendChild(a);
    });
  };

  const renderMetaBar = (container: HTMLElement, turn: ChatTurn, isLast: boolean) => {
    container.replaceChildren();
    const copyExport = () => {
      const links = turn.sources
        .filter((s) => Boolean(s.href))
        .map((s) => `${s.name || s.title || s.href} ${s.href}`)
        .join("\n");
      return links ? `${turn.reply}\n${links}` : turn.reply;
    };

    if (!turn.failed) {
      const copyBtn = createActionButton(ICONS.copy, t("复制", "Copy"), () => {
        void copyToClipboard(copyExport(), copyBtn.span);
      });
      container.appendChild(copyBtn.btn);
    }

    if ((isLast || turn.failed) && turn.prompt) {
      const retryBtn = createActionButton(ICONS.retry, t("重试", "Retry"), () => {
        if (pending) return;
        const idx = turns.findIndex((item) => item.id === turn.id);
        const prior = idx >= 0 ? turns.slice(0, idx) : turns;
        void runTurn(turn.prompt, prior);
      });
      container.appendChild(retryBtn.btn);
    }

    if (feedbackEnabled && !turn.failed) {
      const handleFeedback = (value: ChatFeedbackValue, upBtn: HTMLButtonElement, downBtn: HTMLButtonElement) => {
        turn.feedback = value;
        upBtn.setAttribute("aria-pressed", String(value === "up"));
        downBtn.setAttribute("aria-pressed", String(value === "down"));
        void storage.save(turns);
        const detail: ChatFeedbackEvent = {
          turnId: turn.id,
          receiptId: turn.receiptId,
          value,
          rating: value === "up" ? 5 : 1,
        };
        void options.onFeedback?.(detail);
        emitEvent("feedback", detail);
      };

      const upBtn = doc.createElement("button");
      upBtn.type = "button";
      upBtn.className = "action-btn";
      upBtn.setAttribute("aria-label", t("有帮助", "Helpful"));
      upBtn.setAttribute("aria-pressed", String(turn.feedback === "up"));
      upBtn.appendChild(createIcon(doc, ICONS.thumbUp, 14));

      const downBtn = doc.createElement("button");
      downBtn.type = "button";
      downBtn.className = "action-btn";
      downBtn.setAttribute("aria-label", t("没有帮助", "Not helpful"));
      downBtn.setAttribute("aria-pressed", String(turn.feedback === "down"));
      downBtn.appendChild(createIcon(doc, ICONS.thumbDown, 14));

      upBtn.addEventListener("click", () => handleFeedback("up", upBtn, downBtn));
      downBtn.addEventListener("click", () => handleFeedback("down", upBtn, downBtn));
      container.append(upBtn, downBtn);
    }

    if (turn.receiptId) {
      const details = doc.createElement("details");
      const summary = doc.createElement("summary");
      summary.textContent = mode === "support" ? t("工作流编号", "Workflow ID") : t("请求编号", "Request ID");
      const small = doc.createElement("small");
      small.className = "receipt-id";
      small.textContent = turn.receiptId;
      details.append(summary, small);
      container.appendChild(details);
    }
  };

  const createTurnDom = (turn: ChatTurn, streaming: boolean, isLast: boolean) => {
    const wrap = doc.createElement("div");
    wrap.className = "turn";
    wrap.dataset.turnId = turn.id;

    if (turn.sender === "system") {
      const notice = doc.createElement("div");
      notice.className = "system-notice";
      notice.setAttribute("part", "message-system");
      notice.textContent = turn.reply;
      wrap.appendChild(notice);
      return { wrap, mdEl: notice, linksEl: doc.createElement("div"), metaBar: doc.createElement("div") };
    }

    const promptWrap = doc.createElement("div");
    promptWrap.className = "prompt-wrap";

    const renderPromptDisplay = () => {
      promptWrap.replaceChildren();
      if (!turn.prompt) {
        promptWrap.hidden = true;
        return;
      }
      promptWrap.hidden = false;
      const userDiv = doc.createElement("div");
      userDiv.className = "user";
      userDiv.setAttribute("part", "message-user");
      userDiv.textContent = turn.prompt;

      const promptActions = doc.createElement("div");
      promptActions.className = "prompt-actions";
      promptActions.setAttribute("part", "prompt-actions");

      const copyBtn = createActionButton(ICONS.copy, t("复制", "Copy"), () => {
        void copyToClipboard(turn.prompt, copyBtn.span);
      });
      promptActions.appendChild(copyBtn.btn);

      if (allowEdit) {
        const editBtn = createActionButton(ICONS.edit, t("编辑", "Edit"), () => {
          if (pending) return;
          renderPromptEditor();
        });
        promptActions.appendChild(editBtn.btn);
      }

      promptWrap.append(userDiv, promptActions);
    };

    const renderPromptEditor = () => {
      promptWrap.replaceChildren();
      const box = doc.createElement("div");
      box.className = "edit-box";
      const area = doc.createElement("textarea");
      area.value = turn.prompt;
      area.maxLength = 2000;
      area.setAttribute("aria-label", t("编辑提问", "Edit message"));

      const controls = doc.createElement("div");
      controls.className = "edit-controls";

      const cancelBtn = doc.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn-ghost";
      cancelBtn.textContent = t("取消", "Cancel");
      cancelBtn.addEventListener("click", renderPromptDisplay);

      const submitBtn = doc.createElement("button");
      submitBtn.type = "button";
      submitBtn.className = "btn-primary";
      submitBtn.textContent = t("发送", "Send");

      const commitEdit = () => {
        const nextText = area.value.trim();
        if (!nextText || pending) return;
        const idx = turns.findIndex((item) => item.id === turn.id);
        const priorTurns = idx >= 0 ? turns.slice(0, idx) : turns;
        void runTurn(nextText, priorTurns);
      };

      submitBtn.addEventListener("click", commitEdit);
      area.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          renderPromptDisplay();
        } else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          commitEdit();
        }
      });

      controls.append(cancelBtn, submitBtn);
      box.append(area, controls);
      promptWrap.appendChild(box);
      area.focus();
    };

    renderPromptDisplay();

    const article = doc.createElement("article");
    article.setAttribute("part", turn.sender === "agent" ? "message-agent" : "message-assistant");
    const authorRow = doc.createElement("div");
    authorRow.className = "author-row";
    const author = doc.createElement("strong");
    author.className = "author";
    author.textContent =
      turn.author || (turn.sender === "agent" ? t("人工客服", "Support agent") : brand);
    authorRow.appendChild(author);
    if (turn.sender === "agent") {
      const tag = doc.createElement("span");
      tag.className = "sender-tag";
      tag.textContent = t("人工", "Agent");
      authorRow.appendChild(tag);
    }
    if (showTimestamp) {
      const timeEl = doc.createElement("span");
      timeEl.className = "timestamp";
      timeEl.textContent = formatTime(turn.createdAt);
      authorRow.appendChild(timeEl);
    }

    const mdEl = doc.createElement("div");
    mdEl.className = "md";
    mdEl.setAttribute("part", "markdown");
    if (streaming && !turn.reply) {
      mdEl.appendChild(createTypingIndicator(doc, t("正在思考…", "Thinking…")));
    } else {
      mdEl.appendChild(renderMarkdownToFragment(doc, turn.reply, streaming, codeCopyLabel, turn.sources));
    }

    const linksEl = doc.createElement("div");
    linksEl.className = "links";
    renderSources(linksEl, turn.sources);

    const metaBar = doc.createElement("div");
    metaBar.className = "meta-bar";
    metaBar.setAttribute("part", "actions");
    if (!streaming && turn.reply) {
      renderMetaBar(metaBar, turn, isLast);
    }

    article.append(authorRow, mdEl, linksEl, metaBar);
    wrap.append(promptWrap, article);
    return { wrap, mdEl, linksEl, metaBar };
  };

  const renderAllTurns = () => {
    thread.replaceChildren();
    turns.forEach((turn, idx) => {
      thread.appendChild(createTurnDom(turn, false, idx === turns.length - 1).wrap);
    });
    syncEmptyState();
    scrollToBottom();
  };

  const setOpen = (open: boolean) => {
    if (destroyed || isInline) return;
    const changed = Boolean(panel.hidden) === open;
    if (open && panel.hidden && typeof document !== "undefined") {
      focusBefore = document.activeElement;
    }
    panel.hidden = !open;
    renderLauncher(open);
    if (open) {
      unreadCount = 0;
      badgeEl.hidden = true;
      scrollToBottom();
      input.focus?.({ preventScroll: true });
    } else if (focusBefore && "focus" in focusBefore && typeof (focusBefore as HTMLElement).focus === "function") {
      (focusBefore as HTMLElement).focus({ preventScroll: true });
    }
    if (changed) emitEvent(open ? "open" : "close");
  };

  const runTurn = async (rawMessage: string, baseTurns?: ChatTurn[]): Promise<ChatResponse | null> => {
    const message = rawMessage.trim();
    if (destroyed || !message || pending) return null;

    if (baseTurns) {
      turns = [...baseTurns];
      renderAllTurns();
      void storage.save(turns);
    }

    const previous = buildPreviousContext(turns);
    const controller = new AbortController();
    pending = controller;
    renderSendButton(true);
    options.onSend?.(message);
    emitEvent("send", { prompt: message });

    const draftTurn: ChatTurn = {
      id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: message,
      reply: "",
      sources: [],
      createdAt: Date.now(),
    };

    intro.hidden = true;
    suggestions.hidden = true;
    const dom = createTurnDom(draftTurn, true, true);
    thread.appendChild(dom.wrap);
    main.scrollTop = main.scrollHeight;

    let streamed = "";
    try {
      const transport = options.transport ?? sendChatMessage;
      const res = await transport({
        endpoint,
        allowCrossOrigin: options.allowCrossOrigin,
        workflow: options.workflow,
        message,
        lang,
        previous,
        headers: options.headers,
        credentials: options.credentials,
        signal: controller.signal,
        fetch: options.fetch,
        onSources: (sources) => {
          if (destroyed) return;
          draftTurn.sources = sources;
          renderSources(dom.linksEl, sources);
          if (streamed) {
            dom.mdEl.replaceChildren(renderMarkdownToFragment(doc, streamed, true, codeCopyLabel, sources));
          }
        },
        onDelta: (chunk) => {
          if (destroyed) return;
          streamed += chunk;
          draftTurn.reply = streamed;
          dom.mdEl.replaceChildren(renderMarkdownToFragment(doc, streamed, true, codeCopyLabel, draftTurn.sources));
          scrollToBottom();
        },
      });
      if (destroyed) return null;

      draftTurn.reply = res.answer;
      draftTurn.sources = res.sources;
      draftTurn.receiptId = res.id;
      turns = [...turns, draftTurn];
      renderAllTurns();

      await storage.save(turns);
      void storage.recordTurn?.(draftTurn);
      options.onReply?.(draftTurn);
      emitEvent("reply", draftTurn);
      return res;
    } catch (err) {
      if (destroyed) return null;
      const code = controller.signal.aborted
        ? "ABORTED"
        : err instanceof Error
          ? err.message
          : "UNAVAILABLE";
      const note = resolveErrorMessage(code, lang, options.errorMessages);
      const finalText = streamed ? `${streamed}\n\n${note}` : note;
      draftTurn.reply = finalText;
      draftTurn.failed = true;
      dom.mdEl.replaceChildren(renderMarkdownToFragment(doc, finalText, false, codeCopyLabel, draftTurn.sources));
      renderMetaBar(dom.metaBar, draftTurn, true);
      options.onError?.(code);
      emitEvent("error", { code, message: note });
      return null;
    } finally {
      if (pending === controller) pending = null;
      if (!destroyed) renderSendButton(false);
    }
  };

  for (const q of options.questions || []) {
    const chip = doc.createElement("button");
    chip.type = "button";
    chip.className = "suggest";
    const span = doc.createElement("span");
    span.textContent = q;
    chip.append(span, createIcon(doc, ICONS.arrow, 15));
    chip.addEventListener("click", () => {
      setOpen(true);
      void runTurn(q);
    });
    suggestions.appendChild(chip);
  }

  const pushMessage = (incoming: ChatIncomingMessage): ChatTurn => {
    const turn: ChatTurn = {
      id: incoming.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: "",
      reply: incoming.content,
      sender: incoming.sender || "agent",
      author: incoming.author,
      sources: incoming.sources || [],
      receiptId: incoming.receiptId,
      createdAt: incoming.createdAt ?? Date.now(),
    };
    if (destroyed) return turn;
    turns = [...turns, turn];
    renderAllTurns();
    void storage.save(turns);
    if (!isInline && panel.hidden && turn.sender !== "system") {
      unreadCount += 1;
      badgeEl.textContent = String(unreadCount);
      badgeEl.hidden = false;
    }
    emitEvent("message", turn);
    return turn;
  };

  const clearHistory = async () => {
    pending?.abort();
    turns = [];
    renderAllTurns();
    input.value = "";
    resizeInput();
    await storage.clear();
    options.onReset?.();
    emitEvent("reset");
  };

  const instance: ChatInstance = {
    id: `chat_${Math.random().toString(36).slice(2, 10)}`,
    mode,
    endpoint,
    element: host,
    open(prompt?: string) {
      setOpen(true);
      if (prompt) void runTurn(prompt);
    },
    close() {
      setOpen(false);
    },
    send(message: string) {
      return runTurn(message);
    },
    pushMessage,
    getHistory() {
      return turns.map((item) => ({ ...item, sources: [...item.sources] }));
    },
    clearHistory,
    setTheme(theme) {
      if (theme === "auto") host.removeAttribute("theme");
      else host.setAttribute("theme", theme);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      pending?.abort();
      pending = null;
      unsubscribe?.();
      unsubscribe = null;
      root.removeEventListener("keydown", onKeyDown);
      turns = [];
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

  for (const action of options.actions || []) {
    const chip = doc.createElement("button");
    chip.type = "button";
    chip.className = "quick-chip";
    chip.textContent = action.label;
    chip.addEventListener("click", () => {
      if (action.onClick) {
        action.onClick(instance);
      } else if (action.prompt) {
        void runTurn(action.prompt);
      }
    });
    quickBar.appendChild(chip);
  }

  const onKeyDown = (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Escape" && !panel.hidden) {
      setOpen(false);
    }
  };

  launcherWrap.addEventListener("click", () => setOpen(Boolean(panel.hidden)));
  expandBtn.addEventListener("click", () => {
    expanded = !expanded;
    panel.dataset.expanded = String(expanded);
    renderExpandButton();
  });
  closeBtn.addEventListener("click", () => setOpen(false));
  resetBtn.addEventListener("click", () => void clearHistory());
  sendBtn.addEventListener("click", (e) => {
    if (pending) {
      e.preventDefault();
      pending.abort();
    }
  });
  input.addEventListener("input", resizeInput);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      const val = input.value;
      if (!pending && val.trim()) {
        input.value = "";
        resizeInput();
        void runTurn(val);
      }
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value;
    if (!pending && val.trim()) {
      input.value = "";
      resizeInput();
      void runTurn(val);
    }
  });
  root.addEventListener("keydown", onKeyDown);

  // Local-first hydration: load cached turns immediately without blocking mount.
  void Promise.resolve(storage.load()).then((loaded) => {
    if (!destroyed && turns.length === 0 && loaded.length > 0) {
      turns = loaded;
      renderAllTurns();
    }
  });

  // Connect optional real-time subscriber (WebSocket / SSE / polling for human agent replies).
  if (options.subscribe) {
    const cleanup = options.subscribe({
      push: (msg) => {
        pushMessage(msg);
      },
      setOnline: (online) => {
        if (!destroyed) onlineDot.hidden = !online;
      },
      setSubtitle: (text) => {
        if (destroyed) return;
        subtitleEl.textContent = text;
        subtitleEl.hidden = !text;
      },
    });
    if (typeof cleanup === "function") unsubscribe = cleanup;
  }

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
