import test from "node:test";
import assert from "node:assert/strict";
import { createStorefront } from "../src/index.ts";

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

test("storefront does not forward credentials or follow redirects", async () => {
  assert.throws(() => createStorefront({baseUrl:"http://shop.example",site:"a"}));
  const client = createStorefront({baseUrl:"https://store.example",site:"demo",fetch:async (url,init)=>{
    const req = new Request(url,init);
    assert.equal(req.method,"DELETE");
    assert.equal(req.credentials,"omit");
    assert.equal(req.redirect,"error");
    assert.equal(req.headers.get("Authorization"),"Bearer current");
    return Response.json({ok:false,error:{code:"FEATURE_DISABLED"}},{status:403});
  }});
  await assert.rejects(client.remove("current","item"),/FEATURE_DISABLED/);
});

test("legacy storefront preserves member scope and checkout key on retry", async () => {
  const calls: Request[] = [];
  const client = createStorefront({
    baseUrl: "https://shop.example",
    site: "demo",
    fetch: async (url, init) => {
      calls.push(new Request(url, init));
      return Response.json({ok: true, data: {}});
    },
  });
  const input = {requestKey: "retry-1", customerName: "A", phone: "1",
    shippingAddress: "A", items: [{productSlug: "x", quantity: 2}]};
  await client.register("a@example.test", "fixture", "A");
  await client.login("a@example.test", "fixture");
  await client.provider();
  await client.me("member");
  await client.cart("member");
  await client.add("member", "x", 2);
  await client.remove("member", "x");
  await client.checkout("member", input);
  await client.checkout("member", input);
  await client.orders("member");
  await client.order("member", "id");
  await client.payment("member", "id");
  assert.deepEqual(calls.map(r => r.method + " " + new URL(r.url).pathname.slice(8)), [
    "POST auth/register", "POST auth/login", "GET payments/status", "GET auth/me",
    "GET carts", "POST carts/items", "DELETE carts/items/x", "POST orders",
    "POST orders", "GET orders", "GET orders/id", "POST payments",
  ]);
  for (const [i, request] of calls.entries()) {
    assert.equal(new URL(request.url).search, "?site=demo");
    assert.equal(request.headers.get("authorization"), i < 3 ? null : "Bearer member");
    assert.equal(request.cache, "no-store");
  }
  for (const i of [7, 8]) assert.deepEqual(await calls[i].json(), input);
});
