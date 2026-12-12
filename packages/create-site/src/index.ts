export { StarterError, redactSecrets, type StarterErrorCode } from "./errors.ts";
export { DEFAULT_ARCHIVE_LIMITS, extractTarGz, parseTarGz, type ArchiveLimits } from "./archive.ts";
export { sha256Integrity, verifyIntegrity } from "./integrity.ts";
export { defaultCacheDirectory, readCachedArtifact, storeArtifact } from "./cache.ts";
export {
  DEFAULT_NPM_REGISTRY,
  DEFAULT_STARTERS_URL,
  MAX_FEATURED_STARTERS,
  MAX_STARTERS_BYTES,
  fetchFeaturedManifest,
  parseFeaturedManifest,
  parseNpmSpecifier,
  resolveFeatured,
  resolveStarter,
  type FeaturedManifest,
  type FeaturedStarter,
  type ResolveOptions,
  type ResolvedStarter,
} from "./registry.ts";
export { compatible, firstNonEmpty, validIdentifier } from "./compat.ts";
export { ENGINE_VERSION, SDK_VERSION, SUPPORTED_CAPABILITIES, validateStarter } from "./manifest.ts";
export { generateProject, type GeneratedProject, type ProjectOptions } from "./project.ts";

import { resolve } from "node:path";
import { env } from "node:process";
import { DEFAULT_STARTERS_URL, fetchFeaturedManifest, resolveFeatured, resolveStarter, type ResolveOptions, type ResolvedStarter } from "./registry.ts";
import { StarterError } from "./errors.ts";
import { generateProject, type GeneratedProject } from "./project.ts";

export interface CreateSiteOptions extends ResolveOptions {
  targetDirectory: string;
  starter?: string;
  startersUrl?: string;
  siteName?: string;
  framework?: string;
}

export async function createSite(options: CreateSiteOptions): Promise<GeneratedProject> {
  let starter: ResolvedStarter;
  if (options.starter && options.starter !== "Other") {
    starter = await resolveStarter(options.starter, options);
  } else {
    if (options.offline) throw new StarterError("OFFLINE_CACHE_MISS", "Offline creation requires --starter with a cached npm package or HTTPS artifact");
    const manifest = await fetchFeaturedManifest(options.startersUrl ?? env.KLOZON_STARTERS_URL ?? DEFAULT_STARTERS_URL, options);
    const selected = manifest.starters.find((entry) => entry.id === (options.starter ?? manifest.default));
    if (!selected) throw new StarterError("NOT_FOUND", "Selected starter is not in the featured manifest");
    starter = await resolveFeatured(selected, options);
  }
  return generateProject({
    targetDirectory: resolve(options.targetDirectory),
    siteName: options.siteName,
    framework: options.framework,
    starter,
  });
}
