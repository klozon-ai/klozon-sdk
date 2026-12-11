import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { intersects, validRange, valid as validVersion } from "semver";
import { StarterError } from "./errors.ts";

export const ENGINE_VERSION = "0.1.0";
export const SDK_VERSION = "0.1.0";
export const SUPPORTED_CAPABILITIES = ["auth", "commerce", "leadForm", "aiSupport"] as const;

interface FrameworkMetadata {
  version: string;
  directory: string;
  engine: string;
  sdk: string;
}

export interface TemplateMetadata {
  schemaVersion: 1;
  name: string;
  version: string;
  frameworks: Record<string, FrameworkMetadata>;
  manifest: string;
  capabilities?: string[] | Record<string, boolean>;
}

export interface ValidatedStarter {
  directory: string;
  metadata: TemplateMetadata;
  framework: FrameworkMetadata;
  manifestPath: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeRelativePath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && !value.startsWith("/") && !value.includes("\\") && !value.split("/").some((part) => !part || part === "." || part === "..");
}

function validateFieldTypes(fields: Record<string, unknown>, prefix: string): void {
  const allowed = new Set(["string", "text", "richtext", "media", "number", "integer", "boolean", "date", "datetime", "object", "array", "json", "any"]);
  for (const [name, type] of Object.entries(fields)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof type !== "string" || !allowed.has(type)) {
      throw new StarterError("INVALID_MANIFEST", `Invalid required field declaration: ${prefix}${name}`);
    }
  }
}

async function validateManifest(root: string, path: string): Promise<void> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new StarterError("INVALID_MANIFEST", "template.manifest.json is missing or invalid", undefined, { cause: error });
  }
  if (!isRecord(manifest) || typeof manifest.name !== "string" || !manifest.name.trim() || !isRecord(manifest.requires) || Object.keys(manifest.requires).length === 0) {
    throw new StarterError("INVALID_MANIFEST", "Manifest requires a nonempty name and requires object");
  }
  for (const [type, requirement] of Object.entries(manifest.requires)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(type) || !isRecord(requirement) || !isRecord(requirement.fields)) {
      throw new StarterError("INVALID_MANIFEST", `Invalid manifest requirements for ${type}`);
    }
    if (requirement.singleton !== undefined && typeof requirement.singleton !== "boolean") {
      throw new StarterError("INVALID_MANIFEST", `Invalid singleton declaration for ${type}`);
    }
    validateFieldTypes(requirement.fields, `${type}.`);
  }
}

function checkRange(range: string, actual: string, kind: string): void {
  if (!validRange(range) || !intersects(actual, range)) {
    throw new StarterError(kind === "engine" ? "INCOMPATIBLE_ENGINE" : "INCOMPATIBLE_SDK", `Starter ${kind} compatibility ${JSON.stringify(range)} does not support ${actual}`);
  }
}

export async function validateStarter(
  root: string,
  expectedVersion: string,
  frameworkName = "astro",
  supportedCapabilities: readonly string[] = SUPPORTED_CAPABILITIES,
): Promise<ValidatedStarter> {
  let metadata: unknown;
  try {
    metadata = parse(await readFile(join(root, "template.yaml"), "utf8"));
  } catch (error) {
    throw new StarterError("INVALID_MANIFEST", "template.yaml is missing or invalid", undefined, { cause: error });
  }
  if (!isRecord(metadata) || metadata.schemaVersion !== 1 || typeof metadata.name !== "string" || !metadata.name || typeof metadata.version !== "string") {
    throw new StarterError("UNSUPPORTED_MANIFEST", "Starter template.yaml must use schemaVersion 1 and declare name/version");
  }
  if (!validVersion(metadata.version) || metadata.version !== expectedVersion) {
    throw new StarterError("VERSION_MISMATCH", `Starter version ${String(metadata.version)} does not match resolved version ${expectedVersion}`);
  }
  if (!isRecord(metadata.frameworks) || !safeRelativePath(metadata.manifest)) {
    throw new StarterError("INVALID_MANIFEST", "Starter must declare a framework and safe manifest path");
  }
  const framework = metadata.frameworks[frameworkName];
  if (!isRecord(framework) || typeof framework.version !== "string" || !validVersion(framework.version) || !safeRelativePath(framework.directory) || typeof framework.engine !== "string" || typeof framework.sdk !== "string") {
    throw new StarterError("INVALID_MANIFEST", `Starter has no valid ${frameworkName} framework metadata`);
  }
  checkRange(framework.engine, ENGINE_VERSION, "engine");
  checkRange(framework.sdk, SDK_VERSION, "SDK");
  if (metadata.capabilities !== undefined) {
    const required = Array.isArray(metadata.capabilities)
      ? metadata.capabilities
      : isRecord(metadata.capabilities)
        ? Object.entries(metadata.capabilities).filter(([, required]) => required === true).map(([name]) => name)
        : null;
    if (!required || required.some((capability) => typeof capability !== "string")) {
      throw new StarterError("INVALID_MANIFEST", "Starter capabilities must be a string array");
    }
    const unsupported = required.filter((capability) => !supportedCapabilities.includes(capability));
    if (unsupported.length) throw new StarterError("INCOMPATIBLE_CAPABILITY", `Starter requires unsupported capabilities: ${unsupported.join(", ")}`, { capabilities: unsupported });
  }
  const directory = join(root, framework.directory);
  const manifestPath = metadata.manifest.startsWith(`${framework.directory}/`) ? join(root, metadata.manifest) : join(directory, metadata.manifest);
  await validateManifest(root, manifestPath);
  return { directory, metadata: metadata as unknown as TemplateMetadata, framework: framework as unknown as FrameworkMetadata, manifestPath };
}
