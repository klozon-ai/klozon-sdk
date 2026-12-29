#!/usr/bin/env node
// Bump all workspace package versions, commit, tag v<version>, and push to trigger GitHub Release.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inventory = JSON.parse(readFileSync(resolve(ROOT,"scripts/sdk-packages.json"),"utf8"));
const PACKAGES = inventory.coordinated;
const INDEPENDENT_PACKAGES = new Set(inventory.independent);
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;

function git(args, capture = false) {
  return execFileSync("git", args, {
    cwd: ROOT,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
  })?.trim();
}

function resolveNextVersion(current, target) {
  const match = SEMVER_RE.exec(current);
  if (!match) {
    throw new Error(`Invalid current version in packages/core/package.json: ${current}`);
  }
  const [major, minor, patch] = match.slice(1, 4).map(Number);
  if (target === "patch") return `${major}.${minor}.${patch + 1}`;
  if (target === "minor") return `${major}.${minor + 1}.0`;
  if (target === "major") return `${major + 1}.0.0`;
  const normalized = target.replace(/^v/, "");
  if (!SEMVER_RE.test(normalized)) {
    throw new Error(`Invalid version "${target}". Use patch, minor, major, or X.Y.Z.`);
  }
  return normalized;
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const pkgIdx = args.indexOf("--package");
const singlePkg = pkgIdx >= 0 ? args[pkgIdx + 1] : null;
if (pkgIdx >= 0 && !INDEPENDENT_PACKAGES.has(singlePkg)) {
  console.error(`Unsupported independent package "${singlePkg}". Supported: ${[...INDEPENDENT_PACKAGES].join(", ")}`);
  process.exit(1);
}
const target = args.find((arg, idx) => !arg.startsWith("-") && (pkgIdx < 0 || idx !== pkgIdx + 1));

if (!target) {
  console.error("Usage: pnpm release <patch|minor|major|X.Y.Z> [--package ai-chat] [--dry-run]");
  process.exit(1);
}

const targetPackages = singlePkg ? [singlePkg] : PACKAGES;
const basePkgPath = resolve(ROOT, `packages/${targetPackages[0]}/package.json`);
const currentVersion = JSON.parse(readFileSync(basePkgPath, "utf8")).version;
const nextVersion = resolveNextVersion(currentVersion, target);
const tag = singlePkg ? `${singlePkg}-v${nextVersion}` : `v${nextVersion}`;

if (nextVersion === currentVersion) {
  console.error(`Version is already ${currentVersion}.`);
  process.exit(1);
}

const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], true);
if (branch !== "main") {
  console.error(`Must run on main branch (current: ${branch}).`);
  process.exit(1);
}

const dirty = git(["status", "--porcelain"], true);
if (dirty) {
  console.error("Working tree is not clean. Commit or stash changes first.");
  process.exit(1);
}

const existingTag = git(["tag", "-l", tag], true);
if (existingTag === tag) {
  console.error(`Tag ${tag} already exists.`);
  process.exit(1);
}

const pkgFiles = targetPackages.map((name) => `packages/${name}/package.json`);
console.log(`Releasing ${currentVersion} -> ${nextVersion} (${tag})`);

if (dryRun) {
  console.log("[dry-run] Would update:", pkgFiles.join(", "));
  console.log(`[dry-run] Would commit, tag ${tag}, and push origin main ${tag}`);
  process.exit(0);
}

for (const relPath of pkgFiles) {
  const fullPath = resolve(ROOT, relPath);
  const pkg = JSON.parse(readFileSync(fullPath, "utf8"));
  pkg.version = nextVersion;
  writeFileSync(fullPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
}

git(["add", ...pkgFiles]);
git(["commit", "-m", `chore(release): ${tag}`]);
git(["tag", "-a", tag, "-m", `Release ${tag}`]);
git(["push", "origin", "main", tag]);

console.log(`Done! GitHub Actions will publish ${tag}:`);
console.log(`https://github.com/klozon-ai/klozon-sdk/releases/tag/${tag}`);
