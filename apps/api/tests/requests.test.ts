import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userFindOne: vi.fn(),
  userFind: vi.fn(),
  catFindById: vi.fn(),
  areaFindById: vi.fn(),
  reqCreate: vi.fn(),
  reqFind: vi.fn(),
  reqFindById: vi.fn(),
  reqCountDocuments: vi.fn(),
  reqFindOneAndUpdate: vi.fn(),
  notifInsertMany: vi.fn(),
}));

vi.mock("../src/models/WasteCategory.js", () => ({ WasteCategory: { findById: mocks.catFindById } }));
vi.mock("../src/models/ServiceArea.js", () => ({ ServiceArea: { findById: mocks.areaFindById } }));
vi.mock("../src/models/Notification.js", () => ({ Notification: { insertMany: mocks.notifInsertMany } }));
vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    create: mocks.reqCreate,
    find: mocks.reqFind,
    findById: mocks.reqFindById,
    countDocuments: mocks.reqCountDocuments,
    findOneAndUpdate: mocks.reqFindOneAndUpdate,
  },
}));
vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return {
    ...actual,
    default: {
      ...actual.default,
      connection: {
        collection: () => ({
          findOne: mocks.userFindOne,
          find: mocks.userFind,
        }),
      },
    },
  };
});

import { createApp } from "../src/app.js";
import { findAdminRecipientIds } from "../src/modules/requests/requests.service.js";

const ISSUER = "http://localhost:3000";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const OTHER_ID = "507f1f77bcf86cd799439012";
const CAT_ID = "507f1f77bcf86cd799439021";
const AREA_ID = "507f1f77bcf86cd799439031";
const REQ_ID = "507f1f77bcf86cd799439041";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey, sub = CUSTOMER_ID) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "customer" }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(sub).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

describe("customer requests (Stage 7)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); mocks.notifInsertMany.mockResolvedValue([]); });

  function app(role: "customer" | "admin" | "operator" = "customer") {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: "+8801700000000", image: null, banned: false, banExpires: null }) } });
  }

  const validBody = {
    items: [{ categoryId: CAT_ID, estimatedWeightKg: 2.5, description: "Bottles" }],
    areaId: AREA_ID,
    address: "House 1, Road 2, Dhaka",
    preferredDate: "2099-01-10",
    preferredTimeSlot: "MORNING_09_12",
    instructions: "Call first",
  };

  it("creates request with server estimate/snapshots and REQUESTED/UNPAID", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: "+8801700000000", role: "customer", banned: false });
    mocks.areaFindById.mockReturnValue({ lean: async () => ({ _id: AREA_ID, name: "Dhanmondi", city: "Dhaka", isActive: true }) });
    mocks.catFindById.mockReturnValue({ lean: async () => ({ _id: CAT_ID, name: "Plastic", pricePerKgMinor: 1500, isActive: true }) });
    mocks.userFind.mockReturnValue({ toArray: async () => [{ _id: "admin1" }] });
    mocks.reqCreate.mockImplementation(async (doc: unknown) => ({ toObject: () => ({ ...(doc as Record<string, unknown>), _id: REQ_ID }) }));

    const res = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(validBody);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("REQUESTED");
    expect(res.body.data.paymentStatus).toBe("UNPAID");
    expect(res.body.data.currency).toBe("bdt");
    expect(res.body.data.estimatedWeightKg).toBe(2.5);
    expect(res.body.data.estimatedFeeMinor).toBe(3750); // 2.5 * 1500
    expect(res.body.data.requestNumber).toMatch(/^GC-\d{8}-[A-F0-9]{6}$/);
    expect(res.body.data.customer.phone).toBe("+8801700000000");
    expect(res.body.data.items[0].categoryName).toBe("Plastic");
    expect(res.body.data.items[0].unitPricePerKgMinor).toBe(1500);
  });

  it("rejects create when profile phone is missing (400 profile.phone)", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: null, role: "customer", banned: false });
    const res = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(validBody);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].path).toBe("profile.phone");
  });

  it("rejects past preferredDate on backend", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: "+8801700000000", role: "customer", banned: false });
    const res = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send({ ...validBody, preferredDate: "2000-01-01" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for another customer's request", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => OTHER_ID }, status: "REQUESTED" }) });
    const res = await request(app()).get(`/api/customer/requests/${REQ_ID}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });

  it("blocks cancel when status is not allowed", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, status: "COLLECTED", requestNumber: "GC-1" }) });
    const res = await request(app()).post(`/api/customer/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATE");
  });

  it("cancels REQUESTED request for owner", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, status: "REQUESTED", requestNumber: "GC-1", operatorId: null }) });
    mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "CANCELLED", operatorId: null }) });
    mocks.userFind.mockReturnValue({ toArray: async () => [] });
    const res = await request(app()).post(`/api/customer/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({ reason: "Changed plans" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("CANCELLED");
  });

  it("rejects client-sent estimatedFeeMinor/status/paymentStatus/unitPricePerKgMinor (unknown field)", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: "+8801700000000", role: "customer", banned: false });

    for (const body of [
      { ...validBody, estimatedFeeMinor: 1 },
      { ...validBody, status: "PAID" },
      { ...validBody, paymentStatus: "PAID" },
      { ...validBody, items: [{ ...validBody.items[0], unitPricePerKgMinor: 1 }] },
    ]) {
      const res = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("rejects inactive category or inactive area on create", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: "+8801700000000", role: "customer", banned: false });

    mocks.areaFindById.mockReturnValue({ lean: async () => ({ _id: AREA_ID, name: "Dhanmondi", city: "Dhaka", isActive: false }) });
    mocks.catFindById.mockReturnValue({ lean: async () => ({ _id: CAT_ID, name: "Plastic", pricePerKgMinor: 1500, isActive: true }) });
    const areaRes = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(validBody);
    expect(areaRes.status).toBe(400);

    mocks.areaFindById.mockReturnValue({ lean: async () => ({ _id: AREA_ID, name: "Dhanmondi", city: "Dhaka", isActive: true }) });
    mocks.catFindById.mockReturnValue({ lean: async () => ({ _id: CAT_ID, name: "Plastic", pricePerKgMinor: 1500, isActive: false }) });
    const catRes = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(validBody);
    expect(catRes.status).toBe(400);
  });

  it("returns 404 when another customer tries to cancel", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => OTHER_ID }, status: "REQUESTED", requestNumber: "GC-1" }) });
    const res = await request(app()).post(`/api/customer/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
    expect(res.status).toBe(404);
  });

  it("allows cancel for REQUESTED/APPROVED/SCHEDULED and rejects COLLECTED/CANCELLED with 409", async () => {
    const token = await tokenFor(privateKey);
    for (const status of ["REQUESTED", "APPROVED", "SCHEDULED"]) {
      mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, status, requestNumber: "GC-1", operatorId: null }) });
      mocks.reqFindOneAndUpdate.mockReturnValue({ lean: async () => ({ _id: REQ_ID, requestNumber: "GC-1", status: "CANCELLED", operatorId: null }) });
      mocks.userFind.mockReturnValue({ toArray: async () => [] });
      const res = await request(app()).post(`/api/customer/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
      expect(res.status).toBe(200);
    }
    for (const status of ["COLLECTED", "CANCELLED"]) {
      mocks.reqFindById.mockReturnValue({ lean: async () => ({ _id: REQ_ID, customerId: { toString: () => CUSTOMER_ID }, status, requestNumber: "GC-1", operatorId: null }) });
      const res = await request(app()).post(`/api/customer/requests/${REQ_ID}/cancel`).set("Authorization", `Bearer ${token}`).send({});
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("INVALID_STATE");
    }
  });

  it("lists own requests with search, status filter, sort, and pagination", async () => {
    const token = await tokenFor(privateKey);
    mocks.reqFind.mockReturnValue({
      sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [{ _id: REQ_ID, requestNumber: "GC-20261217-ABC123", status: "REQUESTED" }] }) }) }),
    });
    mocks.reqCountDocuments.mockResolvedValue(1);

    const res = await request(app())
      .get("/api/customer/requests?search=GC-20261217&page=2&limit=5&status=REQUESTED&sortBy=createdAt&sortOrder=asc")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 5, total: 1, totalPages: 1 });
    expect(mocks.reqFind).toHaveBeenCalledTimes(1);
    const filter = mocks.reqFind.mock.calls[0][0] as Record<string, unknown>;
    expect(filter.status).toBe("REQUESTED");
    expect(String(filter.customerId)).toBe(CUSTOMER_ID);
    expect(filter.requestNumber).toBeInstanceOf(RegExp);
  });

  it("findAdminRecipientIds uses read-only admin filter that includes admins with no banned field", async () => {
    const toArray = vi.fn().mockResolvedValue([{ _id: "admin1" }, { _id: "admin2" }]);
    mocks.userFind.mockReturnValue({ toArray });

    const ids = await findAdminRecipientIds();

    expect(ids).toEqual(["admin1", "admin2"]);
    expect(mocks.userFind).toHaveBeenCalledWith(
      { role: "admin", banned: { $ne: true } },
      { projection: { _id: 1 } },
    );
    // Mongo semantics: { banned: { $ne: true } } matches documents where banned is false, null, or missing.
    const filter = mocks.userFind.mock.calls[0]?.[0] as { banned: { $ne: boolean } };
    expect(filter.banned).toEqual({ $ne: true });
  });

  it("retries once on duplicate requestNumber (11000) then creates with a new requestNumber", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: { toString: () => CUSTOMER_ID }, name: "Cust", email: "c@e.com", phone: "+8801700000000", role: "customer", banned: false });
    mocks.areaFindById.mockReturnValue({ lean: async () => ({ _id: AREA_ID, name: "Dhanmondi", city: "Dhaka", isActive: true }) });
    mocks.catFindById.mockReturnValue({ lean: async () => ({ _id: CAT_ID, name: "Plastic", pricePerKgMinor: 1500, isActive: true }) });
    mocks.userFind.mockReturnValue({ toArray: async () => [] });

    const dupErr = Object.assign(new Error("E11000 duplicate key"), { code: 11000, keyPattern: { requestNumber: 1 } });
    mocks.reqCreate
      .mockRejectedValueOnce(dupErr)
      .mockImplementationOnce(async (doc: unknown) => ({ toObject: () => ({ ...(doc as Record<string, unknown>), _id: REQ_ID }) }));

    const res = await request(app()).post("/api/customer/requests").set("Authorization", `Bearer ${token}`).send(validBody);

    expect(res.status).toBe(201);
    expect(mocks.reqCreate).toHaveBeenCalledTimes(2);
    const first = (mocks.reqCreate.mock.calls[0]?.[0] as { requestNumber: string }).requestNumber;
    const second = (mocks.reqCreate.mock.calls[1]?.[0] as { requestNumber: string }).requestNumber;
    expect(first).toMatch(/^GC-\d{8}-[A-F0-9]{6}$/);
    expect(second).toMatch(/^GC-\d{8}-[A-F0-9]{6}$/);
    expect(second).not.toBe(first);
    expect(res.body.data.requestNumber).toBe(second);
  });
});
