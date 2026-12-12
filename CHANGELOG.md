# Changelog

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
