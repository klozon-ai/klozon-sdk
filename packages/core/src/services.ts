/** Compare a pinned public service receipt on a trusted server. Sends no Agent credential. */
export interface ServicePin {
  name: string;
  version: string;
  site: string;
  digest: string;
}
export interface ServiceHealth extends ServicePin {
  protocol: 1;
  ready: true;
}
export async function verifySiteService(
  origin: string, expected: ServicePin, transport: typeof fetch = fetch,
): Promise<ServiceHealth> {
  const url = new URL(origin);
  const loopback = ["127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("INVALID_SERVICE_ORIGIN");
  }
  url.pathname = "/.well-known/klz-service";
  const response = await transport(url.href, {
    headers: { Accept: "application/json" }, credentials: "omit", redirect: "error",
    cache: "no-store", signal: AbortSignal.timeout(3000),
  });
  if (response.status !== 200) throw new Error("SERVICE_UNAVAILABLE");
  const data = await response.json();
  if (data?.protocol !== 1 || data.ready !== true ||
      !expected.site || !expected.name || !expected.version || !/^sha256:[a-f0-9]{64}$/.test(expected.digest) ||
      data.name !== expected.name || data.version !== expected.version ||
      data.site !== expected.site || data.digest !== expected.digest) {
    throw new Error("SERVICE_MISMATCH");
  }
  return { protocol: 1, ready: true, name: data.name, site: data.site, version: data.version, digest: data.digest };
}
