import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { readdir } from "node:fs/promises";
import { createSite, parseFeaturedManifest, resolveFeatured, resolveStarter, StarterError } from "../src/index.ts";
import { cleanup, startRegistry, starterFiles, temporaryDirectory } from "./fixtures.ts";

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => error instanceof StarterError && error.code === code);
}

test("Other npm resolves latest to an exact version and never requests the featured manifest", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  t.after(async () => { await registry.close(); await cleanup(root); });
  const result = await createSite({ targetDirectory: join(root, "site"), starter: "fixture-starter", registry: registry.origin, cacheDirectory: join(root, "cache") });
  const lock = JSON.parse(await import("node:fs/promises").then(({ readFile }) => readFile(result.lockFile, "utf8")));
  assert.equal(lock.version, "1.2.3");
  assert.equal(lock.requestedVersion, "latest");
  assert.equal(lock.integrity, registry.integrity);
  assert.equal(lock.source, "npm:fixture-starter");
  assert.deepEqual(registry.requests, ["/fixture-starter", "/fixture-starter/-/fixture-starter-1.2.3.tgz"]);
});

test("featured manifest and starter use the same validated resolver", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  t.after(async () => { await registry.close(); await cleanup(root); });
  await createSite({ targetDirectory: join(root, "site"), startersUrl: `${registry.origin}/starters.json`, registry: registry.origin, cacheDirectory: join(root, "cache") });
  assert.deepEqual(registry.requests, ["/starters.json", "/fixture-starter", "/fixture-starter/-/fixture-starter-1.2.3.tgz"]);
});

test("offline exact cache hit makes no requests and miss is structured", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  const cacheDirectory = join(root, "cache");
  t.after(async () => { await registry.close(); await cleanup(root); });
  await resolveStarter("fixture-starter@1.2.3", { registry: registry.origin, cacheDirectory });
  const requestCount = registry.requests.length;
  await createSite({ targetDirectory: join(root, "offline"), starter: "fixture-starter@1.2.3", registry: registry.origin, cacheDirectory, offline: true });
  assert.equal(registry.requests.length, requestCount);
  await expectCode(resolveStarter("fixture-starter@2.0.0", { registry: registry.origin, cacheDirectory, offline: true }), "OFFLINE_CACHE_MISS");
});

test("integrity mismatch is rejected before caching", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  const cacheDirectory = join(root, "cache");
  t.after(async () => { await registry.close(); await cleanup(root); });
  registry.route("/fixture-starter/-/fixture-starter-1.2.3.tgz", (_request, response) => response.end("tampered"));
  await expectCode(resolveStarter("fixture-starter@1.2.3", { registry: registry.origin, cacheDirectory }), "INTEGRITY_MISMATCH");
  await assert.rejects(readdir(cacheDirectory));
});

test("manifest rejects unknown schema and duplicate IDs", () => {
  assert.throws(() => parseFeaturedManifest(Buffer.from(JSON.stringify({ schemaVersion: 2, default: "a", starters: [] }))), (error: unknown) => error instanceof StarterError && error.code === "UNSUPPORTED_MANIFEST");
  const entry = { id: "same", version: "1.0.0", source: "same", integrity: "sha256-aGVsbG8=", engine: "*", sdk: "*" };
  assert.throws(() => parseFeaturedManifest(Buffer.from(JSON.stringify({ schemaVersion: 1, default: "same", starters: [entry, entry] }))), (error: unknown) => error instanceof StarterError && error.code === "INVALID_MANIFEST");
});

test("invalid sources and missing HTTPS integrity do not create targets", async (t) => {
  const root = await temporaryDirectory();
  t.after(() => cleanup(root));
  for (const [source, code] of [["file:../starter", "INVALID_SOURCE"], ["git+ssh://example/repo", "INVALID_SOURCE"], ["https://example.com/starter.tgz?version=1.2.3", "MISSING_INTEGRITY"]] as const) {
    const target = join(root, encodeURIComponent(source));
    await expectCode(createSite({ targetDirectory: target, starter: source, cacheDirectory: join(root, "cache") }), code);
    await assert.rejects(readdir(target));
  }
});

test("featured incompatible metadata is rejected before a download", async (t) => {
  const registry = await startRegistry();
  t.after(() => registry.close());
  const starter = { ...registry.manifest.starters[0], engine: ">=99.0.0" };
  await expectCode(resolveFeatured(starter, { registry: registry.origin, cacheDirectory: await temporaryDirectory() }), "INCOMPATIBLE_STARTER");
  assert.deepEqual(registry.requests, []);
});

test("concurrent identical downloads produce one valid cached artifact", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  t.after(async () => { await registry.close(); await cleanup(root); });
  const options = { registry: registry.origin, cacheDirectory: join(root, "cache") };
  const results = await Promise.all(Array.from({ length: 8 }, () => resolveStarter("fixture-starter@1.2.3", options)));
  assert.ok(results.every((result) => result.data.equals(registry.tarball)));
  assert.equal((await readdir(options.cacheDirectory)).some((file) => file.endsWith(".tmp")), false);
});
