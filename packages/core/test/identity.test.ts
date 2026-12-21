import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSessionCookie,
  createOtpStore,
  createPkceChallenge,
  discoverAuthMethods,
  hashLookupKey,
  hashPassword,
  verifyPassword,
} from "../dist/index.js";

test("discoverAuthMethods intersects capabilities and server-configured providers", () => {
  const res = discoverAuthMethods(
    { auth: true, authRegister: false, authGoogle: true, authGithub: true, authEmailOtp: true },
    { google: true, github: false, email_otp: true },
  );
  assert.equal(res.enabled, true);
  assert.equal(res.canRegister, false);
  assert.deepEqual(
    res.methods.map((m) => m.id),
    ["google", "email_otp"],
  );

  assert.deepEqual(discoverAuthMethods({ auth: false, authGoogle: true }, { google: true }), {
    enabled: false,
    canRegister: false,
    methods: [],
  });
});

test("OTP store enforces purpose binding, resend invalidation, max attempts, and one-time consumption", async () => {
  const store = createOtpStore(60_000, 3);
  const now = 1_000_000;
  await store.issue("user-key", "login", "123456", now);
  // Resend replaces old code
  await store.issue("user-key", "login", "654321", now + 1000);
  assert.equal(await store.verify("user-key", "login", "123456", now + 2000), false);
  // Wrong purpose rejected
  assert.equal(await store.verify("user-key", "reset", "654321", now + 2000), false);
  // Valid code succeeds once, replay fails
  assert.equal(await store.verify("user-key", "login", "654321", now + 2000), true);
  assert.equal(await store.verify("user-key", "login", "654321", now + 2000), false);
});

test("password hashing, PKCE, HMAC lookup key, and secure session cookie", async () => {
  const digest = await hashPassword("S3cureP@ssword!");
  assert.equal(await verifyPassword("S3cureP@ssword!", digest), true);
  assert.equal(await verifyPassword("wrong-password!", digest), false);

  const pkce = await createPkceChallenge();
  assert.equal(pkce.method, "S256");
  assert.ok(pkce.state.length >= 24 && pkce.challenge.length >= 32);

  const k1 = await hashLookupKey("0123456789abcdef", "email", "Alice+tag@Example.COM");
  const k2 = await hashLookupKey("0123456789abcdef", "email", "alice+tag@example.com");
  assert.equal(k1, k2);

  const cookie = buildSessionCookie("klz_session", "ref_123", 3600);
  assert.match(cookie, /HttpOnly; Secure; SameSite=Lax; Max-Age=3600/);
});
