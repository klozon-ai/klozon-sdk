import assert from "node:assert/strict";
import test from "node:test";
import { signChannelPayload, verifyChannelCallback } from "../dist/index.js";

test("payment adapter verifies signed callbacks, blocks forgery and production mock", async () => {
  const secret = "whsec_0123456789abcdef";
  const now = 1_700_000_000;
  const rawBody = JSON.stringify({
    providerTradeNo: "wx_trade_99",
    paymentId: "pay_1",
    orderNo: "ORD-1",
    currency: "CNY",
    amountMinor: 4540,
    kind: "paid",
  });
  const sig = await signChannelPayload(secret, now, rawBody);

  const fact = await verifyChannelCallback(
    { production: true, webhookSecret: secret },
    { provider: "wechat", timestamp: now, signature: sig, rawBody, nowSeconds: now + 5 },
  );
  assert.equal(fact.providerTradeNo, "wx_trade_99");
  assert.equal(fact.amountMinor, 4540);

  // Forged signature rejected
  await assert.rejects(
    () =>
      verifyChannelCallback(
        { production: true, webhookSecret: secret },
        { provider: "wechat", timestamp: now, signature: "0".repeat(64), rawBody, nowSeconds: now + 5 },
      ),
    /Invalid payment callback signature/,
  );

  // Mock provider forbidden in production
  await assert.rejects(
    () =>
      verifyChannelCallback(
        { production: true, webhookSecret: secret },
        { provider: "mock", timestamp: now, signature: sig, rawBody, nowSeconds: now + 5 },
      ),
    /Mock payment provider is forbidden/,
  );
});
