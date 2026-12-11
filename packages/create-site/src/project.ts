import { cp, lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { extractTarGz } from "./archive.ts";
import { StarterError, asStarterError } from "./errors.ts";
import { validateStarter } from "./manifest.ts";
import type { ResolvedStarter } from "./registry.ts";

export interface ProjectOptions {
  targetDirectory: string;
  starter: ResolvedStarter;
  siteName?: string;
  framework?: string;
}

export interface GeneratedProject {
  targetDirectory: string;
  lockFile: string;
}

const MONOREPO_PATTERN = /(?:^|[\s"'`:])(?:file:|link:|workspace:)|(?:^|\/)pnpm-workspace\.ya?ml$/im;

async function nonemptyTarget(target: string): Promise<boolean> {
  try {
    if (!(await stat(target)).isDirectory()) return true;
    return (await readdir(target)).length > 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function walk(root: string, action: (path: string, name: string) => Promise<void>): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new StarterError("UNSAFE_PACKAGE", "Starter contains a symbolic link");
    const path = resolve(root, entry.name);
    await action(path, entry.name);
    if (entry.isDirectory()) await walk(path, action);
  }
}

async function assertNoMonorepoOverrides(root: string): Promise<void> {
  await walk(root, async (path, name) => {
    if (/^pnpm-workspace\.ya?ml$/.test(name)) {
      throw new StarterError("UNSAFE_PACKAGE", "Starter must not contain a monorepo workspace file");
    }
    if (!["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", ".npmrc", ".yarnrc", ".yarnrc.yml"].includes(name)) return;
    const info = await lstat(path);
    if (!info.isFile()) throw new StarterError("UNSAFE_PACKAGE", `Starter dependency configuration is not a regular file: ${name}`);
    if (info.size > 8 * 1024 * 1024) throw new StarterError("UNSAFE_PACKAGE", `Starter dependency configuration is too large: ${name}`);
    if (MONOREPO_PATTERN.test(await readFile(path, "utf8"))) {
      throw new StarterError("UNSAFE_PACKAGE", `Starter contains a local file/link/workspace dependency override: ${name}`);
    }
  });
}

async function assertNoServiceConfiguration(root: string): Promise<void> {
  const blocked = new Set(["data", "schemas", "opsvault", ".opsvault", "agents.yaml", "klozon.yaml"]);
  await walk(root, async (path, name) => {
    if (blocked.has(name.toLowerCase()) || /^klz(?:\.exe)?$/i.test(name)) {
      throw new StarterError("UNSAFE_PACKAGE", `Starter contains backend governance files not supported by npm create: ${name}`);
    }
    if (/\.env(?:\.|$)/i.test(name) && name !== ".env.example") {
      throw new StarterError("UNSAFE_PACKAGE", "Starter must not contain local environment secrets");
    }
  });
}

function replaceProjectPlaceholders(value: string, siteName: string, starter: ResolvedStarter): string {
  return value
    .replaceAll("{{SITE_NAME}}", siteName)
    .replaceAll("{{PROJECT_NAME}}", basename(siteName))
    .replaceAll("{{KLOZON_BASE_URL}}", "https://api.example.com")
    .replaceAll("{{KLOZON_SITE}}", "my-site")
    .replaceAll("{{STARTER_VERSION}}", starter.version);
}

async function replacePlaceholders(root: string, siteName: string, starter: ResolvedStarter): Promise<void> {
  const files: string[] = [];
  await walk(root, async (path) => {
    if ((await lstat(path)).isFile()) files.push(path);
  });
  for (const path of files) {
    const original = await readFile(path);
    if (original.includes(0)) continue;
    const updated = replaceProjectPlaceholders(original.toString("utf8"), siteName, starter);
    if (updated !== original.toString("utf8")) await writeFile(path, updated);
  }
}

async function configureProject(root: string, siteName: string, starter: ResolvedStarter): Promise<void> {
  const packagePath = resolve(root, "package.json");
  let packageJson: Record<string, unknown>;
  try {
    packageJson = JSON.parse(await readFile(packagePath, "utf8")) as Record<string, unknown>;
  } catch (error) {
    throw new StarterError("INVALID_MANIFEST", "Starter frontend has no valid package.json", undefined, { cause: error });
  }
  packageJson.name = siteName;
  packageJson.private = true;
  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  await writeFile(resolve(root, ".env.example"), [
    "# Public Klozon API endpoint; do not add admin tokens or secrets.",
    "KLOZON_BASE_URL=https://api.example.com",
    "KLOZON_SITE=my-site",
    "",
  ].join("\n"));
  await writeFile(resolve(root, ".klozon-starter.json"), `${JSON.stringify({
    schemaVersion: 1,
    id: starter.id,
    source: starter.source,
    requestedVersion: starter.requestedVersion,
    version: starter.version,
    integrity: starter.integrity,
  }, null, 2)}\n`);
}

export async function generateProject(options: ProjectOptions): Promise<GeneratedProject> {
  const target = resolve(options.targetDirectory);
  if (await nonemptyTarget(target)) {
    throw new StarterError("TARGET_NOT_EMPTY", `Target directory must be empty: ${target}`);
  }
  const parent = dirname(target);
  let createdParent = false;
  try {
    await mkdir(parent, { recursive: false, mode: 0o755 });
    createdParent = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const staging = resolve(parent, `.${basename(target)}.klozon-${process.pid}-${Date.now()}.tmp`);
  const extraction = `${staging}-package`;
  const siteName = (options.siteName ?? basename(target)).trim().toLowerCase();
  if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(siteName)) {
    throw new StarterError("INVALID_ARGUMENT", "Project name must be a valid lowercase npm package name");
  }
  try {
    await mkdir(staging, { recursive: false, mode: 0o700 });
    await extractTarGz(options.starter.data, extraction);
    const starter = await validateStarter(extraction, options.starter.version, options.framework ?? "astro");
    for (const entry of await readdir(starter.directory)) {
      await cp(resolve(starter.directory, entry), resolve(staging, entry), { recursive: true, force: false, errorOnExist: true, dereference: false, mode: 0 });
    }
    await replacePlaceholders(staging, siteName, options.starter);
    await configureProject(staging, siteName, options.starter);
    await assertNoMonorepoOverrides(staging);
    await assertNoServiceConfiguration(staging);
    await rename(staging, target);
    return { targetDirectory: target, lockFile: resolve(target, ".klozon-starter.json") };
  } catch (error) {
    await rm(staging, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
    await rm(extraction, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
    if (createdParent) await rm(parent, { recursive: false }).catch(() => undefined);
    throw asStarterError(error);
  } finally {
    await rm(extraction, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
  }
}
