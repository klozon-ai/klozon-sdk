import { readSSEStream, sanitizeSources } from "./client.js";

/** Translate the public SSE subset for the 2.1 widget at a site-owned proxy. */
export function legacyChatResponse(upstream: Response, workflow: boolean): Response {
  const headers = { "Cache-Control": "no-store" };
  if (!upstream.ok || !upstream.body || !upstream.headers.get("content-type")?.includes("text/event-stream")) {
    void upstream.body?.cancel();
    return new Response(null, { status: upstream.status >= 400 ? upstream.status : 502, headers });
  }
  const abort = new AbortController();
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        await readSSEStream(upstream, (event, data) => {
          if (event === "delta" && typeof data === "string") send(event, data);
          if (event === "sources" || event === "done") {
            const value = data as { id?: string; sources?: unknown };
            if (event === "sources") {
              const sources = sanitizeSources(value.sources)
                .filter(source => source.href)
                .map(({ name, href }) => ({ name, href }));
              send(event, { sources, workflow });
            } else {
              if (!value.id || typeof value.id !== "string") throw new Error("Missing id");
              send(event, { id: value.id });
            }
          }
        }, abort.signal);
      } catch {
        if (!abort.signal.aborted) send("error", { code: "INTERRUPTED" });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(body, { headers: { ...headers, "Content-Type": "text/event-stream" } });
}
