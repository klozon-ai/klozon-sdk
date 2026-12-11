import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, rename, rm, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { env } from "node:process";
import { StarterError } from "./errors.ts";
import { verifyIntegrity } from "./integrity.ts";

interface CacheRecord {
  schemaVersion: 1;
  source: string;
  version: string;
  integrity: string;
  file: string;
}

export interface CachedArtifact {
  data: Buffer;
  version: string;
  integrity: string;
  fromCache: boolean;
}

export function defaultCacheDirectory(): string {
  if (env.KLZ_STARTER_CACHE) return env.KLZ_STARTER_CACHE;
  if (process.platform === "darwin") return join(homedir(), "Library", "Caches", "klozon", "starters");
  if (process.platform === "win32") return join(env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "klozon", "Cache", "starters");
  return join(env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "klozon", "starters");
}

function key(parts: string[]): string {
  return createHash("sha256").update(parts.join("\0")).digest("hex");
}

function artifactName(source: string, version: string, integrity: string): string {
  return `${key([source, version, integrity])}.tgz`;
}

function pointerName(source: string, requestedVersion: string): string {
  return `${key([source, requestedVersion])}.json`;
}

async function regularFile(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function readArtifact(cacheDirectory: string, file: string, integrity: string): Promise<Buffer> {
  const path = join(cacheDirectory, file);
  if (!(await regularFile(path))) throw new StarterError("OFFLINE_CACHE_MISS", "Cached starter is missing or is not a regular file");
  const data = await readFile(path);
  verifyIntegrity(data, integrity);
  return data;
}

export async function readCachedArtifact(
  cacheDirectory: string,
  source: string,
  requestedVersion: string,
  version?: string,
  integrity?: string,
): Promise<CachedArtifact | undefined> {
  if (version && integrity) {
    const file = artifactName(source, version, integrity);
    if (!(await regularFile(join(cacheDirectory, file)))) return undefined;
    return { data: await readArtifact(cacheDirectory, file, integrity), version, integrity, fromCache: true };
  }
  const pointer = join(cacheDirectory, pointerName(source, requestedVersion));
  if (!(await regularFile(pointer))) return undefined;
  let record: CacheRecord;
  try {
    record = JSON.parse(await readFile(pointer, "utf8")) as CacheRecord;
  } catch {
    throw new StarterError("OFFLINE_CACHE_MISS", "Cached starter metadata is invalid");
  }
  if (record.schemaVersion !== 1 || record.source !== source || record.version !== requestedVersion || record.file !== artifactName(source, record.version, record.integrity)) {
    throw new StarterError("OFFLINE_CACHE_MISS", "Cached starter metadata does not match the request");
  }
  return {
    data: await readArtifact(cacheDirectory, record.file, record.integrity),
    version: record.version,
    integrity: record.integrity,
    fromCache: true,
  };
}

async function atomicWrite(path: string, data: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = join(dirname(path), `.${key([path, String(process.pid), String(Date.now()), String(Math.random())])}.tmp`);
  let handle;
  try {
    handle = await open(temporary, "wx", 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(temporary, path);
  } finally {
    await handle?.close().catch(() => undefined);
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

export async function storeArtifact(
  cacheDirectory: string,
  source: string,
  requestedVersion: string,
  version: string,
  integrity: string,
  data: Buffer,
): Promise<CachedArtifact> {
  verifyIntegrity(data, integrity);
  await mkdir(cacheDirectory, { recursive: true, mode: 0o700 });
  const file = artifactName(source, version, integrity);
  const destination = join(cacheDirectory, file);
  if (!(await regularFile(destination))) await atomicWrite(destination, data);
  const record: CacheRecord = { schemaVersion: 1, source, version, integrity, file };
  await atomicWrite(join(cacheDirectory, pointerName(source, requestedVersion)), Buffer.from(`${JSON.stringify(record)}\n`));
  return { data, version, integrity, fromCache: false };
}


