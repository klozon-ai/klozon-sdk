/** Use only from a trusted server process. Never serialize Agent credentials. */
export interface WorkflowObserverOptions {
  baseUrl: string;
  site: string;
  token: () => string | Promise<string>;
  agent?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface ObservationWindow {
  /** Inclusive RFC3339 instant with whole seconds. */
  since?: string;
  /** Exclusive RFC3339 instant with whole seconds. */
  until?: string;
  offset?: number;
  limit?: number;
}
export interface RunSelection extends ObservationWindow {
  run?: string;
  workflow?: string;
}
export interface MetricSelection extends RunSelection {
  metric?: string;
}
export interface WorkflowTransition {
  revision: number;
  at: number;
  operation: string;
  phase: string;
  actor?: string;
  step?: string;
  stepIndex: number;
  attempts: number;
  used: number;
  elapsedSeconds: number;
  reason?: string;
}
export interface WorkflowReport {
  workflow: string;
  digest: string;
  phase: string;
  runs: number;
  used: number;
  errors: number;
  retries: number;
  meanElapsedSeconds: number;
  snapshots: number;
}
export interface WorkflowMeasurement {
  runId: string;
  metric: string;
  unit: string;
  value: number;
  at: string;
  key: string;
}
export interface WorkflowPoint {
  workflow: string;
  digest: string;
  id: string;
  runId: string;
  actor: string;
  step?: string;
  metric: string;
  unit: string;
  value: number;
  observed: number;
  recorded: number;
}
export interface WorkflowSeries {
  workflow: string;
  digest: string;
  step?: string;
  metric: string;
  unit: string;
  count: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
}

export function createWorkflowObserver(options: WorkflowObserverOptions) {
  const base = options.baseUrl.replace(/\/+$/, "");
  const site = options.site.trim();
  if (!site) throw new Error("Missing workspace site");

  async function request<T>(path: string, filters: MetricSelection, input?: WorkflowMeasurement, summary = false): Promise<T> {
    const url = new URL(base + "/api/v1/workflows/" + path);
    url.searchParams.set("site", site);
    for (const key of ["since", "until", "run", "workflow", "metric", "limit", "offset"] as const) {
      const value = filters[key];
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    if (summary) url.searchParams.set("summary", "true");
    const token = await options.token();
    if (!token?.trim()) throw new Error("Missing Agent credential");
    const headers = new Headers({ Accept: "application/json", Authorization: "Bearer " + token });
    if (options.agent) headers.set("X-Klozon-Agent", options.agent);
    if (input) headers.set("Content-Type", "application/json");
    const response = await (options.fetch ?? fetch)(url.href, {
      method: input ? "POST" : "GET", headers,
      body: input ? JSON.stringify(input) : undefined,
      cache: "no-store", credentials: "omit", redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error?.code ?? "OBSERVATION_FAILED");
    return result.data as T;
  }

  return {
    history: (id: string, window: ObservationWindow = {}) =>
      request<WorkflowTransition[]>("history", { ...window, run: id }),
    report: (filter: RunSelection = {}) => request<WorkflowReport[]>("report", filter),
    metrics: (filter: MetricSelection = {}) => request<WorkflowPoint[]>("metrics", filter),
    summary: (filter: MetricSelection = {}) => request<WorkflowSeries[]>("metrics", filter, undefined, true),
    record: (point: WorkflowMeasurement) => request<WorkflowPoint>("metrics", {}, point),
  };
}
