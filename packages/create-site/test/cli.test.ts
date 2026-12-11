import assert from "node:assert/strict";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createSite } from "../src/index.ts";
import { cleanup, startHttpsArchive, startRegistry, temporaryDirectory } from "./fixtures.ts";

const execFileAsync = promisify(execFile);

test("built CLI creates a project and lists featured starters with Other", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  t.after(async () => { await registry.close(); await cleanup(root); });
  const cli = new URL("../dist/cli.js", import.meta.url).pathname;
  const list = JSON.parse((await execFileAsync(process.execPath, [cli, "--list", "--starters-url", `${registry.origin}/starters.json`], { encoding: "utf8" })).stdout);
  assert.equal(list.starters.length, 1);
  assert.equal(list.other, true);
  await execFileAsync(process.execPath, [cli, join(root, "site"), "--starter", "fixture-starter@1.2.3", "--registry", registry.origin, "--cache-dir", join(root, "cache")], { encoding: "utf8" });
  assert.equal(JSON.parse(await readFile(join(root, "site", "package.json"), "utf8")).name, "site");
});

test("HTTPS Other resolves the archive's exact version and works with a TLS registry", async (t) => {
  const https = await startHttpsArchive();
  const root = await temporaryDirectory();
  t.after(async () => { await https.close(); await cleanup(root); });
  const result = await createSite({ targetDirectory: join(root, "site"), starter: `${https.origin}/starter.tgz`, integrity: https.integrity, cacheDirectory: join(root, "cache"), fetch: https.fetch });
  assert.equal(JSON.parse(await readFile(result.lockFile, "utf8")).version, "1.2.3");
});
