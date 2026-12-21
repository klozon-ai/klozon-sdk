# @klozon-ai/ai-chat

Dependency-free AI chat widget and protocol client for Klozon. Ships from a single source as:

- **ESM + TypeScript declarations** (`import { createChat } from "@klozon-ai/ai-chat"`): zero DOM side effects on import, safe for SSR.
- **Standalone classic IIFE script** (`ai-chat.min.js`): drop-in `<script defer src="/assets/ai-chat.min.js" data-endpoint="/api/v1/ai/chat"></script>` with auto-mount and `window.KlozonChat.ready`.
- **Legacy transitional entry** (`klozon-chat.js`): registers `<klozon-chat>` custom element only.

Supports CSS custom properties (`--chat-accent`, `--chat-bg`, `--chat-text`, `--chat-radius`, etc.) and Shadow Parts (`::part(header)`, `::part(launcher)`, `::part(panel)`, `::part(messages)`, `::part(composer)`).
