import type { WorkflowObserverOptions } from "./observations.js";

export interface RunArtifact {
  id: string;
  storage: "database" | "object";
  run: string;
  step: string;
  producer: string;
  name: string;
  version: number;
  digest: string;
  size: number;
  mediaType: string;
  created: number;
  expires: number;
}

/** Private server-side reader. The caller chooses a trusted metadata receipt. */
export function createArtifactReader(options: WorkflowObserverOptions) {
  if (!options.site.trim()) throw new Error("Missing site");
  async function request(selector: "run" | "id", value: string) {
    const url = new URL(options.baseUrl.replace(/\/+$/, "") + "/api/v1/workflows/artifacts");
    url.searchParams.set("site", options.site);
    url.searchParams.set(selector, value);
    const token = await options.token();
    if (!token?.trim()) throw new Error("Missing Agent credential");
    const headers = new Headers({ Authorization: "Bearer " + token });
    if (options.agent) headers.set("X-Klozon-Agent", options.agent);
    const response = await (options.fetch ?? fetch)(url.href, {
      headers, credentials: "omit", cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
    });
    if (!response.ok) throw new Error("ARTIFACT_UNAVAILABLE");
    return response;
  }
  return {
    async list(run: string): Promise<RunArtifact[]> {
      const body = await (await request("run", run)).json();
      if (!body.ok || !Array.isArray(body.data)) throw new Error("Invalid artifact list");
      return body.data;
    },
    async read(receipt: Pick<RunArtifact, "id" | "size" | "digest">): Promise<Uint8Array> {
      const response = await request("id", receipt.id);
      const bytes = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const digest = Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
      if (digest !== receipt.digest || bytes.byteLength !== receipt.size) throw new Error("ARTIFACT_MISMATCH");
      return new Uint8Array(bytes);
    },
  };
}
