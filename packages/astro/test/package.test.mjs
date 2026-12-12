import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

test("Astro package publishes runtime and declarations", () => {
  assert.equal(manifest.license, "Apache-2.0");
  assert.equal(manifest.publishConfig.access, "public");
  assert.ok(manifest.engines.node);
  assert.equal(manifest.repository.directory, "packages/astro");
  for (const path of ["dist/index.js", "dist/index.d.ts", "LICENSE", "README.md"]) {
    assert.ok(existsSync(join(packageRoot, path)), `missing publish file: ${path}`);
  }
  assert.deepEqual(manifest.exports["."], {
    types: "./dist/index.d.ts",
    import: "./dist/index.js",
    default: "./dist/index.js",
  });
});

test("Astro package no longer exposes SeoHead", () => {
  assert.equal(manifest.exports["./SeoHead.astro"], undefined);
  assert.ok(!manifest.files.includes("src/SeoHead.astro"));
  assert.ok(!existsSync(join(packageRoot, "src/SeoHead.astro")));
});
