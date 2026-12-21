// Stateless, database-free payment channel adapter helpers.
// Adapters only sign/verify channel callbacks and normalize verified facts before
// forwarding them to governed module routes. They hold zero DB access and make
// zero order, inventory, or refund state decisions.

export type PaymentProvider = "wechat" | "stripe" | "alipay";

export interface VerifiedPaymentFact {
  provider: PaymentProvider;
  providerTradeNo: string;
  paymentId: string;
  orderNo: string;
  currency: "CNY" | "USD" | "EUR";
  amountMinor: number;
  kind: "paid" | "refunded";
  occurredAt: number;
}

export interface PaymentAdapterOptions {
  /** Rejects mock/test providers in production environments. */
  production: boolean;
  /** Channel webhook signing secret kept strictly in server environment. */
  webhookSecret: string;
  /** Maximum accepted timestamp drift in seconds (default 300s). */
  maxSkewSeconds?: number;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signHmacHex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Signs a raw webhook payload with timestamp for channel verification tests or outbound calls. */
export async function signChannelPayload(secret: string, timestamp: number, rawBody: string): Promise<string> {
  return signHmacHex(secret, `${timestamp}.${rawBody}`);
}

/**
 * Verifies a payment channel callback signature, timestamp window, and payload shape,
 * returning a normalized fact ready for idempotent delivery to commercePaymentRecord / commerceRefundRecord.
 */
export async function verifyChannelCallback(
  opts: PaymentAdapterOptions,
  input: {
    provider: string;
    timestamp: number;
    signature: string;
    rawBody: string;
    nowSeconds?: number;
  },
): Promise<VerifiedPaymentFact> {
  if (!opts.webhookSecret || opts.webhookSecret.length < 16) {
    throw new Error("Payment adapter webhook secret is not configured");
  }
  if (opts.production && input.provider === "mock") {
    throw new Error("Mock payment provider is forbidden in production");
  }
  if (input.provider !== "wechat" && input.provider !== "stripe" && input.provider !== "alipay") {
    throw new Error(`Unsupported payment provider: ${input.provider}`);
  }
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const skew = opts.maxSkewSeconds ?? 300;
  if (!Number.isFinite(input.timestamp) || Math.abs(now - input.timestamp) > skew) {
    throw new Error("Payment callback timestamp outside allowed window");
  }
  const expected = await signChannelPayload(opts.webhookSecret, input.timestamp, input.rawBody);
  if (!timingSafeHexEqual(expected, input.signature.trim().toLowerCase())) {
    throw new Error("Invalid payment callback signature");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    throw new Error("Malformed payment callback JSON");
  }

  const providerTradeNo = typeof parsed.providerTradeNo === "string" ? parsed.providerTradeNo.trim() : "";
  const paymentId = typeof parsed.paymentId === "string" ? parsed.paymentId.trim() : "";
  const orderNo = typeof parsed.orderNo === "string" ? parsed.orderNo.trim() : "";
  const currency = parsed.currency;
  const amountMinor = parsed.amountMinor;
  const kind = parsed.kind;

  if (
    !providerTradeNo ||
    !paymentId ||
    !orderNo ||
    (currency !== "CNY" && currency !== "USD" && currency !== "EUR") ||
    typeof amountMinor !== "number" ||
    !Number.isInteger(amountMinor) ||
    amountMinor < 0 ||
    (kind !== "paid" && kind !== "refunded")
  ) {
    throw new Error("Incomplete or invalid payment callback fact");
  }

  return {
    provider: input.provider,
    providerTradeNo,
    paymentId,
    orderNo,
    currency,
    amountMinor,
    kind,
    occurredAt: input.timestamp,
  };
}
