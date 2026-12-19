import assert from "node:assert/strict";
import test from "node:test";
import { createWorkflowFleet } from "../dist/index.js";

test("fleet reads pin sites and isolate errors and credentials", async () => {
  const requests = [];
  let active = 0, peak = 0, cycle = 0;
  const sites = ["one", "two", "three"].map(site => ({
    site, baseUrl: "https://" + site + ".example.test",
    token: () => site + cycle,
    fetch: async (url, init) => {
      active++;
      peak = Math.max(peak, active);
      requests.push(new Request(url, init));
      await new Promise(resolve => setTimeout(resolve, 10));
      active--;
      if (site === "two") throw new Error("private transport failure");
      return Response.json({ok:true, data:[{runs:1}]});
    },
  }));
  const client = createWorkflowFleet(sites, 2);
  sites[0].baseUrl = "https://other.test";
  const result = await client.report({site:"override"});
  assert.equal(peak, 2);
  assert.deepEqual(result.map(r => r.ok), [true,false,true]);
  assert.deepEqual(result[1], {site:"two",ok:false,code:"REQUEST_FAILED"});
  assert.equal(client.record, undefined);
  cycle++;
  await client.summary({metric:"sample"});
  assert.equal(requests.length,6);
  for (const [i,r] of requests.entries()) {
    const u = new URL(r.url);
    const site = u.hostname.split(".")[0];
    assert.equal(u.searchParams.get("site"),site);
    assert.equal(r.headers.get("authorization"),"Bearer " + site + (i < 3 ? 0 : 1));
    assert.equal(r.redirect,"error");
    assert.equal(r.cache,"no-store");
    if (i >= 3) assert.equal(u.searchParams.get("summary"),"true");
  }
});

test("duplicate or unavailable credentials never reach a transport", async () => {
  let calls = 0;
  const a = {site:"one", baseUrl:"https://one.test", token:()=>"shared", fetch:()=>{calls++;}};
  assert.throws(()=>createWorkflowFleet([a,a]));
  assert.throws(()=>createWorkflowFleet([{...a,baseUrl:"http://remote.test"}]));
  const rows = await createWorkflowFleet([a, {...a,site:"two"},
    {...a,site:"three",token:()=>new Promise(()=>{}),timeoutMs:10}]).report();
  assert.deepEqual(rows.map(x=>x.code),["SHARED_CREDENTIAL","SHARED_CREDENTIAL","CREDENTIAL_UNAVAILABLE"]);
  assert.equal(calls,0);
});
