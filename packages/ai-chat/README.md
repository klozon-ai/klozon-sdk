# @klozon-ai/ai-chat

Dependency-free AI chat widget and protocol client for Klozon. Ships from a single source as:

- **ESM + TypeScript declarations** (`import { createChat } from "@klozon-ai/ai-chat"`): zero DOM side effects on import, safe for SSR.
- **Standalone classic IIFE script** (`ai-chat.min.js`): drop-in `<script defer src="/assets/ai-chat.min.js" data-endpoint="/api/v1/ai/chat"></script>` with auto-mount and `window.KlozonChat.ready`.
- **Legacy transitional entry** (`klozon-chat.js`): registers `<klozon-chat>` custom element only.

Supports CSS custom properties (`--chat-accent`, `--chat-bg`, `--chat-text`, `--chat-radius`, etc.) and Shadow Parts (`::part(header)`, `::part(launcher)`, `::part(panel)`, `::part(messages)`, `::part(composer)`).

## Migrating the 2.1 widget

Use the registration-only entry for existing `<klozon-chat>` markup and set its endpoint explicitly. For a pinned older script, mount a same-origin server adapter at its old URL. Call `legacyChatResponse(upstream, false)` for a public answer or pass `true` for a reviewed workflow stream. It translates titles into legacy source names and forwards only sources, text and completion IDs. Do not forward browser headers, private history or business actions to basic chat. See the optional adapter in klozon-modules/examples/basic-chat.
