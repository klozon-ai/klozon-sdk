import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { extractTarGz } from "../src/archive.ts";
import { StarterError } from "../src/errors.ts";
import { SUPPORTED_CAPABILITIES, validateStarter } from "../src/manifest.ts";
import { cleanup, starterFiles, tarGz, temporaryDirectory, type FixtureFile } from "./fixtures.ts";

async function withStarter<T>(files: FixtureFile[], run: (root: string) => Promise<T>): Promise<T> {
  const root = await temporaryDirectory();
  try {
    const target = join(root, "package");
    await extractTarGz(tarGz(files), target);
    return await run(target);
  } finally {
    await cleanup(root);
  }
}

async function expectCode(files: FixtureFile[], code: string, framework = "astro", allowlist?: readonly string[]): Promise<void> {
  await withStarter(files, async (root) => {
    await assert.rejects(validateStarter(root, "1.2.3", framework, allowlist), (error: unknown) => error instanceof StarterError && error.code === code);
  });
}

test("capability names are data: an unknown capability validates", async () => {
  await withStarter(starterFiles({ template: { capabilities: { secretsAdmin: true, leadForm: false } } }), async (root) => {
    const validated = await validateStarter(root, "1.2.3");
    assert.deepEqual(validated.metadata.capabilities, { secretsAdmin: true, leadForm: false });
  });
});

test("invalid capability names are rejected by identifier rules, not a whitelist", async () => {
  await expectCode(starterFiles({ template: { capabilities: { "not valid": true } } }), "INVALID_CAPABILITY");
  await expectCode(starterFiles({ template: { capabilities: { "9lives": true } } }), "INVALID_CAPABILITY");
});

test("capabilities must be a name-to-boolean mapping in both files", async () => {
  await expectCode(starterFiles({ template: { capabilities: ["leadForm"] } }), "INVALID_MANIFEST");
  await expectCode(starterFiles({ template: { capabilities: { leadForm: "yes" } } }), "INVALID_MANIFEST");
  await expectCode(
    starterFiles({ manifest: { name: "fixture-starter", requires: { page: { fields: { title: "string" } } }, capabilities: ["leadForm"] } }),
    "INVALID_MANIFEST",
  );
});

test("manifest-level engine and sdk ranges win over the framework ones", async () => {
  await expectCode(
    starterFiles({ manifest: { name: "fixture-starter", requires: { page: { fields: { title: "string" } } }, engine: ">=99.0.0" } }),
    "INCOMPATIBLE_ENGINE",
  );
  await expectCode(
    starterFiles({ manifest: { name: "fixture-starter", requires: { page: { fields: { title: "string" } } }, sdk: ">=99.0.0" } }),
    "INCOMPATIBLE_SDK",
  );
  await withStarter(
    starterFiles({
      manifest: { name: "fixture-starter", requires: { page: { fields: { title: "string" } } }, engine: ">=0.1.0", sdk: "0.1.0" },
      template: { frameworks: { astro: { version: "1.0.0", directory: "astro", engine: ">=99.0.0", sdk: ">=99.0.0" } } },
    }),
    async (root) => {
      const validated = await validateStarter(root, "1.2.3");
      assert.equal(validated.framework.directory, "astro");
    },
  );
});

test("an empty compatibility range is incompatible, as in the engine", async () => {
  await expectCode(starterFiles({ template: { frameworks: { astro: { version: "1.0.0", directory: "astro", engine: "", sdk: "0.1.0" } } } }), "INCOMPATIBLE_ENGINE");
});

test("manifest capabilities take precedence and fall back when empty", async () => {
  const manifestRequires = { page: { fields: { title: "string" } } };
  // Manifest declares aiSupport, template declares leadForm: the manifest wins.
  await withStarter(
    starterFiles({ manifest: { name: "fixture-starter", requires: manifestRequires, capabilities: { aiSupport: true } }, template: { capabilities: { leadForm: true } } }),
    async (root) => {
      await validateStarter(root, "1.2.3", "astro", ["aiSupport"]);
    },
  );
  // An empty manifest mapping falls back to the template declaration.
  await expectCode(
    starterFiles({ manifest: { name: "fixture-starter", requires: manifestRequires, capabilities: {} }, template: { capabilities: { leadForm: true } } }),
    "INCOMPATIBLE_CAPABILITY",
    "astro",
    ["aiSupport"],
  );
});

test("framework selection reports the engine's error codes", async () => {
  await expectCode(starterFiles(), "INCOMPATIBLE_FRAMEWORK", "next");
  await expectCode(starterFiles(), "INVALID_FRAMEWORK", "not valid");
  await expectCode(
    starterFiles({ template: { frameworks: { "bad name": { version: "1.0.0", directory: "astro", engine: ">=0.1.0", sdk: "0.1.0" } } } }),
    "INVALID_FRAMEWORK",
    "bad name",
  );
});

test("an explicitly passed legacy allowlist is still enforced", async () => {
  await expectCode(starterFiles({ template: { capabilities: { secretsAdmin: true } } }), "INCOMPATIBLE_CAPABILITY", "astro", SUPPORTED_CAPABILITIES);
});
