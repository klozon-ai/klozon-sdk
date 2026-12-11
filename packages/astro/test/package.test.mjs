import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

test("Astro package publishes runtime, declarations, and SeoHead", () => {
  assert.equal(manifest.license, "Apache-2.0");
  assert.equal(manifest.publishConfig.access, "public");
  assert.ok(manifest.engines.node);
  assert.equal(manifest.repository.directory, "sdk/packages/astro");
  for (const path of ["dist/index.js", "dist/index.d.ts", "src/SeoHead.astro", "LICENSE", "README.md"]) {
    assert.ok(existsSync(join(packageRoot, path)), `missing publish file: ${path}`);
  }
  assert.equal(manifest.exports["./SeoHead.astro"], "./src/SeoHead.astro");
});
