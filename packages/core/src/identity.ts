// Trusted server-side member identity helpers (Web Crypto API, zero external deps).
// Never call these helpers in browser bundles or pass secrets into module receipts/logs.

export type AuthProviderId =
  | "google"
  | "github"
  | "wechat"
  | "email_otp"
  | "sms_otp"
  | "password";

export interface AuthMethodDescriptor {
  id: AuthProviderId;
  capability: string;
  label: string;
}

export interface AuthMethodsDiscovery {
  enabled: boolean;
  canRegister: boolean;
  methods: AuthMethodDescriptor[];
}

const PROVIDER_CATALOG: readonly AuthMethodDescriptor[] = [
  { id: "google", capability: "authGoogle", label: "Google" },
  { id: "github", capability: "authGithub", label: "GitHub" },
  { id: "wechat", capability: "authWechat", label: "WeChat" },
  { id: "email_otp", capability: "authEmailOtp", label: "Email Code" },
  { id: "sms_otp", capability: "authSmsOtp", label: "SMS Code" },
  { id: "password", capability: "authPassword", label: "Password" },
];

/**
 * Computes the public method discovery response by intersecting site capabilities
 * with server-side configured providers. Never exposes secrets or missing env names.
 */
export function discoverAuthMethods(
  capabilities: Record<string, boolean | undefined>,
  configured: Partial<Record<AuthProviderId, boolean>>,
): AuthMethodsDiscovery {
  if (!capabilities.auth) {
    return { enabled: false, canRegister: false, methods: [] };
  }
  const methods = PROVIDER_CATALOG.filter(
    (entry) => Boolean(capabilities[entry.capability]) && Boolean(configured[entry.id]),
  );
  return {
    enabled: methods.length > 0,
    canRegister: methods.length > 0 && Boolean(capabilities.authRegister),
    methods,
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Generates a keyed irreversible lookup key for email or E.164 phone identifiers. */
export async function hashLookupKey(secret: string, namespace: string, value: string): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error("Lookup HMAC secret must be at least 16 characters");
  }
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`${namespace}:${value.trim().toLowerCase()}`),
  );
  return toHex(new Uint8Array(sig));
}

export interface PkceChallenge {
  state: string;
  verifier: string;
  challenge: string;
  method: "S256";
}

/** Generates high-entropy OAuth/OIDC state and PKCE S256 verifier/challenge pair. */
export async function createPkceChallenge(): Promise<PkceChallenge> {
  const stateBytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  const verifierBytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const verifier = toBase64Url(verifierBytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return {
    state: toBase64Url(stateBytes),
    verifier,
    challenge: toBase64Url(new Uint8Array(digest)),
    method: "S256",
  };
}

/** Hashes a password with PBKDF2-SHA256 (210,000 iterations) and random 16-byte salt. */
export async function hashPassword(password: string): Promise<string> {
  if (!password || password.length < 8 || password.length > 128) {
    throw new Error("Password must be 8..128 characters");
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 210_000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return `pbkdf2$210000$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

/** Constant-time password verification against a stored hashPassword() digest. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100_000) return false;
  const decode = (s: string) => {
    const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const salt = decode(parts[2]);
  const expected = decode(parts[3]);
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    expected.length * 8,
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}

interface OtpRecord {
  codeHash: string;
  purpose: string;
  expiresAt: number;
  attempts: number;
}

/**
 * In-memory single-use OTP challenge manager (for tests or single-instance edge).
 * Enforces purpose binding, 5-minute TTL, max 5 attempts, replacement on resend,
 * and atomic one-time consumption.
 */
export function createOtpStore(ttlMs = 300_000, maxAttempts = 5) {
  const records = new Map<string, OtpRecord>();

  async function sha256Hex(v: string): Promise<string> {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
    return toHex(new Uint8Array(digest));
  }

  return {
    async issue(targetKey: string, purpose: string, code: string, now = Date.now()): Promise<void> {
      records.set(`${purpose}:${targetKey}`, {
        codeHash: await sha256Hex(`${purpose}:${targetKey}:${code}`),
        purpose,
        expiresAt: now + ttlMs,
        attempts: 0,
      });
    },
    async verify(targetKey: string, purpose: string, code: string, now = Date.now()): Promise<boolean> {
      const key = `${purpose}:${targetKey}`;
      const rec = records.get(key);
      if (!rec || rec.purpose !== purpose || now > rec.expiresAt) {
        records.delete(key);
        return false;
      }
      rec.attempts += 1;
      const actual = await sha256Hex(`${purpose}:${targetKey}:${code}`);
      const ok = timingSafeEqual(new TextEncoder().encode(actual), new TextEncoder().encode(rec.codeHash));
      if (ok || rec.attempts >= maxAttempts) {
        records.delete(key);
      }
      return ok;
    },
  };
}

/** Formats a minimal-scope HttpOnly/Secure/SameSite session cookie header. */
export function buildSessionCookie(name: string, value: string, maxAgeSeconds: number): string {
  const safeMaxAge = Math.max(0, Math.floor(maxAgeSeconds));
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${safeMaxAge}`;
}
