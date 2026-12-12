# Klozon SDK

Klozon SDK 是一组面向 TypeScript 前端项目的客户端库，帮助网站读取 Klozon 内容 API、提交表单，并生成 SEO/GEO 所需的数据。仓库采用 pnpm monorepo，包含框架无关的核心 SDK、框架适配器和站点创建工具。

## 包一览

| 包 | 用途 |
| --- | --- |
| [`@klozon/sdk`](packages/sdk/README.md) | 核心 API 客户端、媒体 URL 解析、JSON-LD、sitemap 和 `llms.txt` 生成器 |
| `@klozon/next` | Next.js App Router 客户端、缓存标签和 Metadata 辅助方法 |
| `@klozon/nuxt` | Nuxt 客户端、`useAsyncData` composables 和 Nitro 缓存选项 |
| [`@klozon/astro`](packages/astro/README.md) | Astro integration、客户端工厂和 `SeoHead.astro` |
| `@klozon/svelte` | SvelteKit 客户端工厂和 `load` 事件适配 |
| `@klozon/create-site` | 从 starter 创建前端站点项目的命令行工具 |

## 环境要求

- Node.js 20 或更高版本；Astro 和站点创建工具要求 Node.js 20.19 或更高版本。
- 使用对应框架适配器时，还需安装项目使用的框架。适配器的 peer dependency 版本见各包的 `package.json`。

## 安装

安装核心 SDK：

```sh
npm install @klozon/sdk
```

选择性安装框架适配器（适配器会依赖 `@klozon/sdk`）：

```sh
npm install @klozon/next next
# 或
npm install @klozon/nuxt nuxt
# 或
npm install @klozon/astro astro
# 或
npm install @klozon/svelte @sveltejs/kit
```

## 快速开始

创建客户端时传入 Klozon API 的基础 URL。`site` 用于指定默认站点；请求也可以单独覆盖它。

```ts
import { createKlozonClient } from "@klozon/sdk";

type ContentSchema = {
  product: {
    slug: string;
    title: string;
    price: number;
  };
};

const klozon = createKlozonClient<ContentSchema>({
  baseUrl: process.env.KLOZON_BASE_URL!,
  site: process.env.KLOZON_SITE,
});

const response = await klozon.list("product", {
  page: 1,
  pageSize: 12,
  sort: "-published_at",
  fields: ["slug", "title", "price"],
});

if (response.ok) {
  console.log(response.data);
  console.log(response.meta?.pagination);
}
```

`baseUrl` 是 API 的 origin，不要在结尾附加 `/api/v1`。不要将管理端凭据放入浏览器端代码；SDK 面向公开内容 API。

### 客户端方法

- `list(type, options)`：分页列出内容，支持 `fields`、`include`、`filter` 和 `sort`。
- `get(type, slug, options)`：按 slug 获取一条内容。
- `singleton(type, options)`：获取单例内容，例如站点配置。
- `search(query, options)`：搜索内容，可通过 `types` 限定类型。
- `getAiContext(options)`：获取 AI 内容上下文。
- `intake(type, payload, options)`：向 intake API 提交数据。
- `mediaUrl(key)`：将媒体 key 解析为完整 URL。

请求返回 `ApiResponse<T>`，包含 `ok`、`data`、`error`，分页响应还可能包含 `meta.pagination`。网络错误或 API 错误会抛出 `KlozonClientError`；读取类请求可通过 `fallback` 设置降级数据。更多配置项（`timeoutMs`、`headers`、自定义 `fetch`、`requestInitFactory` 和 `onError`）见 [`KlozonClientConfig`](packages/sdk/src/client.ts)。

## 框架适配器

### Next.js

`createNextKlozonClient` 会为请求添加 Next.js fetch 缓存配置和按 API 路径派生的缓存 tags；`buildNextMetadata` 可生成 App Router 兼容的 metadata 对象。

```ts
import { createNextKlozonClient, buildNextMetadata } from "@klozon/next";

export const klozon = createNextKlozonClient({
  baseUrl: process.env.KLOZON_BASE_URL!,
  site: process.env.KLOZON_SITE,
  revalidate: 60,
});

export const metadata = buildNextMetadata({
  title: "产品目录",
  description: "浏览我们的产品",
});
```

### Nuxt

```ts
import {
  createNuxtKlozonClient,
  createKlozonNuxtComposables,
} from "@klozon/nuxt";

const client = createNuxtKlozonClient({
  baseUrl: useRuntimeConfig().public.klozonBaseUrl,
  site: useRuntimeConfig().public.klozonSite,
});
const { useKlozonList } = createKlozonNuxtComposables(client);
const products = await useKlozonList("product", { page: 1, pageSize: 12 });
```

### Astro

```ts
// astro.config.mjs
import { defineConfig } from "astro/config";
import { klozon } from "@klozon/astro";

export default defineConfig({
  integrations: [
    klozon({
      baseUrl: process.env.KLOZON_BASE_URL,
      site: process.env.KLOZON_SITE,
      mediaBaseUrl: process.env.KLOZON_MEDIA_BASE_URL,
    }),
  ],
});
```

`@klozon/astro/SeoHead.astro` 可用于输出页面标题、description、canonical 和 JSON-LD：

```astro
---
import SeoHead from "@klozon/astro/SeoHead.astro";
---

<SeoHead
  title="产品目录"
  description="浏览我们的产品"
  canonical="https://example.com/products"
/>
```

### SvelteKit

在 `load` 函数中传入 SvelteKit 的 `event`，适配器会将 `event.fetch` 交给 SDK：

```ts
// src/routes/products/+page.server.ts
import { fromSvelteLoadEvent } from "@klozon/svelte";

export async function load(event) {
  const klozon = fromSvelteLoadEvent(event, {
    baseUrl: process.env.KLOZON_BASE_URL!,
    site: process.env.KLOZON_SITE,
  });

  return { products: await klozon.list("product", { page: 1, pageSize: 12 }) };
}
```

## SEO 与媒体工具

核心包还导出以下无框架工具：

- `resolveMediaUrl(key, mediaBaseUrl?)`：解析相对媒体 key；绝对 URL 和 `data:` URL 原样返回。
- `buildJsonLd`、`buildProductJsonLd`、`buildArticleJsonLd`：生成 Schema.org JSON-LD。
- `buildSitemapXml(entries, siteUrl)`：生成 XML sitemap。
- `buildLlmsTxt(options)`：生成 `llms.txt` 内容。

## 创建站点

使用 `@klozon/create-site` 的 CLI 从 starter 生成前端项目：

```sh
npm exec --yes --package @klozon/create-site -- create-klozon-site ./my-site
```

也可以指定 npm starter 或 HTTPS starter：

```sh
npm exec --yes --package @klozon/create-site -- \
  create-klozon-site ./my-site --starter <npm-package[@range]|https-url>
```

HTTPS tarball 需要提供 `--integrity sha256-...`。查看可用的 featured starter、离线缓存和其他选项：

```sh
npm exec --yes --package @klozon/create-site -- create-klozon-site --list
npm exec --yes --package @klozon/create-site -- create-klozon-site --help
```

生成项目后，按提示复制 `.env.example` 为 `.env`，配置 `KLOZON_BASE_URL` 和 `KLOZON_SITE`，再安装依赖并启动开发服务器。CLI 不会配置管理凭据、数据库或 OpsVault。

## 在本仓库开发

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

也可以在单个包目录中运行其 `typecheck`、`test` 或 `build` 脚本。站点创建工具的安装集成测试需要显式启用：`pnpm --filter @klozon/create-site test:install`。
