import { createHash } from "node:crypto";
import { StarterError } from "./errors.ts";

const SRI_PATTERN = /^sha(256|384|512)-([A-Za-z0-9+/]+={0,2})$/;

export function verifyIntegrity(data: Buffer, expected: string): void {
  const match = SRI_PATTERN.exec(expected);
  if (!match) throw new StarterError("MISSING_INTEGRITY", "Integrity must be a sha256-, sha384-, or sha512-base64 SRI value");
  const algorithm = `sha${match[1]}`;
  let supplied: Buffer;
  try {
    supplied = Buffer.from(match[2], "base64");
  } catch {
    throw new StarterError("MISSING_INTEGRITY", "Integrity contains invalid base64");
  }
  const actual = createHash(algorithm).update(data).digest();
  if (supplied.length !== actual.length || !supplied.equals(actual)) {
    throw new StarterError("INTEGRITY_MISMATCH", "Downloaded starter does not match its integrity digest");
  }
}

export function sha256Integrity(data: Buffer): string {
  return `sha256-${createHash("sha256").update(data).digest("base64")}`;
}
