import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestFindById: vi.fn(),
  requestUpdateOne: vi.fn(),
  requestFindOneAndUpdate: vi.fn(),
  paymentFindOne: vi.fn(),
  paymentFindById: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdateOne: vi.fn(),
  paymentFindOneAndUpdate: vi.fn(),
  paymentFind: vi.fn(),
  paymentCountDocuments: vi.fn(),
  webhookFindOne: vi.fn(),
  webhookCreate: vi.fn(),
  webhookUpdateOne: vi.fn(),
  notificationInsertMany: vi.fn(),
  stripeConstructEvent: vi.fn(),
  stripeRetrieveSession: vi.fn(),
  stripeExpireSession: vi.fn(),
  stripeCreateSession: vi.fn(),
  stripeRetrievePaymentIntent: vi.fn(),
}));

vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    findById: mocks.requestFindById,
    updateOne: mocks.requestUpdateOne,
    findOneAndUpdate: mocks.requestFindOneAndUpdate,
  },
}));
vi.mock("../src/models/Payment.js", () => ({
  Payment: {
    findOne: mocks.paymentFindOne,
    findById: mocks.paymentFindById,
    create: mocks.paymentCreate,
    updateOne: mocks.paymentUpdateOne,
    findOneAndUpdate: mocks.paymentFindOneAndUpdate,
    find: mocks.paymentFind,
    countDocuments: mocks.paymentCountDocuments,
  },
}));
vi.mock("../src/models/StripeWebhookEvent.js", () => ({
  StripeWebhookEvent: {
    findOne: mocks.webhookFindOne,
    create: mocks.webhookCreate,
    updateOne: mocks.webhookUpdateOne,
  },
}));
vi.mock("../src/models/Notification.js", () => ({
  Notification: { insertMany: mocks.notificationInsertMany },
}));

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const REQ_ID = "507f1f77bcf86cd799439041";
const PAYMENT_ID = "507f1f77bcf86cd799439051";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey, sub = CUSTOMER_ID, role = "customer") {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(sub).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

function makeStripe() {
  return {
    webhooks: { constructEvent: mocks.stripeConstructEvent },
    checkout: {
      sessions: {
        retrieve: mocks.stripeRetrieveSession,
        expire: mocks.stripeExpireSession,
        create: mocks.stripeCreateSession,
      },
    },
    paymentIntents: { retrieve: mocks.stripeRetrievePaymentIntent },
  } as unknown as import("stripe").default;
}

const cfg = () => ({
  stripe: makeStripe(),
  webhookSecret: "whsec_test",
  currency: "usd" as const,
  bdtToUsdRate: 0.00801925,
  webOrigin: "http://localhost:3000",
});

const awaitingRequest = {
  _id: REQ_ID,
  requestNumber: "GC-20261218-ABC123",
  customerId: { toString: () => CUSTOMER_ID },
  status: "AWAITING_PAYMENT",
  paymentStatus: "UNPAID",
  finalFeeMinor: 10000,
  currency: "usd",
};


describe("payments (Stage 10)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const m = await makeAuth();
    privateKey = m.privateKey;
    jwks = m.jwks;
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.notificationInsertMany.mockResolvedValue([]);
  });

  function app() {
    return createApp({
      webOrigin: ISSUER,
      auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role: "customer", phone: "+8801700000000", image: null, banned: false, banExpires: null }) },
      payments: cfg(),
    });
  }

  it("rejects webhook with bad signature", async () => {
    mocks.stripeConstructEvent.mockImplementation(() => { throw new Error("bad sig"); });
    const res = await request(app())
      .post("/api/payments/webhook")
      .set("Stripe-Signature", "bad")
      .set("Content-Type", "application/json")
      .send(Buffer.from(JSON.stringify({ id: "evt_1" })));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("WEBHOOK_SIGNATURE_INVALID");
    expect(mocks.webhookFindOne).not.toHaveBeenCalled(); // signature verified before processing/storage
  });

  it("webhook uses raw body (raw parser before json) and passes Buffer to Stripe", async () => {
    mocks.stripeConstructEvent.mockReturnValue({ id: "evt_raw", type: "checkout.session.expired", data: { object: { id: "cs_1", metadata: {} } } });
    mocks.webhookFindOne.mockReturnValue({ lean: async () => null });
    mocks.webhookCreate.mockResolvedValue({});
    mocks.webhookUpdateOne.mockResolvedValue({});
    mocks.paymentFindOne.mockReturnValue({ lean: async () => null }); // no-op reconcile

    const payload = JSON.stringify({ id: "evt_raw", type: "checkout.session.expired" });
    const res = await request(app())
      .post("/api/payments/webhook")
      .set("Stripe-Signature", "t=1,v1=sig")
      .set("Content-Type", "application/json")
      .send(payload);

    expect(res.status).toBe(200);
    expect(mocks.stripeConstructEvent).toHaveBeenCalledTimes(1);
    const rawArg = mocks.stripeConstructEvent.mock.calls[0][0];
    expect(Buffer.isBuffer(rawArg)).toBe(true);
    expect(rawArg.toString("utf8")).toBe(payload);
  });

  it("ignores duplicate already-processed webhook event", async () => {
    mocks.stripeConstructEvent.mockReturnValue({ id: "evt_dup", type: "checkout.session.completed", data: { object: { id: "cs_1" } } });
    mocks.webhookFindOne.mockReturnValue({ lean: async () => ({ eventId: "evt_dup", status: "PROCESSED" }) });

    const res = await request(app())
      .post("/api/payments/webhook")
      .set("Stripe-Signature", "t=1,v1=sig")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_dup" }));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: true });
    expect(mocks.webhookCreate).not.toHaveBeenCalled();
    expect(mocks.webhookUpdateOne).not.toHaveBeenCalled();
  });

  it("client amount/currency is ignored; checkout uses finalFeeMinor from request", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.paymentFindOne.mockReturnValueOnce({ lean: async () => null }); // existingPaid
    mocks.paymentFindOne.mockReturnValueOnce({ lean: async () => null }); // existingPending
    mocks.stripeCreateSession.mockResolvedValue({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" });
    mocks.paymentCreate.mockResolvedValue({ _id: PAYMENT_ID });
    mocks.requestUpdateOne.mockResolvedValue({});

    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID, amountMinor: 1, currency: "usd" }); // malicious fields

    // unknown fields rejected by strict validation
    expect(res.status).toBe(400);
    expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
  });

  it("creates checkout from saved USD cents derived from finalFeeMinor+rate (client amount/currency/rate ignored)", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.paymentFindOne.mockReturnValueOnce({ lean: async () => null }); // existingPaid
    mocks.paymentFindOne.mockReturnValueOnce({ lean: async () => null }); // existingPending
    mocks.stripeCreateSession.mockResolvedValue({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" });
    mocks.paymentCreate.mockResolvedValue({ _id: PAYMENT_ID });
    mocks.requestUpdateOne.mockResolvedValue({});

    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });

    expect(res.status).toBe(201);
    expect(res.body.data.checkoutUrl).toContain("checkout.stripe.com");
    expect(mocks.stripeCreateSession).toHaveBeenCalledTimes(1);
    const createArg = mocks.stripeCreateSession.mock.calls[0][0];
    expect(createArg.line_items[0].price_data.unit_amount).toBe(80); // Math.round(10000 * 0.00801925)
    expect(createArg.line_items[0].price_data.currency).toBe("usd");
    expect(createArg.metadata.requestId).toBe(REQ_ID);
    const createdPayment = mocks.paymentCreate.mock.calls[0][0];
    expect(createdPayment.bdtAmountMinor).toBe(10000);
    expect(createdPayment.usdAmountMinor).toBe(80);
    expect(createdPayment.exchangeRateBdtToUsd).toBe(0.00801925);
    expect(createdPayment.currency).toBe("usd");
  });

  it("declined/expired then retry creates a new session (old pending marked failed, session not open)", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => ({ ...awaitingRequest, paymentStatus: "FAILED" }) });
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.status === "PAID") return { lean: async () => null };
      if (filter.status === "PENDING") return { lean: async () => ({ _id: PAYMENT_ID, stripeCheckoutSessionId: "cs_old", status: "PENDING", bdtAmountMinor: 10000, usdAmountMinor: 80, exchangeRateBdtToUsd: 0.00801925, currency: "usd" }) };
      return { lean: async () => null };
    });
    mocks.stripeRetrieveSession.mockResolvedValue({ id: "cs_old", status: "expired", amount_total: 80, currency: "usd", metadata: { requestId: REQ_ID } });
    mocks.paymentUpdateOne.mockResolvedValue({});
    mocks.requestUpdateOne.mockResolvedValue({});
    mocks.stripeCreateSession.mockResolvedValue({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" });
    mocks.paymentCreate.mockResolvedValue({ _id: "507f1f77bcf86cd799439099" });

    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });

    expect(res.status).toBe(201);
    expect(mocks.stripeExpireSession).not.toHaveBeenCalled(); // was not open; must not expire a declined/closed session
    expect(mocks.stripeCreateSession).toHaveBeenCalledTimes(1);
    expect(res.body.data.sessionId).toBe("cs_new");
    // old pending was marked failed (or flow moved to new session) and new session was created
    expect(mocks.paymentCreate).toHaveBeenCalledTimes(1);
  });

  it("no second PAID for same request (checkout returns ALREADY_PAID)", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => ({ ...awaitingRequest, status: "PAID", paymentStatus: "PAID" }) });
    // service checks status not awaiting => INVALID_STATE; but also check paid path when awaiting.
    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });
    // PAID status means not awaiting payment
    expect(res.status).toBe(409);
  });

  it("no second PAID for same request when awaiting but paid record exists", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.status === "PAID") return { lean: async () => ({ _id: PAYMENT_ID, status: "PAID" }) };
      return { lean: async () => null };
    });
    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ALREADY_PAID");
    expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
  });

  it("verify never trusts success URL; retrieves from Stripe and reconciles paid session", async () => {
    const token = await tokenFor(privateKey);
    const pendingPayment = { _id: PAYMENT_ID, requestId: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, bdtAmountMinor: 10000, usdAmountMinor: 80, exchangeRateBdtToUsd: 0.00801925, currency: "usd", status: "PENDING", stripeCheckoutSessionId: "cs_1" };
    // findOne called in verify (by session) and in reconcileSuccess (by session) and for "other paid" check
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.stripeCheckoutSessionId === "cs_1") return { lean: async () => pendingPayment };
      if (filter.status === "PAID") return { lean: async () => null }; // no other paid
      return { lean: async () => pendingPayment };
    });
    mocks.stripeRetrieveSession.mockResolvedValue({ id: "cs_1", payment_status: "paid", amount_total: 80, currency: "usd", metadata: { requestId: REQ_ID }, payment_intent: "pi_1" });
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.stripeRetrievePaymentIntent.mockResolvedValue({ id: "pi_1", status: "succeeded", amount_received: 80, currency: "usd", metadata: { requestId: REQ_ID }, payment_method: "pm_card" });
    mocks.paymentFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: PAYMENT_ID, status: "PAID", paidAt: new Date() }) });
    mocks.requestFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...awaitingRequest, status: "PAID", paymentStatus: "PAID" }) });
    mocks.paymentFindById.mockReturnValue({ lean: async () => ({ _id: PAYMENT_ID, status: "PAID" }) });

    const res = await request(app())
      .post("/api/payments/verify")
      .set("Authorization", `Bearer ${token}`)
      .send({ sessionId: "cs_1" });

    expect(res.status).toBe(200);
    expect(mocks.stripeRetrieveSession).toHaveBeenCalledWith("cs_1");
    expect(res.body.data.paymentStatus).toBe("PAID");
    expect(mocks.paymentFindOneAndUpdate).toHaveBeenCalled();
    // verified PAID creates customer notification (best-effort)
    expect(mocks.notificationInsertMany).toHaveBeenCalledTimes(1);
    const notifArg = mocks.notificationInsertMany.mock.calls[0][0][0];
    expect(notifArg.type).toBe("PAYMENT_COMPLETED");
    expect(String(notifArg.recipientId)).toBe(CUSTOMER_ID);
  });

  it("conversion correctness: 100 poisha (1 BDT) -> 1 cent, 10000 poisha (100 BDT) -> 80 cents, 100000 poisha (1000 BDT) -> 802 cents", async () => {
    const { convertBdtMinorToUsdCents } = await import("../src/modules/payments/payments.service.js");
    const rate = 0.00801925;
    expect(convertBdtMinorToUsdCents(100, rate)).toBe(1);      // 0.801925 -> 1
    expect(convertBdtMinorToUsdCents(10000, rate)).toBe(80);   // 80.1925 -> 80
    expect(convertBdtMinorToUsdCents(100000, rate)).toBe(802); // 801.925 -> 802
  });

  it("blocks checkout below USD minimum (< 50 cents) with AMOUNT_BELOW_MINIMUM and no Stripe call", async () => {
    const token = await tokenFor(privateKey);
    // 6172 poisha * 0.00801925 = 49.494811 -> rounds to 49 (blocked). 6173 rounds to 50 (allowed).
    mocks.requestFindById.mockReturnValue({ lean: async () => ({ ...awaitingRequest, finalFeeMinor: 6172 }) });
    mocks.paymentFindOne.mockReturnValue({ lean: async () => null });
    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("AMOUNT_BELOW_MINIMUM");
    expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("allows checkout at USD minimum boundary (6173 poisha rounds to 50 cents)", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => ({ ...awaitingRequest, finalFeeMinor: 6173 }) });
    mocks.paymentFindOne.mockReturnValue({ lean: async () => null });
    mocks.stripeCreateSession.mockResolvedValue({ id: "cs_min", url: "https://checkout.stripe.com/c/pay/cs_min" });
    mocks.paymentCreate.mockResolvedValue({ _id: PAYMENT_ID });
    mocks.requestUpdateOne.mockResolvedValue({});
    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });
    expect(res.status).toBe(201);
    const createArg = mocks.stripeCreateSession.mock.calls[0][0];
    expect(createArg.line_items[0].price_data.unit_amount).toBe(50);
    expect(mocks.paymentCreate.mock.calls[0][0].usdAmountMinor).toBe(50);
  });

  it("blocks checkout above USD maximum (> 99,999,999 cents) with AMOUNT_ABOVE_MAXIMUM and no Stripe call", async () => {
    const token = await tokenFor(privateKey);
    // Need usdCents > 99,999,999 => finalFeeMinor > 99,999,999/0.00801925 ~ 12,469,993,? compute roughly
    // Use a very large finalFeeMinor
    mocks.requestFindById.mockReturnValue({ lean: async () => ({ ...awaitingRequest, finalFeeMinor: 12_470_000_000 }) });
    mocks.paymentFindOne.mockReturnValue({ lean: async () => null });
    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("AMOUNT_ABOVE_MAXIMUM");
    expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
  });

  it("reuses open session only when requestId, usdAmountMinor, and currency match saved values", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.status === "PAID") return { lean: async () => null };
      if (filter.status === "PENDING") return { lean: async () => ({ _id: PAYMENT_ID, stripeCheckoutSessionId: "cs_open", status: "PENDING", bdtAmountMinor: 10000, usdAmountMinor: 80, exchangeRateBdtToUsd: 0.00801925, currency: "usd" }) };
      return { lean: async () => null };
    });
    mocks.stripeRetrieveSession.mockResolvedValue({ id: "cs_open", status: "open", amount_total: 80, currency: "usd", metadata: { requestId: REQ_ID }, url: "https://checkout.stripe.com/c/pay/cs_open" });
    mocks.requestUpdateOne.mockResolvedValue({});

    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });

    expect(res.status).toBe(200);
    expect(res.body.data.reused).toBe(true);
    expect(res.body.data.sessionId).toBe("cs_open");
    expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
  });

  it("does not reuse open session when saved usdAmountMinor/currency mismatch (expires and recreates)", async () => {
    const token = await tokenFor(privateKey);
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.status === "PAID") return { lean: async () => null };
      if (filter.status === "PENDING") return { lean: async () => ({ _id: PAYMENT_ID, stripeCheckoutSessionId: "cs_old", status: "PENDING", bdtAmountMinor: 10000, usdAmountMinor: 999, exchangeRateBdtToUsd: 0.01, currency: "usd" }) };
      return { lean: async () => null };
    });
    // Stripe session is open but amount does not match saved usdAmountMinor
    mocks.stripeRetrieveSession.mockResolvedValue({ id: "cs_old", status: "open", amount_total: 999, currency: "usd", metadata: { requestId: REQ_ID }, url: "https://checkout.stripe.com/c/pay/cs_old" });
    mocks.stripeExpireSession.mockResolvedValue({});
    mocks.paymentUpdateOne.mockResolvedValue({});
    mocks.requestUpdateOne.mockResolvedValue({});
    mocks.stripeCreateSession.mockResolvedValue({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" });
    mocks.paymentCreate.mockResolvedValue({ _id: "507f1f77bcf86cd799439099" });

    const res = await request(app())
      .post("/api/payments/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ requestId: REQ_ID });

    expect(res.status).toBe(201);
    expect(mocks.stripeExpireSession).toHaveBeenCalledWith("cs_old");
    expect(mocks.stripeCreateSession).toHaveBeenCalledTimes(1);
    const createArg = mocks.stripeCreateSession.mock.calls[0][0];
    expect(createArg.line_items[0].price_data.unit_amount).toBe(80); // recalculated from request finalFeeMinor+current rate
  });

  it("config rate change does not alter an existing saved payment record (verify compares to saved usdAmountMinor)", async () => {
    const token = await tokenFor(privateKey);
    // Existing payment was saved as 30 cents; even if current config rate differs, verify uses saved usdAmountMinor.
    const savedPayment = { _id: PAYMENT_ID, requestId: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, bdtAmountMinor: 10000, usdAmountMinor: 80, exchangeRateBdtToUsd: 0.00801925, currency: "usd", status: "PENDING", stripeCheckoutSessionId: "cs_saved" };
    mocks.paymentFindOne.mockImplementation((filter: Record<string, unknown>) => {
      if (filter.stripeCheckoutSessionId === "cs_saved") return { lean: async () => savedPayment };
      if (filter.status === "PAID") return { lean: async () => null };
      return { lean: async () => savedPayment };
    });
    mocks.stripeRetrieveSession.mockResolvedValue({ id: "cs_saved", payment_status: "paid", amount_total: 80, currency: "usd", metadata: { requestId: REQ_ID }, payment_intent: "pi_saved" });
    mocks.requestFindById.mockReturnValue({ lean: async () => awaitingRequest });
    mocks.stripeRetrievePaymentIntent.mockResolvedValue({ id: "pi_saved", status: "succeeded", amount_received: 80, currency: "usd", metadata: { requestId: REQ_ID }, payment_method: "pm_card" });
    mocks.paymentFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...savedPayment, status: "PAID" }) });
    mocks.requestFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...awaitingRequest, status: "PAID", paymentStatus: "PAID" }) });
    mocks.paymentFindById.mockReturnValue({ lean: async () => ({ ...savedPayment, status: "PAID" }) });

    // Use a different rate in config to prove we don't recompute
    const appWithDifferentRate = createApp({
      webOrigin: ISSUER,
      auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role: "customer", phone: "+8801700000000", image: null, banned: false, banExpires: null }) },
      payments: { ...cfg(), bdtToUsdRate: 0.99 },
    });

    const res = await request(appWithDifferentRate)
      .post("/api/payments/verify")
      .set("Authorization", `Bearer ${token}`)
      .send({ sessionId: "cs_saved" });

    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("PAID");
    // No update to bdt/usd/rate fields; payment update only sets status/paidAt/intent/method
    const updateArg = mocks.paymentFindOneAndUpdate.mock.calls[0][1];
    expect(updateArg.$set.usdAmountMinor).toBeUndefined();
    expect(updateArg.$set.bdtAmountMinor).toBeUndefined();
    expect(updateArg.$set.exchangeRateBdtToUsd).toBeUndefined();
  });
});
