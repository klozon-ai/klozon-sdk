import test from "node:test";
import assert from "node:assert/strict";
import { createStorefront } from "../src/storefront.ts";

test("member checkout sends no display price and never reuses a session", async () => {
  const calls: Request[] = [];
  const client = createStorefront({ baseUrl: "https://example.test", site: "shop",
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({ok: true, data: {id: "order1"}});
    }
  });
  await client.checkout("first", {requestKey:"one",customerName:"A",phone:"1",shippingAddress:"A",items:[{productSlug:"x",quantity:1}]});
  await client.payment("second","order1");
  assert.equal(calls[0].cache, "no-store");
  assert.equal(calls[0].url, "https://example.test/api/v1/orders?site=shop");
  assert.equal(calls[1].headers.get("Authorization"),"Bearer second");
  assert.deepEqual((await calls[0].json()).items,[{productSlug:"x",quantity:1}]);
});
