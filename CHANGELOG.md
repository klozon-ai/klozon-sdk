# Changelog

## 1.0.0 — standalone storefront (breaking)

Includes private artifact reads and independent service receipt verification.

Import the member, cart, order and payment client from `@klozon-ai/storefront` and explicitly supply the independent service URL. Core no longer exports the storefront client.

### Intake privacy

- Generated metadata restricts intake targets and excludes private intake types from public list, detail and singleton calls.


## Unreleased — multi-site observation

- Added createWorkflowFleet for bounded, read-only reports and summaries using distinct per-site Agent credentials.

## Unreleased — workflow observations

- Added createWorkflowObserver with server-side authenticated history, report, metrics, summary and record operations. Requires engine migration 0014.

## Unreleased — declarative-business-routes

### Added

- **`KlozonClient.route(id, options)`** 调用固定路径 `/api/v1/ext/{id}`，复用与其他方法一致的统一请求管线
  （超时、`headers` 与 `requestInitFactory` 注入、`fallback` 降级、错误回调）。写请求（`POST`/`PUT`/`PATCH`/
  `DELETE`）不参与并发去重、不缓存，两次相同提交都会真正到达服务端。SDK 不拼接任何 SQL：路由白名单、RBAC、
  能力熔断、事务与审计始终在服务端生效。
- **路由类型增强**：开放接口 `RouteMap`（由 `klz routes export --ts --module @klozon-ai/core` 生成），
  以及 `RouteMethodOf` / `RouteCallOptions` / `RouteCallArgs` / `RouteResponse` / `RouteMeta`。
  响应 `meta` 提供 `rowCount` 与 `truncated`。
- **稳定错误码类型**：`RouteErrorCode`、`ROUTE_ERROR_CODES`、`isRouteErrorCode`、`isRouteError`，
  覆盖 `ROUTE_NOT_FOUND` / `INVALID_ROUTE` / `INVALID_QUERY` / `UNAUTHORIZED` / `FORBIDDEN` /
  `FEATURE_DISABLED` / `ENGINE_TOO_OLD` / `ROUTE_TIMEOUT`。传输层失败（`TIMEOUT`、`HTTP_ERROR` 等）不算路由错误。
- **`@klozon-ai/next`**：`/api/v1/ext/{id}` 读路由派生 `klozon:ext:{id}` 缓存标签。
- **`@klozon-ai/nuxt`**：`useKlozonRoute(id, options)` 组合式。

### Changed

- **`route()` 的 method 受 `RouteMap` 约束**：生成增强后 `method` 收窄为声明的方法，且声明为非 GET 的路由
  必须显式传 `method`（运行时默认仍是 GET，否则服务端返回 `ROUTE_NOT_FOUND`）。未生成增强的项目保持宽松，
  任意 id 与任意方法照常编译。
- **`RequestInitContext.method` 与内部 `ExecuteInit.method` 拓宽为 `RouteMethod`**（含 `PUT`/`PATCH`/`DELETE`），
  适配器可据此区分读写。

### Fixed

- **`@klozon-ai/next` 不再给写路由注入缓存**：非 GET 请求强制 `cache: "no-store"` 并丢弃 `next` 选项
  （包括调用方通过 `requestInitFactory` 传入的 `tags` / `revalidate`），避免业务操作被重放或合并。
- **`@klozon-ai/nuxt` 写路由与带令牌读不再进入 `useAsyncData`**：避免业务操作被按键重放，以及不同主体共享同一份响应。

## Unreleased — capability-framework-decoupling

### Changed

- **能力声明必须是 `name: boolean` 映射**（`template.yaml` 与 `template.manifest.json`），数组形式不再被接受，
  与引擎的 `map[string]bool` 一致。
- **manifest 级声明优先**：`template.manifest.json` 的 `engine` / `sdk` / `capabilities` 覆盖 framework 与
  `template.yaml` 的声明，空映射回退到 `template.yaml`。
- **版本兼容改用引擎 `Compatible` 文法**（新增 `src/compat.ts`）：空白分隔的 AND 项加
  `>= <= > < = ^ ~ * latest`；空范围、`||` 并集与连字符范围一律判定为不兼容。`resolveFeatured` 改用
  `ENGINE_VERSION` / `SDK_VERSION` 常量，不再硬编码 `0.1.0`。
- **featured 条目校验与引擎目录对齐**：必须声明非空 `frameworks`；`capabilities` 必须是映射且名称合法。
- **框架选择错误码与引擎对齐**：非法框架名返回 `INVALID_FRAMEWORK`，未声明的框架返回 `INCOMPATIBLE_FRAMEWORK`。

### Added

- **`--framework <name>`**：CLI 暴露框架选择，默认 `astro`。
- **`src/compat.ts`**：导出 `validIdentifier` / `compatible` / `firstNonEmpty`（Go 侧规则的逐条移植）。
- **跨仓库一致性测试**：`test/engine-parity.test.ts` 在引擎仓可用时校验 `ENGINE_VERSION` / `SDK_VERSION`
  与 `internal/starter/remote/types.go` 保持一致。

## Unreleased — query-contract-correctness

### Added

- **`KlozonClient.view(name, options)`** 调用 `GET /api/v1/views/{name}`，复用与其他方法一致的统一
  请求管线（超时、并发同请求去重、`headers` 与 `requestInitFactory` 注入、`fallback` 降级、错误回调），
  返回行数据与 `view` / `columns` / `rowCount` / `truncated` 元信息。受限视图通过请求头传递令牌，
  SDK 不拼接任何 SQL。

### Fixed

- **`AiContextResult.meta.mode` 不再写死。** 类型扩展为 `"fts" | "hybrid"`，并原样透传服务端返回值。
- **`include` 关联字段获得静态类型。** 依据生成的 `ContentMetaMap[T].relations` 的 `{ target, multiple }`
  推导：`multiple: true` 为目标类型数组，单值关联为目标记录或 `null`。未在元数据中声明的关联名在
  编译期被拒绝；未生成类型扩展的项目保持宽松字符串行为。
