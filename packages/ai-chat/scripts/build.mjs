import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(pkgRoot, "package.json"), "utf8"));

function runTsup(args) {
  execFileSync("pnpm", ["exec", "tsup", ...args], {
    cwd: pkgRoot,
    stdio: "inherit",
  });
}

// 1. ESM + TypeScript declarations (cleans dist/ once).
runTsup(["src/index.ts", "--format", "esm", "--dts", "--clean"]);

// 2. Standalone classic IIFE script (no external dependencies, --no-clean preserves ESM/DTS).
runTsup(["src/embed.ts", "--format", "iife", "--minify", "--no-clean", "--out-dir", "dist"]);
renameSync(resolve(pkgRoot, "dist/embed.global.js"), resolve(pkgRoot, "dist/ai-chat.min.js"));

// 3. Transitional element-only registration entry for legacy <klozon-chat> pages.
runTsup(["src/legacy-register.ts", "--format", "esm", "--minify", "--no-clean", "--out-dir", "dist"]);
renameSync(resolve(pkgRoot, "dist/legacy-register.js"), resolve(pkgRoot, "dist/klozon-chat.js"));

// 4. Emit deterministic SHA-256 and SRI (SHA-384) integrity manifest.
const artifacts = ["dist/index.js", "dist/index.d.ts", "dist/ai-chat.min.js", "dist/klozon-chat.js"];
const files = {};
for (const rel of artifacts) {
  const buf = readFileSync(resolve(pkgRoot, rel));
  files[rel] = {
    bytes: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
    sri: `sha384-${createHash("sha384").update(buf).digest("base64")}`,
  };
}
writeFileSync(
  resolve(pkgRoot, "dist/integrity.json"),
  `${JSON.stringify({ name: pkg.name, version: pkg.version, files }, null, 2)}\n`,
  "utf8",
);
