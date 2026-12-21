// Run after building core. The disposable site never reads an existing workspace.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createKlozonClient } from "../packages/core/dist/index.js";

const cli = process.argv[2] ? resolve(process.argv[2]) : "klz";
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^(KLZ_|KLOZON_)/.test(key)));
const cwd = await mkdtemp(join(tmpdir(), "klz-sdk-headless-"));
const site = "sdk-check";
let processHandle;
try {
  execFileSync(cli, ["new", site, "--headless", "--git=false", "--format", "json"],
    { cwd, env, stdio: ["ignore", "ignore", "inherit"] });
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  socket.close();
  await once(socket, "close");

  const baseUrl = "http://127.0.0.1:" + port;
  processHandle = spawn(cli, ["serve", "--host", "127.0.0.1", "--port", String(port)],
    { cwd: join(cwd, site), env, stdio: ["ignore", "ignore", "inherit"] });
  await once(processHandle, "spawn");
  for (let i = 0; i < 100; i++) {
    assert.equal(processHandle.exitCode, null, "klz serve exited during startup");
    try {
      const response = await fetch(baseUrl + "/api/v1/contents/page?site=" + site,
        { signal: AbortSignal.timeout(500) });
      await response.body?.cancel();
      if (response.ok) break;
    } catch {
      // The local listener may still be starting.
    }
    await delay(50);
  }

  const client = createKlozonClient({ baseUrl, site });
  assert.deepEqual((await client.singleton("site_config")).data.capabilities, {});
  assert.equal((await client.get("page", "home")).data.slug, "home");
  await assert.rejects(client.chat({ message: "test" }), { code: "FEATURE_DISABLED" });
  console.log("Headless defaults and disabled chat verified against klz serve");
} finally {
  if (processHandle?.pid && processHandle.exitCode === null && !processHandle.signalCode) {
    const exited = once(processHandle, "exit");
    processHandle.kill();
    const deadline = setTimeout(() => processHandle.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(deadline);
  }
  await rm(cwd, { recursive: true, force: true });
}
