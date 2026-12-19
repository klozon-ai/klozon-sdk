import test from "node:test";
import assert from "node:assert/strict";
import {verifySiteService} from "../src/services.ts";

test("discovery matches the pinned site and contract without ambient credentials", async () => {
  const pin = {site:"example",name:"example",version:"1",digest:"sha256:"+"0".repeat(64)};
  const transport: typeof fetch = async (url, init) => {
    const req = new Request(url,init);
    assert.equal(req.credentials,"omit");
    assert.equal(req.redirect,"error");
    assert.equal(req.headers.has("Authorization"),false);
    assert.equal(new URL(req.url).pathname,"/.well-known/klz-service");
    return Response.json({...pin,ready:true,protocol:1,extra:"discarded"});
  };
  assert.deepEqual(await verifySiteService("https://example.invalid",pin,transport),{...pin,ready:true,protocol:1});
  await assert.rejects(verifySiteService("http://example.invalid",pin,transport),/ORIGIN/);
  await assert.rejects(verifySiteService("https://example.invalid",{...pin,site:"other"},transport),/MISMATCH/);
  await assert.rejects(verifySiteService("https://example.invalid",pin,async()=>new Response("",{status:503})),/UNAVAILABLE/);
});
