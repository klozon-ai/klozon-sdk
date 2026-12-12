export type StarterErrorCode =
  | "INVALID_ARGUMENT"
  | "INVALID_SOURCE"
  | "INVALID_REGISTRY"
  | "INVALID_MANIFEST"
  | "UNSUPPORTED_MANIFEST"
  | "MISSING_INTEGRITY"
  | "INTEGRITY_MISMATCH"
  | "VERSION_MISMATCH"
  | "INCOMPATIBLE_STARTER"
  | "UNSAFE_PACKAGE"
  | "UNSAFE_ARCHIVE"
  | "UNSAFE_ARCHIVE_PATH"
  | "UNSAFE_ARCHIVE_LINK"
  | "INCOMPATIBLE_ENGINE"
  | "INCOMPATIBLE_SDK"
  | "INCOMPATIBLE_CAPABILITY"
  | "INVALID_CAPABILITY"
  | "INVALID_FRAMEWORK"
  | "INCOMPATIBLE_FRAMEWORK"
  | "ARCHIVE_TOO_LARGE"
  | "DOWNLOAD_TOO_LARGE"
  | "DOWNLOAD_TIMEOUT"
  | "NETWORK_ERROR"
  | "NOT_FOUND"
  | "OFFLINE_CACHE_MISS"
  | "TARGET_NOT_EMPTY"
  | "GENERATION_FAILED";

export class StarterError extends Error {
  readonly code: StarterErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: StarterErrorCode, message: string, details?: Record<string, unknown>, options?: ErrorOptions) {
    super(redactSecrets(message), options);
    this.name = "StarterError";
    this.code = code;
    this.details = details;
  }
}

export function redactSecrets(value: string): string {
  return value
    .replace(/(https?:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .replace(/([?&](?:access_?token|auth|key|token|signature|sig|x-amz-signature)=)[^\s&#]+/gi, "$1[redacted]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]");
}

export function asStarterError(error: unknown, fallbackCode: StarterErrorCode = "GENERATION_FAILED"): StarterError {
  if (error instanceof StarterError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new StarterError(fallbackCode, message, undefined, { cause: error });
}
