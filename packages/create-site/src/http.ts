import { StarterError } from "./errors.ts";

export interface FetchOptions {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  maxBytes: number;
  token?: string;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;

export function assertRemoteUrl(value: string | URL, kind = "source"): URL {
  let url: URL;
  try {
    url = value instanceof URL ? new URL(value) : new URL(value);
  } catch {
    throw new StarterError("INVALID_SOURCE", `Invalid ${kind} URL`);
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new StarterError("INVALID_SOURCE", `${kind} must use HTTPS (HTTP is allowed only on loopback)`);
  }
  if (url.username || url.password) {
    throw new StarterError("INVALID_SOURCE", `${kind} URL must not contain credentials`);
  }
  return url;
}

export async function fetchBuffer(input: string | URL, options: FetchOptions): Promise<Buffer> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let url = assertRemoteUrl(input);

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("request timed out")), timeoutMs);
    try {
      const headers = new Headers({ accept: "application/octet-stream, application/json;q=0.9" });
      if (options.token && redirects === 0) headers.set("authorization", `Bearer ${options.token}`);
      const response = await fetchImpl(url, {
        headers,
        redirect: "manual",
        signal: controller.signal,
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) throw new StarterError("NETWORK_ERROR", "Redirect is missing a Location header");
        if (redirects === MAX_REDIRECTS) throw new StarterError("NETWORK_ERROR", "Too many redirects");
        url = assertRemoteUrl(new URL(location, url), "redirect");
        continue;
      }
      if (response.status === 404) throw new StarterError("NOT_FOUND", `Remote resource was not found: ${url.origin}${url.pathname}`);
      if (!response.ok) throw new StarterError("NETWORK_ERROR", `Remote request failed with HTTP ${response.status}`);
      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (contentLength > options.maxBytes) {
        await response.body?.cancel();
        throw new StarterError("DOWNLOAD_TOO_LARGE", `Remote response exceeds ${options.maxBytes} bytes`);
      }
      if (!response.body) throw new StarterError("NETWORK_ERROR", "Remote response has no body");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > options.maxBytes) {
          await reader.cancel();
          throw new StarterError("DOWNLOAD_TOO_LARGE", `Remote response exceeds ${options.maxBytes} bytes`);
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks, total);
    } catch (error) {
      if (error instanceof StarterError) throw error;
      if (controller.signal.aborted) {
        throw new StarterError("DOWNLOAD_TIMEOUT", `Remote request timed out after ${timeoutMs}ms`, undefined, { cause: error });
      }
      throw new StarterError("NETWORK_ERROR", "Remote request failed", undefined, { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }
  throw new StarterError("NETWORK_ERROR", "Too many redirects");
}
