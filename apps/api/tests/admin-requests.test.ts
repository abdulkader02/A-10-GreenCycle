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
  notifFind: vi.fn(),
  notifCountDocuments: vi.fn(),
  notifFindOneAndUpdate: vi.fn(),
  notifUpdateMany: vi.fn(),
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
  Notification: {
    insertMany: mocks.notifInsertMany,
    find: mocks.notifFind,
    countDocuments: mocks.notifCountDocuments,
    findOneAndUpdate: mocks.notifFindOneAndUpdate,
    updateMany: mocks.notifUpdateMany,
  },
}));
vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return {
    ...actual,
    default: {
      ...actual.default,
      connection: { collection: () => ({ findOne: mocks.userFindOne, find: mocks.userFind }) },
    },
  };
});

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const ADMIN_ID = "507f1f77bcf86cd799439001";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const OPERATOR_ID = "507f1f77bcf86cd799439012";
const OPERATOR_ID_2 = "507f1f77bcf86cd799439013";
const REQ_ID = "507f1f77bcf86cd799439041";
const NOTIF_ID = "507f1f77bcf86cd799439051";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey, sub = ADMIN_ID, role = "admin") {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(sub).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

describe("admin requests + notifications (Stage 8)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); mocks.notifInsertMany.mockResolvedValue([]); });

  function app(role: "admin" | "customer" | "operator" = "admin") {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: "+8801700000000", image: null, banned: false, banExpires: null }) } });
  }

  it("lists admin requests with escaped search, filters, sort, pagination; caps limit at 50 and rejects non-numeric page/limit", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFind.mockReturnValue({ sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
    mocks.reqCountDocuments.mockResolvedValue(0);

    const ok = await request(app()).get("/api/admin/requests?search=.*&status=REQUESTED&paymentStatus=UNPAID&page=1&limit=50&sortBy=createdAt&sortOrder=desc").set("Authorization", `Bearer ${token}`);
    expect(ok.status).toBe(200);
    const filter = mocks.reqFind.mock.calls[0][0] as Record<string, unknown>;
    const ors = filter.$or as Array<Record<string, RegExp>>;
    expect(ors[0].requestNumber.source).toContain("\\.\\*"); // escaped
    expect(ors[0].requestNumber.source).not.toBe(".*");

    const okParen = await request(app()).get("/api/admin/requests?search=(").set("Authorization", `Bearer ${token}`);
    expect(okParen.status).toBe(200);
    const filter2 = mocks.reqFind.mock.calls[1][0] as Record<string, unknown>;
    const ors2 = filter2.$or as Array<Record<string, RegExp>>;
    expect(ors2[0].requestNumber.source).toContain("\\(");

    const badLimit = await request(app()).get("/api/admin/requests?limit=51").set("Authorization", `Bearer ${token}`);
    expect(badLimit.status).toBe(400);
    const nonNumeric = await request(app()).get("/api/admin/requests?page=abc&limit=2").set("Authorization", `Bearer ${token}`);
    expect(nonNumeric.status).toBe(400);
    const nonNumericLimit = await request(app()).get("/api/admin/requests?page=1&limit=two").set("Authorization", `Bearer ${token}`);
    expect(nonNumericLimit.status).toBe(400);
  });

  it("rejects search longer than 100 chars", async () => {
    const token = await tokenFor(privateKey);
    const res = await request(app()).get(`/api/admin/requests?search=${"a".repeat(101)}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it("approve re-reads operator before atomic update, never changes paymentStatus, and notifies customer+operator", async () => {
    const token = await tokenFor(privateKey);
    const existing = { _id: REQ_ID, requestNumber: "GC-1", status: "REQUESTED", paymentStatus: "UNPAID", customerId: { toString: () => CUSTOMER_ID } };
    mocks.reqFindById.mockReturnValue({ lean: async () => existing });
    // operator lookup happens before update
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => OPERATOR_ID }, name: "Op One", role: "operator", banned: false, banExpires: null });
    mocks.reqFindOneAndUpdate.mockImplementation(() => {
      // ensure operator was re-read before atomic update
      expect(mocks.userFindOne).toHaveBeenCalled();
      return { lean: async () => ({ ...existing, status: "APPROVED", paymentStatus: "UNPAID", operatorId: OPERATOR_ID, operatorName: "Op One" }) };
    });

    const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/approve`).set("Authorization", `Bearer ${token}`).send({ operatorId: OPERATOR_ID });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("APPROVED");
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.paymentStatus).toBeUndefined();
    expect(updateArg.$set.status).toBe("APPROVED");

    expect(mocks.notifInsertMany).toHaveBeenCalledTimes(1);
    const docs = mocks.notifInsertMany.mock.calls[0][0] as Array<{ recipientId: unknown; type: string; message: string }>;
    expect(docs).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "REQUEST_APPROVED" }),
      expect.objectContaining({ type: "OPERATOR_ASSIGNED" }),
    ]));
    const approved = docs.find((d) => d.type === "REQUEST_APPROVED");
    const assigned = docs.find((d) => d.type === "OPERATOR_ASSIGNED");
    expect(String(approved?.recipientId)).toBe(CUSTOMER_ID);
    expect(String(assigned?.recipientId)).toBe(OPERATOR_ID);
  });

  it("reject requires plain-text reason (length limited), never changes paymentStatus, and notifies customer with plain reason text", async () => {
    const token = await tokenFor(privateKey);
    const existing = { _id: REQ_ID, requestNumber: "GC-1", status: "REQUESTED", paymentStatus: "UNPAID", customerId: { toString: () => CUSTOMER_ID } };
    mocks.reqFindById.mockReturnValue({ lean: async () => existing });

    const missing = await request(app()).post(`/api/admin/requests/${REQ_ID}/reject`).set("Authorization", `Bearer ${token}`).send({});
    expect(missing.status).toBe(400);

    const tooLong = await request(app()).post(`/api/admin/requests/${REQ_ID}/reject`).set("Authorization", `Bearer ${token}`).send({ reason: "a".repeat(501) });
    expect(tooLong.status).toBe(400);

    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ ...existing, status: "REJECTED", paymentStatus: "UNPAID", rejection: { reason: "Bad address" } }) });
    const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/reject`).set("Authorization", `Bearer ${token}`).send({ reason: "Bad address" });
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.paymentStatus).toBeUndefined();

    expect(mocks.notifInsertMany).toHaveBeenCalledTimes(1);
    const docs = mocks.notifInsertMany.mock.calls[0][0] as Array<{ recipientId: unknown; type: string; message: string; title: string }>;
    expect(docs).toHaveLength(1);
    expect(docs[0].type).toBe("REQUEST_REJECTED");
    expect(String(docs[0].recipientId)).toBe(CUSTOMER_ID);
    expect(docs[0].message).toContain("Bad address"); // plain text reason included
    expect(docs[0].message).not.toContain("<");
  });

  it("reassign re-reads operator before atomic update, notifies old+new+customer, and never changes paymentStatus", async () => {
    const token = await tokenFor(privateKey);
    const existing = { _id: REQ_ID, requestNumber: "GC-1", status: "APPROVED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: OPERATOR_ID };
    mocks.reqFindById.mockReturnValue({ lean: async () => existing });
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => OPERATOR_ID_2 }, name: "Op Two", role: "operator", banned: false, banExpires: null });
    mocks.reqFindOneAndUpdate.mockImplementation(() => {
      expect(mocks.userFindOne).toHaveBeenCalled();
      return { lean: async () => ({ ...existing, operatorId: OPERATOR_ID_2, operatorName: "Op Two", paymentStatus: "UNPAID" }) };
    });

    const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/reassign`).set("Authorization", `Bearer ${token}`).send({ operatorId: OPERATOR_ID_2 });
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    const updateArg = mocks.reqFindOneAndUpdate.mock.calls[0][1] as { $set: Record<string, unknown> };
    expect(updateArg.$set.paymentStatus).toBeUndefined();
    expect(updateArg.$set.status).toBeUndefined(); // reassign keeps status unchanged
    // notify new operator, customer, old operator
    expect(mocks.notifInsertMany).toHaveBeenCalledTimes(1);
    const docs = mocks.notifInsertMany.mock.calls[0][0] as Array<{ recipientId: unknown; type: string }>;
    expect(docs).toHaveLength(3);
    const types = docs.map((d) => d.type);
    expect(types).toContain("OPERATOR_ASSIGNED");
    expect(types.filter((t) => t === "REQUEST_REASSIGNED")).toHaveLength(2);
  });

  it("admin cancel allows only REQUESTED/APPROVED/SCHEDULED and never changes paymentStatus", async () => {
    const token = await tokenFor(privateKey);
    for (const status of ["REQUESTED", "APPROVED", "SCHEDULED"]) {
      mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status, paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: OPERATOR_ID }) });
      mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "CANCELLED", paymentStatus: "UNPAID", operatorId: OPERATOR_ID, customerId: CUSTOMER_ID }) });
      const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({ reason: "Admin cancelled" });
      expect(res.status).toBe(200);
      expect(res.body.data.paymentStatus).toBe("UNPAID");
      const updateArg = mocks.reqFindOneAndUpdate.mock.calls[mocks.reqFindOneAndUpdate.mock.calls.length - 1][1] as { $set: Record<string, unknown> };
      expect(updateArg.$set.paymentStatus).toBeUndefined();
      expect(updateArg.$set.status).toBe("CANCELLED");
    }

    for (const status of ["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"]) {
      mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status, paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: OPERATOR_ID }) });
      const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
      expect(res.status).toBe(409);
    }
  });

  it("admin cancel notifies customer and assigned operator when present (paymentStatus unchanged)", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "APPROVED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: OPERATOR_ID }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "CANCELLED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: OPERATOR_ID }) });

    const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({ reason: "Admin cancelled" });
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("UNPAID");

    expect(mocks.notifInsertMany).toHaveBeenCalled();
    const docs = mocks.notifInsertMany.mock.calls.at(-1)?.[0] as Array<{ recipientId: unknown; type: string }>;
    expect(docs.filter((d) => d.type === "REQUEST_CANCELLED")).toHaveLength(2);
    const recipients = docs.map((d) => String(d.recipientId));
    expect(recipients).toContain(String(CUSTOMER_ID));
    expect(recipients).toContain(String(OPERATOR_ID));
  });

  it("admin cancel notifies only customer when no operator assigned (paymentStatus unchanged)", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "REQUESTED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: null }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "CANCELLED", paymentStatus: "UNPAID", customerId: CUSTOMER_ID, operatorId: null }) });

    const res = await request(app()).post(`/api/admin/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("UNPAID");

    expect(mocks.notifInsertMany).toHaveBeenCalled();
    const docs = mocks.notifInsertMany.mock.calls.at(-1)?.[0] as Array<{ recipientId: unknown; type: string }>;
    expect(docs).toHaveLength(1);
    expect(docs[0].type).toBe("REQUEST_CANCELLED");
    expect(String(docs[0].recipientId)).toBe(String(CUSTOMER_ID));
  });

  it("notification read on another user's id returns 404", async () => {
    const token = await tokenFor(privateKey, CUSTOMER_ID, "customer");
    mocks.notifFindOneAndUpdate.mockReturnValue({ lean: async () => null }); // no doc for this recipient
    const res = await request(app()).patch(`/api/notifications/${NOTIF_ID}/read`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(404);
    const filter = mocks.notifFindOneAndUpdate.mock.calls[0][0] as Record<string, unknown>;
    expect(String(filter.recipientId)).toBe(CUSTOMER_ID);
    expect(String(filter._id)).toBe(NOTIF_ID);
  });
});
