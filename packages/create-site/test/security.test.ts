import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createSite, generateProject, parseTarGz, resolveStarter, StarterError } from "../src/index.ts";
import { cleanup, startRegistry, starterFiles, tarGz, temporaryDirectory, type FixtureFile } from "./fixtures.ts";
import { execFileSync } from "node:child_process";

async function remoteArchive(files: FixtureFile[]): Promise<{ data: Buffer; version: string; integrity: string; source: string; requestedVersion: string; id: string; fromCache: boolean }> {
  const { sha256Integrity } = await import("../src/integrity.ts");
  const data = tarGz(files);
  return { data, version: "1.2.3", integrity: sha256Integrity(data), source: "npm:fixture-starter", requestedVersion: "1.2.3", id: "fixture-starter", fromCache: false };
}

async function assertFailedGeneration(files: FixtureFile[], code: string): Promise<void> {
  const root = await temporaryDirectory();
  try {
    const starter = await remoteArchive(files);
    await assert.rejects(generateProject({ targetDirectory: join(root, "site"), starter }), (error: unknown) => error instanceof StarterError && error.code === code);
    await assert.rejects(stat(join(root, "site")));
    assert.deepEqual((await readdir(root)).filter((name) => name.includes(".tmp") || name.includes("-package")), []);
  } finally {
    await cleanup(root);
  }
}

test("tar parser rejects traversal, absolute paths, symlinks, hardlinks, and multiple roots", async () => {
  for (const path of ["package/../../escape", "/etc/passwd", "package/astro/../secret", "other/file"]) {
    await assert.rejects(parseTarGz(tarGz([{ path, contents: "bad" }])), (error: unknown) => error instanceof StarterError && (error.code === "UNSAFE_ARCHIVE" || error.code === "UNSAFE_ARCHIVE_PATH"));
  }
  for (const type of ["symlink", "hardlink"] as const) {
    await assert.rejects(parseTarGz(tarGz([{ path: "package/astro/link", type, linkTarget: "../../outside" }])), (error: unknown) => error instanceof StarterError && error.code === "UNSAFE_ARCHIVE_LINK");
  }
});

for (const [name, files, code] of [
  ["path traversal", starterFiles({ extra: [{ path: "package/astro/../../escape", contents: "bad" }] }), "UNSAFE_ARCHIVE_PATH"],
  ["symlink", starterFiles({ extra: [{ path: "package/astro/link", type: "symlink", linkTarget: "/tmp" }] }), "UNSAFE_ARCHIVE_LINK"],
  ["missing manifest", starterFiles({ manifest: undefined, template: { manifest: "missing.json" } }), "INVALID_MANIFEST"],
  ["incompatible engine", starterFiles({ template: { frameworks: { astro: { version: "1.0.0", directory: "astro", engine: ">=99.0.0", sdk: "0.1.0" } } } }), "INCOMPATIBLE_ENGINE"],
  ["invalid capability name", starterFiles({ template: { capabilities: { "not valid": true } } }), "INVALID_CAPABILITY"],
  ["capability list form", starterFiles({ template: { capabilities: ["leadForm"] } }), "INVALID_MANIFEST"],
  ["local dependency", starterFiles({ packageJson: { name: "bad", dependencies: { "@klozon-ai/core": "file:../../sdk" } } }), "UNSAFE_PACKAGE"],
  ["workspace override", starterFiles({ packageJson: { name: "bad", dependencies: { "@klozon-ai/core": "workspace:*" } } }), "UNSAFE_PACKAGE"],
  ["backend files", starterFiles({ extra: [{ path: "package/astro/data/site.db", contents: "not allowed" }] }), "UNSAFE_PACKAGE"],
] as const) {
  test(`unsafe or incompatible package leaves no project: ${name}`, () => assertFailedGeneration(files, code));
}

test("nonempty targets remain untouched and no staging project remains", async (t) => {
  const root = await temporaryDirectory();
  const target = join(root, "existing");
  t.after(() => cleanup(root));
  await import("node:fs/promises").then(({ mkdir }) => mkdir(target));
  await writeFile(join(target, "keep.txt"), "keep");
  await assert.rejects(generateProject({ targetDirectory: target, starter: await remoteArchive(starterFiles()) }), (error: unknown) => error instanceof StarterError && error.code === "TARGET_NOT_EMPTY");
  assert.equal(await readFile(join(target, "keep.txt"), "utf8"), "keep");
  assert.deepEqual(await readdir(target), ["keep.txt"]);
});

test("standard npm pack archives parse without executing install scripts", async (t) => {
  const root = await temporaryDirectory();
  t.after(() => cleanup(root));
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "archive-fixture", version: "1.0.0", scripts: { prepack: "node -e \"throw new Error('must not run')\"" } }));
  await writeFile(join(root, "index.js"), "export {};\n");
  const output = execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", root], { cwd: root, encoding: "utf8" });
  const archive = await readFile(join(root, output.trim().split("\n").pop()!));
  const entries = await parseTarGz(archive);
  assert.ok(entries.some((entry) => entry.path === "index.js"));
});

test("download timeout and size bounds leave no cache or target", async (t) => {
  const registry = await startRegistry();
  const root = await temporaryDirectory();
  t.after(async () => { await registry.close(); await cleanup(root); });
  registry.route("/fixture-starter/-/fixture-starter-1.2.3.tgz", (_request, response) => {
    response.write("partial");
  });
  await assert.rejects(resolveStarter("fixture-starter@1.2.3", { registry: registry.origin, cacheDirectory: join(root, "cache"), timeoutMs: 25 }), (error: unknown) => error instanceof StarterError && error.code === "DOWNLOAD_TIMEOUT");
  registry.route("/fixture-starter/-/fixture-starter-1.2.3.tgz", (_request, response) => response.end("too large"));
  await assert.rejects(createSite({ targetDirectory: join(root, "site"), starter: "fixture-starter@1.2.3", registry: registry.origin, cacheDirectory: join(root, "cache"), maxDownloadBytes: 2 }), (error: unknown) => error instanceof StarterError && error.code === "DOWNLOAD_TOO_LARGE");
  await assert.rejects(stat(join(root, "site")));
});
