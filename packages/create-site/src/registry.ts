import { maxSatisfying, valid as validVersion, validRange } from "semver";
import { parse as parseYaml } from "yaml";
import { parseTarGz } from "./archive.ts";
import { readCachedArtifact, defaultCacheDirectory, storeArtifact, type CachedArtifact } from "./cache.ts";
import { compatible, validIdentifier } from "./compat.ts";
import { StarterError } from "./errors.ts";
import { ENGINE_VERSION, SDK_VERSION } from "./manifest.ts";
import { assertRemoteUrl, fetchBuffer } from "./http.ts";

export const DEFAULT_STARTERS_URL = "https://raw.githubusercontent.com/klozon-ai/klozon-releases/main/starters.json";
export const DEFAULT_NPM_REGISTRY = "https://registry.npmjs.org";
// Must match the engine's `starter.maxCatalogBytes` default (65536) and the
// starter repository's `REGISTRY_MAX_BYTES`, so `npm create` never accepts a
// catalog that `klz init` would reject.
export const MAX_STARTERS_BYTES = 64 * 1024;
export const MAX_DOWNLOAD_BYTES = 32 * 1024 * 1024;
// Must match the engine's "1-32 starters" catalog rule and `REGISTRY_MAX_STARTERS`.
export const MAX_FEATURED_STARTERS = 32;

export interface Compatibility {
  engine: string;
  sdk: string;
}

export interface FeaturedStarter extends Compatibility {
  id: string;
  version: string;
  source: string;
  integrity: string;
  framework?: string;
  frameworks?: string[];
  styles?: string[];
  /** Capability requirements; `true` means the site must have it enabled. */
  capabilities?: Record<string, boolean>;
}

export interface FeaturedManifest {
  schemaVersion: 1;
  default: string;
  starters: FeaturedStarter[];
}

export interface ResolvedStarter extends CachedArtifact {
  source: string;
  requestedVersion: string;
  id: string;
  framework?: string;
}

export interface ResolveOptions {
  registry?: string;
  offline?: boolean;
  cacheDirectory?: string;
  integrity?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  maxDownloadBytes?: number;
  authToken?: string;
}

interface NpmPackument {
  "dist-tags"?: Record<string, unknown>;
  versions?: Record<string, { version?: unknown; dist?: { tarball?: unknown; integrity?: unknown } }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateRegistry(value: string | undefined): string {
  if (!value) return DEFAULT_NPM_REGISTRY;
  const url = assertRemoteUrl(value, "registry");
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol === "http:" && !loopback) {
    throw new StarterError("INVALID_REGISTRY", "npm registry must use HTTPS");
  }
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function validateFeaturedEntry(value: unknown): FeaturedStarter {
  if (!isRecord(value) || typeof value.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,127}$/.test(value.id) || typeof value.version !== "string" || !validVersion(value.version) || typeof value.source !== "string" || !value.source || typeof value.integrity !== "string" || !value.integrity || typeof value.engine !== "string" || !value.engine || typeof value.sdk !== "string" || !value.sdk) {
    throw new StarterError("INVALID_MANIFEST", "Featured starter has incomplete or invalid metadata");
  }
  // The engine rejects a catalog entry without frameworks, so an entry that
  // passes here must declare at least one.
  if (!Array.isArray(value.frameworks) || value.frameworks.length === 0 || value.frameworks.some((framework) => typeof framework !== "string" || !validIdentifier(framework))) {
    throw new StarterError("INVALID_MANIFEST", "Featured starter frameworks must be a nonempty array of valid declarative names");
  }
  if (value.capabilities !== undefined) {
    const capabilities = value.capabilities;
    if (!isRecord(capabilities) || Object.values(capabilities).some((required) => typeof required !== "boolean")) {
      throw new StarterError("INVALID_MANIFEST", "Featured starter capabilities must be a name-to-boolean mapping");
    }
    for (const name of Object.keys(capabilities)) {
      if (!validIdentifier(name)) {
        throw new StarterError("INVALID_MANIFEST", `Featured starter declares invalid capability ${JSON.stringify(name)}`);
      }
    }
  }
  return value as unknown as FeaturedStarter;
}

export function parseFeaturedManifest(data: Buffer): FeaturedManifest {
  if (data.length > MAX_STARTERS_BYTES) throw new StarterError("INVALID_MANIFEST", "Featured manifest is too large");
  let manifest: unknown;
  try {
    manifest = JSON.parse(data.toString("utf8"));
  } catch (error) {
    throw new StarterError("INVALID_MANIFEST", "Featured manifest is not valid JSON", undefined, { cause: error });
  }
  if (!isRecord(manifest) || manifest.schemaVersion !== 1 || !Array.isArray(manifest.starters) || manifest.starters.length === 0 || manifest.starters.length > MAX_FEATURED_STARTERS || typeof manifest.default !== "string") {
    throw new StarterError("UNSUPPORTED_MANIFEST", "Featured manifest has an unsupported schema or invalid shape");
  }
  const starters = manifest.starters.map(validateFeaturedEntry);
  if (new Set(starters.map((starter) => starter.id)).size !== starters.length) {
    throw new StarterError("INVALID_MANIFEST", "Featured manifest contains duplicate starter IDs");
  }
  if (!starters.some((starter) => starter.id === manifest.default)) {
    throw new StarterError("INVALID_MANIFEST", "Featured default does not match a starter");
  }
  return { schemaVersion: 1, default: manifest.default, starters };
}

export async function fetchFeaturedManifest(url = DEFAULT_STARTERS_URL, options: Pick<ResolveOptions, "fetch" | "timeoutMs"> = {}): Promise<FeaturedManifest> {
  const data = await fetchBuffer(url, { fetch: options.fetch, timeoutMs: options.timeoutMs, maxBytes: MAX_STARTERS_BYTES });
  return parseFeaturedManifest(data);
}

export function parseNpmSpecifier(specifier: string): { name: string; requestedVersion: string } {
  const match = /^(@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)(?:@(.+))?$/.exec(specifier);
  if (!match || specifier.startsWith(".") || specifier.includes("..") || specifier.length > 256) {
    throw new StarterError("INVALID_SOURCE", "Other accepts an npm package[@version-or-range] or HTTPS tarball URL");
  }
  const requestedVersion = match[2] ?? "latest";
  if (requestedVersion !== "latest" && !validVersion(requestedVersion) && !validRange(requestedVersion)) {
    throw new StarterError("INVALID_SOURCE", `Invalid npm version or range: ${requestedVersion}`);
  }
  return { name: match[1], requestedVersion };
}

function httpsSource(input: string): { source: string; requestedVersion: string } {
  const url = assertRemoteUrl(input, "HTTPS starter");
  if (url.protocol !== "https:") throw new StarterError("INVALID_SOURCE", "Other tarball URLs must use HTTPS");
  url.hash = "";
  const requestedVersion = url.searchParams.get("version");
  if (requestedVersion && !validVersion(requestedVersion)) {
    throw new StarterError("VERSION_MISMATCH", "HTTPS starter version must be an exact semantic version");
  }
  return { source: url.toString(), requestedVersion: requestedVersion ?? "latest" };
}

async function archiveVersion(data: Buffer): Promise<string> {
  const entries = await parseTarGz(data);
  const metadata = entries.find((entry) => entry.path === "template.yaml" && !entry.directory);
  if (!metadata?.data) throw new StarterError("INVALID_MANIFEST", "HTTPS starter has no template.yaml");
  const parsed = parseYaml(metadata.data.toString("utf8")) as unknown;
  if (!isRecord(parsed) || typeof parsed.version !== "string" || !validVersion(parsed.version)) {
    throw new StarterError("VERSION_MISMATCH", "HTTPS starter template.yaml must contain an exact version");
  }
  return parsed.version;
}

function npmMetadataUrl(registry: string, name: string): string {
  const encoded = name.startsWith("@") ? `@${encodeURIComponent(name.slice(1))}` : encodeURIComponent(name);
  return `${registry}/${encoded}`;
}

async function resolveNpm(name: string, requestedVersion: string, options: ResolveOptions): Promise<ResolvedStarter> {
  const cacheDirectory = options.cacheDirectory ?? defaultCacheDirectory();
  const source = `npm:${name}`;
  const exact = validVersion(requestedVersion);
  if (exact && options.integrity) {
    const cached = await readCachedArtifact(cacheDirectory, source, requestedVersion, exact, options.integrity);
    if (cached) return { ...cached, source, requestedVersion, id: name };
  }
  if (options.offline) {
    const cached = await readCachedArtifact(cacheDirectory, source, requestedVersion);
    if (!cached) throw new StarterError("OFFLINE_CACHE_MISS", `No cached ${name}@${requestedVersion}; remove --offline to download it`);
    return { ...cached, source, requestedVersion, id: name };
  }
  const registry = validateRegistry(options.registry);
  const raw = await fetchBuffer(npmMetadataUrl(registry, name), {
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    maxBytes: MAX_DOWNLOAD_BYTES,
    token: options.authToken,
  });
  let packument: NpmPackument;
  try {
    packument = JSON.parse(raw.toString("utf8")) as NpmPackument;
  } catch (error) {
    throw new StarterError("NETWORK_ERROR", "npm registry returned invalid package metadata", undefined, { cause: error });
  }
  const versions = packument.versions ?? {};
  const candidates = Object.keys(versions).filter((version) => validVersion(version));
  const distTag = requestedVersion === "latest" ? packument["dist-tags"]?.latest : undefined;
  if (requestedVersion === "latest" && (typeof distTag !== "string" || !validVersion(distTag))) {
    throw new StarterError("VERSION_MISMATCH", `npm package ${name} has no valid latest dist-tag`);
  }
  const version = requestedVersion === "latest" ? distTag as string : maxSatisfying(candidates, requestedVersion);
  if (!version) throw new StarterError("NOT_FOUND", `No npm version satisfies ${name}@${requestedVersion}`);
  const integrity = versions[version]?.dist?.integrity;
  const tarball = versions[version]?.dist?.tarball;
  if (typeof integrity !== "string" || !integrity) {
    throw new StarterError("MISSING_INTEGRITY", `npm metadata for ${name}@${version} has no integrity digest`);
  }
  if (options.integrity && options.integrity !== integrity) {
    throw new StarterError("INTEGRITY_MISMATCH", "Supplied integrity differs from npm registry integrity");
  }
  if (typeof tarball !== "string") throw new StarterError("INVALID_MANIFEST", `npm metadata for ${name}@${version} has no tarball URL`);
  const url = assertRemoteUrl(tarball, "npm tarball");
  const expectedRegistry = new URL(registry);
  if (url.protocol !== expectedRegistry.protocol || url.host !== expectedRegistry.host) {
    throw new StarterError("INVALID_SOURCE", "npm tarball must use the configured registry origin and transport");
  }
  const cached = await readCachedArtifact(cacheDirectory, source, requestedVersion, version, integrity);
  if (cached) return { ...cached, source, requestedVersion, id: name };
  const data = await fetchBuffer(url, {
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxDownloadBytes ?? MAX_DOWNLOAD_BYTES,
    token: options.authToken,
  });
  const artifact = await storeArtifact(cacheDirectory, source, requestedVersion, version, integrity, data);
  return { ...artifact, source, requestedVersion, id: name };
}

async function resolveHttps(input: string, options: ResolveOptions): Promise<ResolvedStarter> {
  const { source, requestedVersion } = httpsSource(input);
  if (!options.integrity) throw new StarterError("MISSING_INTEGRITY", "HTTPS starters require --integrity sha256-...");
  const cacheDirectory = options.cacheDirectory ?? defaultCacheDirectory();
  const exactVersion = validVersion(requestedVersion) ? requestedVersion : undefined;
  const cached = await readCachedArtifact(cacheDirectory, source, requestedVersion, exactVersion, options.integrity);
  if (cached) return { ...cached, source, requestedVersion, id: new URL(source).pathname.split("/").pop()?.replace(/\.(?:tgz|tar\.gz)$/, "") ?? "https-starter" };
  if (options.offline) throw new StarterError("OFFLINE_CACHE_MISS", "HTTPS starter is not in the offline cache");
  const data = await fetchBuffer(source, {
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxDownloadBytes ?? MAX_DOWNLOAD_BYTES,
    token: options.authToken,
  });
  const version = await archiveVersion(data);
  if (exactVersion && exactVersion !== version) {
    throw new StarterError("VERSION_MISMATCH", `HTTPS starter version ${version} does not match requested version ${exactVersion}`);
  }
  const artifact = await storeArtifact(cacheDirectory, source, requestedVersion, version, options.integrity, data);
  return { ...artifact, source, requestedVersion, id: new URL(source).pathname.split("/").pop()?.replace(/\.(?:tgz|tar\.gz)$/, "") ?? "https-starter" };
}

export async function resolveFeatured(starter: FeaturedStarter, options: ResolveOptions = {}): Promise<ResolvedStarter> {
  if (!validVersion(starter.version)) throw new StarterError("VERSION_MISMATCH", "Featured starter version is not exact");
  // Same compatibility rule as the engine's `remote.Compatible`, not semver
  // ranges: a catalog entry the engine would reject must not resolve here.
  if (!compatible(ENGINE_VERSION, starter.engine) || !compatible(SDK_VERSION, starter.sdk)) {
    throw new StarterError("INCOMPATIBLE_STARTER", "Featured starter is incompatible with this create-site release");
  }
  if (/^https?:\/\//i.test(starter.source) && !/^https:\/\//i.test(starter.source)) {
    const relative = new URL(starter.source);
    if (relative.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(relative.hostname)) throw new StarterError("INVALID_SOURCE", "Featured tarball must use HTTPS");
    return resolveLocalHttps(starter, options);
  }
  if (/^https:\/\//i.test(starter.source)) {
    const resolved = await resolveHttps(withVersion(starter.source, starter.version), { ...options, integrity: starter.integrity });
    return { ...resolved, id: starter.id };
  }
  if (/^npm:/i.test(starter.source)) {
    const npm = parseNpmSpecifier(starter.source.slice(4));
    if (npm.requestedVersion !== "latest" && npm.requestedVersion !== starter.version) {
      throw new StarterError("VERSION_MISMATCH", "Featured source version differs from its manifest version");
    }
    const resolved = await resolveNpm(npm.name, starter.version, { ...options, integrity: starter.integrity });
    return { ...resolved, id: starter.id };
  }
  const resolved = await resolveNpm(...featuredNpmArguments(starter), { ...options, integrity: starter.integrity });
  return { ...resolved, id: starter.id };
}

async function resolveLocalHttps(starter: FeaturedStarter, options: ResolveOptions): Promise<ResolvedStarter> {
  const url = new URL(starter.source);
  url.searchParams.set("version", starter.version);
  const data = await fetchBuffer(url, { fetch: options.fetch, timeoutMs: options.timeoutMs, maxBytes: options.maxDownloadBytes ?? MAX_DOWNLOAD_BYTES });
  const artifact = await storeArtifact(options.cacheDirectory ?? defaultCacheDirectory(), url.toString(), starter.version, starter.version, starter.integrity, data);
  return { ...artifact, source: url.toString(), requestedVersion: starter.version, id: starter.id };
}

function featuredNpmArguments(starter: FeaturedStarter): [string, string] {
  const parsed = parseNpmSpecifier(starter.source);
  if (parsed.requestedVersion !== "latest" && parsed.requestedVersion !== starter.version) {
    throw new StarterError("VERSION_MISMATCH", "Featured source version differs from its manifest version");
  }
  return [parsed.name, starter.version];
}

function withVersion(source: string, version: string): string {
  const url = new URL(source);
  if (!url.searchParams.has("version")) url.searchParams.set("version", version);
  return url.toString();
}

export async function resolveStarter(identifier: string, options: ResolveOptions = {}): Promise<ResolvedStarter> {
  if (!identifier || /[\s\0]/.test(identifier)) throw new StarterError("INVALID_SOURCE", "Starter identifier must be a nonempty npm or HTTPS source");
  if (/^[a-z][a-z0-9+.-]*:/i.test(identifier) && !identifier.startsWith("https:")) {
    throw new StarterError("INVALID_SOURCE", "Only npm package identifiers and HTTPS URLs are supported");
  }
  if (identifier.startsWith("https:")) return resolveHttps(identifier, options);
  const npm = parseNpmSpecifier(identifier);
  return resolveNpm(npm.name, npm.requestedVersion, options);
}

