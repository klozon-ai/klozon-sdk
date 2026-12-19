import { createWorkflowObserver } from "./observations.js";
import type { MetricSelection, RunSelection, WorkflowObserverOptions } from "./observations.js";

export type FleetResult<T> =
  | { site: string; ok: true; data: T }
  | { site: string; ok: false; code: "CREDENTIAL_UNAVAILABLE" | "SHARED_CREDENTIAL" | "REQUEST_FAILED" };

async function bounded<A, B>(inputs: A[], limit: number, operation: (item: A, index: number) => Promise<B>) {
  const results = new Array<B>(inputs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, inputs.length) }, async () => {
    while (next < inputs.length) {
      const index = next++;
      results[index] = await operation(inputs[index], index);
    }
  }));
  return results;
}

async function getToken(target: WorkflowObserverOptions) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<string>(resolve => {
      timer = setTimeout(() => resolve(""), target.timeoutMs ?? 15000);
    });
    return (await Promise.race([target.token(), timeout])).trim();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/** Trusted server-side inventory. No credential forwarding between sites or mutation methods. */
export function createWorkflowFleet(inventory: readonly WorkflowObserverOptions[], parallel = 4) {
  if (!Number.isInteger(parallel) || parallel < 1 || parallel > 32 || !inventory.length)
    throw new Error("Expected a nonempty fleet and parallelism from 1 to 32");
  const seen = new Set<string>();
  const sites = inventory.map(input => {
    const site = input.site.trim();
    if (!site || seen.has(site)) throw new Error("Missing or duplicate site");
    seen.add(site);
    const url = new URL(input.baseUrl);
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== "https:" && !(url.protocol === "http:" && local)))
      throw new Error("Expected a trusted HTTPS origin or local loopback HTTP");
    if (input.timeoutMs !== undefined && (!Number.isInteger(input.timeoutMs) || input.timeoutMs <= 0 || input.timeoutMs > 2147483647))
      throw new Error("Invalid timeout");
    return { ...input, site };
  });

  async function collect<T>(read: (client: ReturnType<typeof createWorkflowObserver>) => Promise<T>) {
    // Resolve credentials anew and reject reuse before contacting any endpoint.
    const tokens = await bounded(sites, parallel, getToken);
    const distinct = new Set<string>();
    const duplicates = new Set<string>();
    for (const token of tokens) {
      if (distinct.has(token)) duplicates.add(token);
      distinct.add(token);
    }
    return bounded(sites, parallel, async (target, index): Promise<FleetResult<T>> => {
      const site = target.site;
      const token = tokens[index];
      if (!token) return {site, ok: false, code: "CREDENTIAL_UNAVAILABLE"};
      if (duplicates.has(token)) return {site, ok: false, code: "SHARED_CREDENTIAL"};
      try {
        const client = createWorkflowObserver({ ...target, token: () => token });
        return {site, ok: true, data: await read(client)};
      } catch {
        return {site, ok: false, code: "REQUEST_FAILED"};
      }
    });
  }

  return {
    report: (filter: RunSelection = {}) => collect(client => client.report(filter)),
    summary: (filter: MetricSelection = {}) => collect(client => client.summary(filter)),
  };
}
