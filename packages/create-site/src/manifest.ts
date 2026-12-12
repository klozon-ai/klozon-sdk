import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { valid as validVersion } from "semver";
import { compatible, firstNonEmpty, validIdentifier } from "./compat.ts";
import { StarterError } from "./errors.ts";

export const ENGINE_VERSION = "0.1.0";
export const SDK_VERSION = "0.1.0";

/**
 * Legacy capability allowlist.
 *
 * Capability names are data: the engine validates them with
 * `naming.ValidIdentifier` and keeps no whitelist, so this list is no longer
 * enforced by default. It stays exported for callers that deliberately pass it
 * as `validateStarter(..., supportedCapabilities)`.
 *
 * @deprecated Pass an explicit allowlist only when a caller really wants one.
 */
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
  /** Capability requirements; `true` means the site must have it enabled. */
  capabilities?: Record<string, boolean>;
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

/**
 * Capabilities must be a `name: boolean` mapping in both template.yaml and
 * template.manifest.json. The engine unmarshals them into `map[string]bool`, so
 * a YAML/JSON array is rejected there and must be rejected here too.
 */
function assertCapabilityMap(value: unknown, source: string): asserts value is Record<string, boolean> {
  if (!isRecord(value) || Object.values(value).some((required) => typeof required !== "boolean")) {
    throw new StarterError("INVALID_MANIFEST", `Starter capabilities in ${source} must be a name-to-boolean mapping`);
  }
}

async function readManifest(path: string): Promise<Record<string, unknown>> {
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
  // Optional manifest-level declarations take precedence over the framework and
  // template-level ones, exactly as `internal/starter/remote` resolves them.
  if (manifest.engine !== undefined && typeof manifest.engine !== "string") {
    throw new StarterError("INVALID_MANIFEST", "Manifest engine must be a version range string");
  }
  if (manifest.sdk !== undefined && typeof manifest.sdk !== "string") {
    throw new StarterError("INVALID_MANIFEST", "Manifest sdk must be a version range string");
  }
  if (manifest.capabilities !== undefined) {
    assertCapabilityMap(manifest.capabilities, "template.manifest.json");
  }
  return manifest;
}

function assertCompatibility(range: string, actual: string, kind: "engine" | "sdk"): void {
  if (!compatible(actual, range)) {
    throw new StarterError(
      kind === "engine" ? "INCOMPATIBLE_ENGINE" : "INCOMPATIBLE_SDK",
      `Starter ${kind} compatibility ${JSON.stringify(range)} does not support ${actual}`,
    );
  }
}

/**
 * Validates an extracted starter package.
 *
 * @param supportedCapabilities optional legacy allowlist. Omitted by default
 * because capability names are data; when passed, unknown names are still
 * rejected with `INCOMPATIBLE_CAPABILITY`.
 */
export async function validateStarter(
  root: string,
  expectedVersion: string,
  frameworkName = "astro",
  supportedCapabilities?: readonly string[],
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
  for (const name of Object.keys(metadata.frameworks)) {
    if (!validIdentifier(name)) {
      throw new StarterError("INVALID_FRAMEWORK", `Starter declares invalid framework name ${JSON.stringify(name)}`);
    }
  }

  if (!validIdentifier(frameworkName)) {
    throw new StarterError("INVALID_FRAMEWORK", `Requested framework ${JSON.stringify(frameworkName)} is not a valid declarative name`);
  }
  const framework = metadata.frameworks[frameworkName];
  if (!isRecord(framework) || typeof framework.version !== "string" || !validVersion(framework.version) || !safeRelativePath(framework.directory) || typeof framework.engine !== "string" || typeof framework.sdk !== "string") {
    throw new StarterError("INCOMPATIBLE_FRAMEWORK", `Starter has no valid ${frameworkName} framework metadata`);
  }

  const directory = join(root, framework.directory);
  const manifestPath = metadata.manifest.startsWith(`${framework.directory}/`) ? join(root, metadata.manifest) : join(directory, metadata.manifest);
  const manifest = await readManifest(manifestPath);

  // Manifest-level ranges win over the framework-level ones, and an empty range
  // is incompatible, matching the engine's `Compatible`.
  assertCompatibility(firstNonEmpty(manifest.engine as string | undefined, framework.engine), ENGINE_VERSION, "engine");
  assertCompatibility(firstNonEmpty(manifest.sdk as string | undefined, framework.sdk), SDK_VERSION, "sdk");

  let capabilities: Record<string, boolean> = {};
  if (isRecord(manifest.capabilities) && Object.keys(manifest.capabilities).length > 0) {
    capabilities = manifest.capabilities as Record<string, boolean>;
  } else if (metadata.capabilities !== undefined) {
    assertCapabilityMap(metadata.capabilities, "template.yaml");
    capabilities = metadata.capabilities;
  }

  for (const name of Object.keys(capabilities)) {
    if (!validIdentifier(name)) {
      throw new StarterError("INVALID_CAPABILITY", `Starter declares invalid capability ${JSON.stringify(name)}`);
    }
  }
  if (supportedCapabilities) {
    const unsupported = Object.keys(capabilities).filter((capability) => !supportedCapabilities.includes(capability));
    if (unsupported.length) {
      throw new StarterError("INCOMPATIBLE_CAPABILITY", `Starter requires unsupported capabilities: ${unsupported.join(", ")}`, { capabilities: unsupported });
    }
  }

  return { directory, metadata: metadata as unknown as TemplateMetadata, framework: framework as unknown as FrameworkMetadata, manifestPath };
}
