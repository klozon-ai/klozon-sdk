import test from "node:test";
import assert from "node:assert/strict";
import { createWorkflowObserver } from "../src/observations.ts";

test("private workflow requests refresh credentials and isolate identities", async () => {
  const calls: Request[] = [];
  const api = createWorkflowObserver({
    site: "demo", baseUrl: "https://example.test/", agent: "reader",
    token: async () => "secret-" + calls.length,
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({ok: true, data: []});
    }
  });
  await api.history("r1", {limit: 3});
  await api.report({workflow: "flow"});
  await api.metrics({metric: "sample"});
  await api.summary({run: "r1", since: "2026-01-01T00:00:00Z"});
  const input = {runId: "r1", key: "sample-1", at: "2026-01-01T00:00:00Z", value: 0, unit: "items", metric: "sample"};
  await api.record(input);
  calls.forEach((req, i) => {
    assert.equal(req.headers.get("authorization"), "Bearer secret-" + i);
    assert.equal(req.headers.get("X-Klozon-Agent"), "reader");
    assert.equal(req.cache, "no-store");
    assert.equal(req.redirect, "error");
    assert.equal(req.credentials, "omit");
    assert.equal(new URL(req.url).searchParams.get("site"), "demo");
    assert.ok(!req.url.includes("secret"));
  });
  assert.match(calls[0].url, /workflows\/history.*run=r1.*limit=3/);
  assert.match(calls[1].url, /workflows\/report.*workflow=flow/);
  assert.match(calls[2].url, /workflows\/metrics.*metric=sample/);
  assert.match(calls[3].url, /summary=true/);
  assert.equal(calls[4].method, "POST");
  assert.deepEqual(await calls[4].json(), input);
});

test("workflow access propagates permission errors", async () => {
  const api = createWorkflowObserver({
    site: "demo", baseUrl: "https://example.test", token: () => "demo",
    fetch: async () => Response.json({ok: false, error: {code: "FORBIDDEN"}}, {status: 403}),
  });
  await assert.rejects(api.metrics(), /FORBIDDEN/);
});
