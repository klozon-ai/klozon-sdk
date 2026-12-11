import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { createSite } from "../src/index.ts";
import { cleanup, startRegistry, temporaryDirectory } from "./fixtures.ts";

const installTest = env.KLOZON_TEST_INSTALL === "1" ? test : test.skip;

installTest("generated project installs with registry dependencies, then typechecks and builds", { timeout: 180_000 }, async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  const target = join(root, "site");
  t.after(async () => { await registry.close(); await cleanup(root); });
  await createSite({ targetDirectory: target, starter: "fixture-starter@1.2.3", registry: registry.origin, cacheDirectory: join(root, "cache") });
  execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: target, stdio: "pipe", timeout: 120_000 });
  execFileSync("npm", ["run", "typecheck"], { cwd: target, stdio: "pipe", timeout: 30_000 });
  execFileSync("npm", ["run", "build"], { cwd: target, stdio: "pipe", env: { ...env, KLOZON_BASE_URL: "https://api.example.com", KLOZON_SITE: "my-site" }, timeout: 30_000 });
  const lock = await readFile(join(target, "package-lock.json"), "utf8");
  assert.doesNotMatch(lock, /"(?:file|link|workspace):/);
  assert.ok((await stat(join(target, "dist", "index.html"))).isFile());
  assert.ok(!(await readdir(target)).some((name) => ["data", "schemas", "opsvault", "klozon.yaml", "pnpm-workspace.yaml"].includes(name)));
});
