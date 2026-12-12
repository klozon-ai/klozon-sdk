import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { extractTarGz } from "../src/archive.ts";
import { validateStarter } from "../src/manifest.ts";
import { sha256Integrity } from "../src/integrity.ts";

test("official package and shared malicious fixtures match the Go validator", async (context) => {
  // The engine repository is private and lives next to this checkout in local
  // development, but cannot be checked out by public CI. Skip rather than fail
  // when the shared fixture generator is unavailable; KLOZON_FIXTURES_GENERATOR
  // can point to it explicitly in private pipelines.
  const defaultGenerator = resolve(fileURLToPath(new URL("../../../../klozon/starters/registry/fixtures.mjs", import.meta.url)));
  const generator = resolve(process.env.KLOZON_FIXTURES_GENERATOR ?? defaultGenerator);
  if (!existsSync(generator)) {
    context.skip("engine fixture generator unavailable (private sibling repository not checked out)");
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), "klozon-node-shared-fixtures-"));
  context.after(() => execFileSync("rm", ["-rf", directory]));
  execFileSync(process.execPath, ["--input-type=module", "--eval", `const f=await import(${JSON.stringify(pathToFileURL(generator).href)}); const p=f.packCorporateStandard(process.argv[1]); f.generateRegistryFixtures(process.argv[1],p.path);`, "--", directory]);
  const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")) as { validIntegrity: string; cases: Array<{ id: string; artifact: string; integrity: string | null; expectedError: string | null }> };
  for (const fixture of manifest.cases) {
    const artifact = readFileSync(join(directory, fixture.artifact));
    if (fixture.id === "tampered") {
      assert.notEqual(sha256Integrity(artifact), manifest.validIntegrity);
      continue;
    }
    if (fixture.id === "missing-integrity") {
      assert.equal(fixture.integrity, null);
      continue;
    }
    const target = join(directory, `extract-${fixture.id}`);
    if (fixture.expectedError === null) {
      await extractTarGz(artifact, target);
      const validated = await validateStarter(target, "1.0.0");
      assert.equal(validated.metadata.name, "corporate-standard");
    } else {
      await assert.rejects(async () => {
        await extractTarGz(artifact, target);
        await validateStarter(target, "1.0.0");
      }, { code: fixture.expectedError });
    }
  }
});
