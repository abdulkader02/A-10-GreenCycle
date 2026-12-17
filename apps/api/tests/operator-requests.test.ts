import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userFindOne: vi.fn(),
  userFind: vi.fn(),
  reqFind: vi.fn(),
  reqFindById: vi.fn(),
  reqCountDocuments: vi.fn(),
  reqFindOneAndUpdate: vi.fn(),
  notifInsertMany: vi.fn(),
}));

vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    find: mocks.reqFind,
    findById: mocks.reqFindById,
    countDocuments: mocks.reqCountDocuments,
    findOneAndUpdate: mocks.reqFindOneAndUpdate,
  },
}));
vi.mock("../src/models/Notification.js", () => ({
  Notification: { insertMany: mocks.notifInsertMany },
}));
vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return { ...actual, default: { ...actual.default, connection: { collection: () => ({ findOne: mocks.userFindOne, find: mocks.userFind }) } } };
});

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const OPERATOR_ID = "507f1f77bcf86cd799439012";
const OTHER_OPERATOR_ID = "507f1f77bcf86cd799439099";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const REQ_ID = "507f1f77bcf86cd799439041";
const ITEM_ID = "507f1f77bcf86cd799439051";
const ITEM_ID_2 = "507f1f77bcf86cd799439052";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey, sub = OPERATOR_ID, role = "operator") {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(sub).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

describe("operator requests (Stage 9)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); mocks.notifInsertMany.mockResolvedValue([]); });

  function app(role: "operator" | "customer" | "admin" = "operator") {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: "+8801700000000", image: null, banned: false, banExpires: null }) } });
  }

  it("lists only assigned requests and rejects other role", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFind.mockReturnValue({ sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
    mocks.reqCountDocuments.mockResolvedValue(0);
    const res = await request(app()).get("/api/operator/requests?page=1&limit=10&search=GC-1").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const filter = mocks.reqFind.mock.calls[0][0] as Record<string, unknown>;
    expect(String(filter.operatorId)).toBe(OPERATOR_ID);

    const bad = await request(app("customer")).get("/api/operator/requests").set("Authorization", `Bearer ${await tokenFor(privateKey, CUSTOMER_ID, "customer")}`);
    expect(bad.status).toBe(403);
  });

  it("returns 404 for non-assigned request detail", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, operatorId: { toString: () => OTHER_OPERATOR_ID }, status: "SCHEDULED" }) });
    const res = await request(app()).get(`/api/operator/requests/${REQ_ID}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  it("returns 404 for non-assigned operator on schedule/collection/confirm-fee", async () => {
    const token = await tokenFor(privateKey);
    const otherReq = { _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OTHER_OPERATOR_ID }, status: "APPROVED", customerId: CUSTOMER_ID, items: [{ _id: { toString: () => ITEM_ID }, unitPricePerKgMinor: 1500 }] };
    mocks.reqFindById.mockReturnValue({ lean: async () => otherReq });

    const schedule = await request(app()).post(`/api/operator/requests/${REQ_ID}/schedule`).set("Authorization", `Bearer ${token}`).send({ scheduledDate: "2099-01-10", timeSlot: "MORNING_09_12" });
    expect(schedule.status).toBe(404);

    const collect = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2026-12-17", items: [{ itemId: ITEM_ID, actualWeightKg: 1.23 }] });
    expect(collect.status).toBe(404);

    const confirm = await request(app()).post(`/api/operator/requests/${REQ_ID}/confirm-fee`).set("Authorization", `Bearer ${token}`).send({});
    expect(confirm.status).toBe(404);
  });

  it("schedules APPROVED->SCHEDULED and reschedules SCHEDULED->SCHEDULED with notification each time", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "APPROVED", customerId: CUSTOMER_ID }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "SCHEDULED", customerId: CUSTOMER_ID }) });
    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/schedule`).set("Authorization", `Bearer ${token}`).send({ scheduledDate: "2099-01-10", timeSlot: "MORNING_09_12" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("SCHEDULED");
    expect(mocks.notifInsertMany).toHaveBeenCalled();

    vi.clearAllMocks(); mocks.notifInsertMany.mockResolvedValue([]);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "SCHEDULED", customerId: CUSTOMER_ID }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "SCHEDULED", customerId: CUSTOMER_ID }) });
    const res2 = await request(app()).post(`/api/operator/requests/${REQ_ID}/schedule`).set("Authorization", `Bearer ${token}`).send({ scheduledDate: "2099-01-11", timeSlot: "AFTERNOON_12_15" });
    expect(res2.status).toBe(200);
    expect(mocks.notifInsertMany).toHaveBeenCalled();
  });

  it("rejects past schedule date and invalid transition", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "APPROVED", customerId: CUSTOMER_ID }) });
    const past = await request(app()).post(`/api/operator/requests/${REQ_ID}/schedule`).set("Authorization", `Bearer ${token}`).send({ scheduledDate: "2000-01-01", timeSlot: "MORNING_09_12" });
    expect(past.status).toBe(400);

    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "COLLECTED", customerId: CUSTOMER_ID }) });
    const badState = await request(app()).post(`/api/operator/requests/${REQ_ID}/schedule`).set("Authorization", `Bearer ${token}`).send({ scheduledDate: "2099-01-10", timeSlot: "MORNING_09_12" });
    expect(badState.status).toBe(409);
  });

  it("records collection (SCHEDULED->COLLECTED), computes fee with one Math.round per item, paymentStatus unchanged", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({
      _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "SCHEDULED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID,
      items: [
        { _id: { toString: () => ITEM_ID }, unitPricePerKgMinor: 1500 },
        { _id: { toString: () => ITEM_ID_2 }, unitPricePerKgMinor: 2000 },
      ],
    }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "COLLECTED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, finalFeeMinor: 5845 }) });

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({
      collectedAt: "2026-12-17",
      notes: "All good",
      items: [
        { itemId: ITEM_ID, actualWeightKg: 1.23 }, // 1.23*1500 = 1845
        { itemId: ITEM_ID_2, actualWeightKg: 2 },   // 2*2000 = 4000
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("COLLECTED");
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.paymentStatus).toBeUndefined();
    expect(updateArg.$set.status).toBe("COLLECTED");
    expect(updateArg.$set.finalFeeMinor).toBe(5845); // 1845 + 4000
    expect((updateArg.$set.items as Array<{ actualFeeMinor: number }>)[0].actualFeeMinor).toBe(1845);
    expect(mocks.notifInsertMany).toHaveBeenCalled();
  });

  it("rejects future collectedAt, duplicate itemIds, unknown itemIds, and invalid weights", async () => {
    const token = await tokenFor(privateKey);
    const base = { _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "SCHEDULED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, items: [{ _id: { toString: () => ITEM_ID }, unitPricePerKgMinor: 1500 }] };
    mocks.reqFindById.mockReturnValue({ lean: async () => base });

    const future = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2099-01-01", items: [{ itemId: ITEM_ID, actualWeightKg: 1.23 }] });
    expect(future.status).toBe(400);

    const dup = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2026-12-17", items: [{ itemId: ITEM_ID, actualWeightKg: 1.2 }, { itemId: ITEM_ID, actualWeightKg: 1.3 }] });
    expect(dup.status).toBe(400);

    const unknown = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2026-12-17", items: [{ itemId: ITEM_ID_2, actualWeightKg: 1.2 }] });
    expect(unknown.status).toBe(400);

    const badWeight = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2026-12-17", items: [{ itemId: ITEM_ID, actualWeightKg: 501 }] });
    expect(badWeight.status).toBe(400);

    const tooManyDecimals = await request(app()).post(`/api/operator/requests/${REQ_ID}/collection`).set("Authorization", `Bearer ${token}`).send({ collectedAt: "2026-12-17", items: [{ itemId: ITEM_ID, actualWeightKg: 1.234 }] });
    expect(tooManyDecimals.status).toBe(400);
  });

  it("confirm-fee only from COLLECTED, recomputes server-side, sets AWAITING_PAYMENT and finalFeeConfirmedAt, paymentStatus unchanged", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "COLLECTED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, items: [{ actualWeightKg: 1.23, unitPricePerKgMinor: 1500 }, { actualWeightKg: 2, unitPricePerKgMinor: 2000 }] }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "AWAITING_PAYMENT", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, finalFeeMinor: 5845 }) });

    const bad = await request(app()).post(`/api/operator/requests/${REQ_ID}/confirm-fee`).set("Authorization", `Bearer ${token}`).send({ finalFeeMinor: 1 });
    expect(bad.status).toBe(400);

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/confirm-fee`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("AWAITING_PAYMENT");
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.finalFeeMinor).toBe(5845);
    expect(updateArg.$set.status).toBe("AWAITING_PAYMENT");
    expect(updateArg.$set.paymentStatus).toBeUndefined();
    expect(updateArg.$set.finalFeeConfirmedAt).toBeTruthy();
    expect(mocks.notifInsertMany).toHaveBeenCalled();

    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "SCHEDULED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, items: [] }) });
    const wrongState = await request(app()).post(`/api/operator/requests/${REQ_ID}/confirm-fee`).set("Authorization", `Bearer ${token}`).send({});
    expect(wrongState.status).toBe(409);
  });

  it("confirm-fee recomputes from saved actual weights and unit prices (ignores draft finalFeeMinor)", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({
      _id: REQ_ID, requestNumber: "GC-1", operatorId: { toString: () => OPERATOR_ID }, status: "COLLECTED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID,
      finalFeeMinor: 999999, // wrong draft should be ignored
      items: [
        { actualWeightKg: 1.23, unitPricePerKgMinor: 1500 }, // 1845
        { actualWeightKg: 2, unitPricePerKgMinor: 2000 },    // 4000
      ],
    }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "AWAITING_PAYMENT", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, finalFeeMinor: 5845 }) });

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/confirm-fee`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(200);
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.finalFeeMinor).toBe(5845); // recomputed from saved weights/prices, not 999999
  });
});
