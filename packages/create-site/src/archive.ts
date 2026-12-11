import { createGunzip } from "node:zlib";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { StarterError } from "./errors.ts";

export interface ArchiveLimits {
  maxArchiveBytes: number;
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxArchiveBytes: 128 * 1024 * 1024,
  maxFiles: 2_000,
  maxFileBytes: 32 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
};

interface TarEntry {
  path: string;
  data?: Buffer;
  directory: boolean;
}

function unsafe(message: string): never {
  throw new StarterError("UNSAFE_ARCHIVE", message);
}

function unsafePath(message: string): never {
  throw new StarterError("UNSAFE_ARCHIVE_PATH", message);
}

function checksum(header: Buffer): number {
  let sum = 0;
  for (let index = 0; index < header.length; index += 1) {
    sum += index >= 148 && index < 156 ? 32 : header[index];
  }
  return sum;
}

function numberField(buffer: Buffer): number {
  if (buffer[0] & 0x80) unsafe("Base-256 tar sizes are not supported");
  const text = buffer.toString("utf8").replace(/\0.*$/s, "").trim();
  if (!text) return 0;
  if (!/^[0-7]+$/.test(text)) unsafe("Tar header contains an invalid numeric field");
  const value = Number.parseInt(text, 8);
  if (!Number.isSafeInteger(value)) unsafe("Tar size is too large");
  return value;
}

function textField(buffer: Buffer): string {
  return buffer.toString("utf8").replace(/^[\s\S]*?(?=[^\x00])/, "").replace(/[\x00]+$/g, "");
}

function cleanPath(rawPath: string): string {
  if (!rawPath || rawPath.length > 1_024) unsafe("Archive contains an empty or oversized path");
  if ([...rawPath].some((character) => character.charCodeAt(0) === 0 || character.charCodeAt(0) === 92)) unsafe("Archive contains an unsafe path");
  if (rawPath.startsWith("/") || (rawPath.length >= 2 && /[A-Za-z]/.test(rawPath[0]) && rawPath[1] === ":")) unsafePath("Archive contains an absolute path");
  if (rawPath === "package/" || rawPath === "package") return "";
  const segments = rawPath.split("/");
  if (segments.some((part) => !part || part === "." || part === "..")) unsafePath("Archive contains a path traversal entry");
  if (segments[0] !== "package" || segments.length < 2) unsafe("Archive entries must have the single package/ prefix");
  return segments.slice(1).join("/");
}

function parsePax(data: Buffer): Record<string, string> {
  const result: Record<string, string> = {};
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(32, offset);
    if (space === -1) unsafe("Invalid PAX record");
    const lengthText = data.toString("ascii", offset, space);
    if (!/^[1-9][0-9]*$/.test(lengthText)) unsafe("Invalid PAX record length");
    const length = Number(lengthText);
    const end = offset + length;
    if (end > data.length || data[end - 1] !== 10) unsafe("Truncated PAX record");
    const equals = data.indexOf(61, space + 1);
    if (equals === -1 || equals >= end - 1) unsafe("Invalid PAX field");
    result[data.toString("utf8", space + 1, equals)] = data.toString("utf8", equals + 1, end - 1);
    offset = end;
  }
  return result;
}

export async function gunzipBounded(data: Buffer, maxBytes: number): Promise<Buffer> {
  const gunzip = createGunzip();
  const chunks: Buffer[] = [];
  let total = 0;
  gunzip.on("data", (chunk: Buffer) => {
    total += chunk.length;
    if (total > maxBytes) gunzip.destroy(new StarterError("ARCHIVE_TOO_LARGE", `Expanded archive exceeds ${maxBytes} bytes`));
    else chunks.push(chunk);
  });
  try {
    await pipeline(Readable.from(data), gunzip);
  } catch (error) {
    if (error instanceof StarterError) throw error;
    throw new StarterError("UNSAFE_ARCHIVE", "Starter is not a valid gzip archive", undefined, { cause: error });
  }
  return Buffer.concat(chunks, total);
}

export async function parseTarGz(data: Buffer, limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS): Promise<TarEntry[]> {
  const tar = await gunzipBounded(data, limits.maxArchiveBytes);

  const entries: TarEntry[] = [];
  const paths = new Set<string>();
  const directories = new Set<string>();
  let totalBytes = 0;
  let offset = 0;
  let pax: Record<string, string> = {};
  let sawEnd = false;
  while (offset < tar.length) {
    if (offset + 512 > tar.length) unsafe("Truncated tar header");
    const header = tar.subarray(offset, offset + 512);
    offset += 512;
    if (header.every((byte) => byte === 0)) {
      sawEnd = true;
      break;
    }
    const magic = header.toString("ascii", 257, 263);
    if (magic !== "ustar\0" && magic !== "ustar ") unsafe("Unsupported tar format");
    const declaredChecksum = numberField(header.subarray(148, 156));
    if (checksum(header) !== declaredChecksum) unsafe("Tar header checksum mismatch");
    const size = numberField(header.subarray(124, 136));
    const type = header[156];
    const rawName = textField(header.subarray(0, 100));
    const prefix = textField(header.subarray(345, 500));
    const rawPath = prefix ? `${prefix}/${rawName}` : rawName;
    if (offset + size > tar.length) unsafe("Truncated tar entry");
    const contents = tar.subarray(offset, offset + size);
    offset += Math.ceil(size / 512) * 512;
    if (offset > tar.length) unsafe("Truncated tar padding");

    if (type === 120) {
      pax = parsePax(contents);
      continue;
    }
    if (type === 103) unsafe("Global PAX headers are not supported");
    if (type === 76 || type === 75) unsafe("GNU long path entries are not supported");
    if (type === 49 || type === 50) throw new StarterError("UNSAFE_ARCHIVE_LINK", "Archive links are not allowed");
    if (type !== 0 && type !== 48 && type !== 53) unsafe("Archive contains a non-regular entry");

    const path = cleanPath(pax.path ?? rawPath);
    if (!path) {
      if (type !== 53 || size !== 0) unsafe("Archive package root must be a directory");
      pax = {};
      continue;
    }
    if (pax.linkpath) throw new StarterError("UNSAFE_ARCHIVE_LINK", "Archive links are not allowed");
    if (pax.size !== undefined) {
      if (!/^[0-9]+$/.test(pax.size) || Number(pax.size) !== size) unsafe("PAX size does not match the tar header");
    }
    pax = {};
    if (directories.has(path) || paths.has(path)) unsafe("Archive contains a duplicate path");
    if (directories.size + paths.size >= limits.maxFiles) {
      throw new StarterError("ARCHIVE_TOO_LARGE", `Archive contains more than ${limits.maxFiles} entries`);
    }
    if (type === 53) {
      if (size !== 0) unsafe("Archive directory entry contains data");
      directories.add(path);
      entries.push({ path, directory: true });
      continue;
    }
    if (size > limits.maxFileBytes) throw new StarterError("ARCHIVE_TOO_LARGE", `Archive file exceeds ${limits.maxFileBytes} bytes`);
    totalBytes += size;
    if (totalBytes > limits.maxTotalBytes) throw new StarterError("ARCHIVE_TOO_LARGE", `Archive files exceed ${limits.maxTotalBytes} bytes`);
    paths.add(path);
    entries.push({ path, data: Buffer.from(contents), directory: false });
  }
  if (!sawEnd || entries.length === 0) unsafe("Archive is empty or incomplete");
  return entries;
}

function isInside(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !path.startsWith(sep));
}

export async function extractTarGz(data: Buffer, destination: string, limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS): Promise<void> {
  const entries = await parseTarGz(data, limits);
  const root = resolve(destination);
  await mkdir(root, { recursive: false, mode: 0o700 });
  for (const entry of entries) {
    const target = resolve(root, entry.path);
    if (!isInside(root, target)) unsafe("Archive path escapes its extraction root");
    const parent = dirname(target);
    const realRoot = await realpath(root);
    const realParent = await realpath(parent).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      await mkdir(parent, { recursive: true, mode: 0o700 });
      return realpath(parent);
    });
    if (!isInside(realRoot, realParent)) unsafe("Archive path traverses a symbolic link");
    try {
      const info = await lstat(target);
      if (info.isSymbolicLink() || (entry.directory && !info.isDirectory()) || (!entry.directory && !info.isFile())) {
        unsafe("Archive contains conflicting filesystem entries");
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (entry.directory) await mkdir(target, { recursive: false, mode: 0o755 });
    else await writeFile(target, entry.data!, { flag: "wx", mode: 0o644 });
  }
}
