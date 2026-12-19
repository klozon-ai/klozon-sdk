import test from "node:test";
import assert from "node:assert/strict";
import { createArtifactReader } from "../src/artifacts.ts";

test("artifact bytes must match the selected receipt", async () => {
  const api = createArtifactReader({baseUrl:"https://test.invalid", site:"sample", token:()=>"private",
    fetch:async (url, init) => {
      const req = new Request(url,init);
      assert.equal(req.redirect,"error");
      assert.equal(req.cache,"no-store");
      assert.ok(!req.url.includes("private"));
      assert.equal(req.headers.get("authorization"),"Bearer private");
      return new Response("abc");
    }});
  const receipt={id:"sample",size:3,digest:"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"};
  assert.equal(new TextDecoder().decode(await api.read(receipt)),"abc");
  await assert.rejects(api.read({...receipt,size:2}),/ARTIFACT_MISMATCH/);
});
