# @klozon-ai/ai-chat

Framework-free, zero-dependency Klozon AI customer support widget and protocol client. Ships as both ESM (`import`) and standalone CDN scripts (`ai-chat.min.js` / `klozon-chat.js`) powered by a Shadow DOM `<klozon-chat>` Web Component.

## Features

- **Streaming Markdown**: Safe DOM-based Markdown rendering (headings, lists, tables, fenced code blocks with unclosed-stream tolerance, blockquotes, links) without `innerHTML`.
- **Local-First History + Optional DB Retention**: Persists conversation turns locally by default (`localStorage`), with an opt-in `retention` switch to sync with Klozon's `ai-support` backend (`sessionOpen` / `messageRecord` / `sessionHistory` / `sessionPurge`).
- **Prompt Copy & Inline Edit**: Hovering a user bubble reveals Copy and Edit actions to revise and resend with accurate context.
- **Customizable Styling**: Theme (`light` / `dark` / `auto`), corner position (`bottom-right` / `bottom-left`), CSS custom properties (`--chat-*`), inline `cssVars`, and `::part(...)` hooks.

## Usage

### 1. CDN Script (any website)

```html
<script
  src="https://cdn.example.com/ai-chat.min.js"
  data-endpoint="/api/v1/ai/chat"
  data-brand="Acme"
  data-logo="/logo.svg"
  data-lang="zh"
  data-theme="auto"
  data-position="bottom-right"
  data-storage="local"
  data-retention="false"
  data-css-vars='{"--chat-accent":"#0f766e","--chat-radius":"16px"}'
  defer
></script>
```

### 2. ESM Import

```ts
import { createChat } from "@klozon-ai/ai-chat";

const chat = createChat({
  endpoint: "/api/v1/ai/chat",
  brand: "Acme",
  logo: "/logo.svg",
  storage: "local", // "local" | "session" | "none" | custom ChatStorageAdapter
  headers: { "X-Tenant": "acme" },
  credentials: "same-origin",
  errorMessages: {
    "429": "请求过于频繁，请稍后再试",
    default: "服务开小差了，请稍后重试",
  },
  // transport: (params) => customSend(params), // connect any non-Klozon AI/KB backend
  // subscribe: createPollingSubscriber({ poll: ... }), // or WebSocket/SSE for live human agent replies
  retention: {
    enabled: false, // toggle true to sync with ai-support database proxy
    endpoint: "/api/v1/support/session",
  },
  cssVars: {
    "--chat-accent": "#0f766e",
  },
});
```

### 3. Declarative Web Component with `<slot>` Extensions

```html
<script type="module" src="https://cdn.example.com/klozon-chat.js"></script>
<klozon-chat
  endpoint="/api/v1/ai/chat"
  brand="Acme"
  storage="local"
  feedback="true"
  theme="auto"
>
  <div slot="toolbar"><!-- Custom mode buttons --></div>
  <div slot="composer-extra"><!-- Custom lead / form fields --></div>
</klozon-chat>
```

Available named slots (all optional with built-in fallbacks):
`launcher`, `header`, `header-title`, `header-actions`, `banner`, `intro`, `suggestions`, `toolbar`, `composer-extra`, `composer-prefix`, `footer`.

Style presets & layouts:
- `variant`: `"default"` | `"soft"` | `"branded"` (accent-colored header & user bubbles)
- `layout`: `"floating"` (corner widget) | `"inline"` (fills host container)
- `theme`: `"light"` | `"dark"` | `"auto"`, `expandable`, `online`, `subtitle`, `badge`, `showTimestamp`, `customCSS`

Dispatched DOM events (bubbling & composed): `klozon:open`, `klozon:close`, `klozon:send`, `klozon:reply`, `klozon:error`, `klozon:feedback`, `klozon:reset`.

## CSS Variables & Parts

Customize via CSS variables on `klozon-chat` or `cssVars`:

- `--chat-accent`, `--chat-accent-dark`, `--chat-bg`, `--chat-text`, `--chat-muted`, `--chat-border`, `--chat-surface`, `--chat-user-bg`, `--chat-user-color`, `--chat-header-bg`, `--chat-header-color`, `--chat-radius`, `--chat-width`, `--chat-height`, `--chat-offset-x`, `--chat-offset-y`, `--chat-font`, `--chat-font-mono`, `--chat-shadow`, `--chat-z-index`

Exposed `::part(...)` targets: `launcher`, `panel`, `header`, `logo`, `messages`, `message-user`, `message-assistant`, `markdown`, `prompt-actions`, `actions`, `quick-actions`, `composer`, `send`, `footer`.

### Stream completion

Treat a reply as complete only after nonempty text and a final done event with an ID. If sources includes an ID it must match. SSE comments keep the connection alive. A partial answer is unsafe to execute. Never automatically replay a billed request.
