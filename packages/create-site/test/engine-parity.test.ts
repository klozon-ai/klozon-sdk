import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENGINE_VERSION, SDK_VERSION } from "../src/manifest.ts";

// The engine repository is private and lives next to this checkout in local
// development, but cannot be checked out by public CI. Skip rather than fail
// when it is unavailable; KLOZON_ENGINE_TYPES can point at it explicitly in
// private pipelines.
const engineTypes = resolve(process.env.KLOZON_ENGINE_TYPES ?? fileURLToPath(new URL("../../../../klozon/engine/internal/starter/remote/types.go", import.meta.url)));

test("engine and create-site version constants stay in sync", (context) => {
  if (!existsSync(engineTypes)) {
    context.skip("engine repository not available next to this checkout");
    return;
  }
  const source = readFileSync(engineTypes, "utf8");
  const engine = /EngineVersion\s*=\s*"([^"]+)"/.exec(source)?.[1];
  const sdk = /SDKVersion\s*=\s*"([^"]+)"/.exec(source)?.[1];
  assert.equal(ENGINE_VERSION, engine, "ENGINE_VERSION drifted from internal/starter/remote");
  assert.equal(SDK_VERSION, sdk, "SDK_VERSION drifted from internal/starter/remote");
});
