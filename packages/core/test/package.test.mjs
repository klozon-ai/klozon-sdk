import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

test("SDK package publishes runtime, declarations, and license", () => {
  assert.equal(manifest.license, "Apache-2.0");
  assert.equal(manifest.publishConfig.access, "public");
  assert.ok(manifest.engines.node);
  assert.equal(manifest.repository.directory, "packages/core");
  for (const path of ["dist/index.js", "dist/index.d.ts", "LICENSE", "README.md"]) {
    assert.ok(existsSync(join(packageRoot, path)), `missing publish file: ${path}`);
  }
  assert.deepEqual(manifest.exports["."], {
    types: "./dist/index.d.ts",
    import: "./dist/index.js",
    default: "./dist/index.js",
  });
});

test("core ships no storefront client or transactional endpoints", async () => {
  const core = await import("../dist/index.js");
  assert.equal("createStorefront" in core, false);
  for (const f of ["dist/index.js", "dist/index.d.ts"]) {
    assert.doesNotMatch(readFileSync(join(packageRoot, f), "utf8"), /createStorefront|StorePayment|StoreOrder|api\/v1\/(orders|payments|carts)/);
  }
});
