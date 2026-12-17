import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userFindOne: vi.fn(),
  reqFindById: vi.fn(),
  reqFindOneAndUpdate: vi.fn(),
  centerFind: vi.fn(),
  notifInsertMany: vi.fn(),
}));

vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    findById: mocks.reqFindById,
    findOneAndUpdate: mocks.reqFindOneAndUpdate,
  },
}));
vi.mock("../src/models/RecyclingCenter.js", () => ({
  RecyclingCenter: { find: mocks.centerFind },
}));
vi.mock("../src/models/Notification.js", () => ({
  Notification: { insertMany: mocks.notifInsertMany },
}));
vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return { ...actual, default: { ...actual.default, connection: { collection: () => ({ findOne: mocks.userFindOne }) } } };
});

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const OPERATOR_ID = "507f1f77bcf86cd799439012";
const OTHER_OPERATOR_ID = "507f1f77bcf86cd799439099";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const REQ_ID = "507f1f77bcf86cd799439041";
const ITEM_ID = "507f1f77bcf86cd799439051";
const ITEM_ID_2 = "507f1f77bcf86cd799439052";
const CENTER_ID = "507f1f77bcf86cd799439061";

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

function paidRequest(items: unknown[]) {
  return { _id: REQ_ID, requestNumber: "GC-20260101-ABC123", operatorId: { toString: () => OPERATOR_ID }, customerId: { toString: () => CUSTOMER_ID }, status: "PAID", items };
}

describe("operator recycling (Stage 11)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); mocks.notifInsertMany.mockResolvedValue([]); });

  function app(role: "operator" | "customer" | "admin" = "operator") {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: "+8801700000000", image: null, banned: false, banExpires: null }) } });
  }

  it("rejects non-assigned operator and non-PAID request", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ ...paidRequest([{ _id: { toString: () => ITEM_ID }, actualWeightKg: 1, recycling: { status: "PENDING" } }]), operatorId: { toString: () => OTHER_OPERATOR_ID } }) });
    const forbidden = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [{ itemId: ITEM_ID, recyclableWeightKg: 1, nonRecyclableWeightKg: 0 }] });
    expect(forbidden.status).toBe(404);

    mocks.reqFindById.mockReturnValue({ lean: async () => ({ ...paidRequest([{ _id: { toString: () => ITEM_ID }, actualWeightKg: 1, recycling: { status: "PENDING" } }]), status: "COLLECTED" }) });
    const badState = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [{ itemId: ITEM_ID, recyclableWeightKg: 1, nonRecyclableWeightKg: 0 }] });
    expect(badState.status).toBe(409);
    expect(badState.body.error.code).toBe("INVALID_STATE");
  });

  it("rejects duplicate itemIds and unknown itemId", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([
      { _id: { toString: () => ITEM_ID }, actualWeightKg: 1.23, recycling: { status: "PENDING" } },
      { _id: { toString: () => ITEM_ID_2 }, actualWeightKg: 2, recycling: { status: "PENDING" } },
    ]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });

    const dup = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 1.20, nonRecyclableWeightKg: 0.03 },
      { itemId: ITEM_ID, recyclableWeightKg: 1.20, nonRecyclableWeightKg: 0.03 },
    ] });
    expect(dup.status).toBe(400);
    expect(dup.body.error.message).toMatch(/Duplicate itemId/);

    const unknown = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: "507f1f77bcf86cd799439099", recyclableWeightKg: 1.20, nonRecyclableWeightKg: 0.03 },
    ] });
    expect(unknown.status).toBe(400);
  });

  it("weight sum: 1.20+0.03==1.23 passes; 1.20+0.04==1.23 fails (integer hundredths comparison)", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([{ _id: { toString: () => ITEM_ID }, actualWeightKg: 1.23, recycling: { status: "PENDING" } }]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });
    mocks.centerFind.mockReturnValue({ lean: async () => [] });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...reqDoc, items: [{ _id: ITEM_ID, actualWeightKg: 1.23, recycling: { status: "PROCESSED", recyclableWeightKg: 1.2, nonRecyclableWeightKg: 0.03 } }] }) });

    const ok = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 1.20, nonRecyclableWeightKg: 0.03 },
    ] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.allProcessed).toBe(true);
    expect(ok.body.data.recyclingSummary.allProcessed).toBe(true);

    // mismatch
    mocks.reqFindOneAndUpdate.mockClear();
    const bad = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 1.20, nonRecyclableWeightKg: 0.04 },
    ] });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/must equal actualWeightKg/);
    expect(mocks.reqFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects inactive or missing recycling center when centerId provided", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([{ _id: { toString: () => ITEM_ID }, actualWeightKg: 1.0, recycling: { status: "PENDING" } }]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });
    mocks.centerFind.mockReturnValue({ lean: async () => [{ _id: { toString: () => CENTER_ID }, name: "X", isActive: false }] });

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 0.5, nonRecyclableWeightKg: 0.5, recyclingCenterId: CENTER_ID },
    ] });
    expect(res.status).toBe(400);
    expect(mocks.reqFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not overwrite an already-processed item (409) and does not save", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([{ _id: { toString: () => ITEM_ID }, actualWeightKg: 1.23, recycling: { status: "PROCESSED", recyclableWeightKg: 1.2, nonRecyclableWeightKg: 0.03, notes: "keep" } }]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 0.5, nonRecyclableWeightKg: 0.73 },
    ] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATE");
    expect(mocks.reqFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("records partial processing and notifies customer; completion requires all processed", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([
      { _id: { toString: () => ITEM_ID }, actualWeightKg: 2.0, recycling: { status: "PENDING" } },
      { _id: { toString: () => ITEM_ID_2 }, actualWeightKg: 3.0, recycling: { status: "PENDING" } },
    ]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });
    mocks.centerFind.mockReturnValue({ lean: async () => [{ _id: { toString: () => CENTER_ID }, name: "Dhaka Center", isActive: true }] });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...reqDoc, items: [
      { _id: ITEM_ID, actualWeightKg: 2.0, recycling: { status: "PROCESSED", recyclableWeightKg: 1.5, nonRecyclableWeightKg: 0.5, recyclingCenterName: "Dhaka Center" } },
      { _id: ITEM_ID_2, actualWeightKg: 3.0, recycling: { status: "PENDING" } },
    ] }) });

    const rec = await request(app()).post(`/api/operator/requests/${REQ_ID}/recycling`).set("Authorization", `Bearer ${token}`).send({ items: [
      { itemId: ITEM_ID, recyclableWeightKg: 1.5, nonRecyclableWeightKg: 0.5, recyclingCenterId: CENTER_ID, notes: "sorted" },
    ] });
    expect(rec.status).toBe(200);
    expect(rec.body.data.allProcessed).toBe(false);
    expect(rec.body.data.recyclingSummary.processedItems).toBe(1);
    expect(rec.body.data.recyclingSummary.totalItems).toBe(2);
    expect(mocks.notifInsertMany).toHaveBeenCalled();
    const notif = mocks.notifInsertMany.mock.calls[0][0][0];
    expect(notif.type).toBe("RECYCLING_COMPLETED");
    expect(String(notif.recipientId)).toBe(CUSTOMER_ID);

    // complete should fail when not all processed
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ ...reqDoc, items: [
      { _id: { toString: () => ITEM_ID }, actualWeightKg: 2.0, recycling: { status: "PROCESSED" } },
      { _id: { toString: () => ITEM_ID_2 }, actualWeightKg: 3.0, recycling: { status: "PENDING" } },
    ] }) });
    const completeFail = await request(app()).post(`/api/operator/requests/${REQ_ID}/complete`).set("Authorization", `Bearer ${token}`).send({});
    expect(completeFail.status).toBe(409);
  });

  it("completes when all processed and notifies customer", async () => {
    const token = await tokenFor(privateKey);
    const reqDoc = paidRequest([
      { _id: { toString: () => ITEM_ID }, actualWeightKg: 2.0, recycling: { status: "PROCESSED" } },
      { _id: { toString: () => ITEM_ID_2 }, actualWeightKg: 3.0, recycling: { status: "PROCESSED" } },
    ]);
    mocks.reqFindById.mockReturnValue({ lean: async () => reqDoc });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...reqDoc, status: "COMPLETED", completedAt: new Date().toISOString() }) });

    const res = await request(app()).post(`/api/operator/requests/${REQ_ID}/complete`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("COMPLETED");
    expect(mocks.notifInsertMany).toHaveBeenCalled();
    const notif = mocks.notifInsertMany.mock.calls[0][0][0];
    expect(notif.type).toBe("REQUEST_COMPLETED");
  });
});
