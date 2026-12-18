import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reqAggregate: vi.fn(),
  reqFind: vi.fn(),
  payAggregate: vi.fn(),
  userCountDocuments: vi.fn(),
}));

vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    aggregate: mocks.reqAggregate,
    find: mocks.reqFind,
  },
}));
vi.mock("../src/models/Payment.js", () => ({
  Payment: {
    aggregate: mocks.payAggregate,
  },
}));
vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return {
    ...actual,
    default: {
      ...actual.default,
      connection: { db: { collection: () => ({ countDocuments: mocks.userCountDocuments }) } },
    },
  };
});

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const CUSTOMER_ID = "507f1f77bcf86cd799439011";
const OPERATOR_ID = "507f1f77bcf86cd799439012";
const ADMIN_ID = "507f1f77bcf86cd799439013";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey, sub: string, role: string) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(sub).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

function makeFindChain(items: unknown[]) {
  return { sort: () => ({ limit: () => ({ select: () => ({ lean: async () => items }) }) }) };
}

describe("dashboards (Stage 12)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); mocks.userCountDocuments.mockResolvedValue(0); });

  function app(role: "customer" | "operator" | "admin") {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: "+8801700000000", image: null, banned: false, banExpires: null }) } });
  }

  it("customer dashboard returns shape, is scoped to own user, and uses paidAt-only revenue filter", async () => {
    const token = await tokenFor(privateKey, CUSTOMER_ID, "customer");
    mocks.reqAggregate
      .mockResolvedValueOnce([{ _id: "REQUESTED", count: 2 }, { _id: "COMPLETED", count: 1 }]) // countsByStatus
      .mockResolvedValueOnce([{ _id: null, total: 12.5 }]); // waste
    mocks.payAggregate.mockResolvedValueOnce([{ _id: null, total: 5000 }]);
    mocks.reqFind.mockReturnValue(makeFindChain([{ _id: "r1", requestNumber: "GC-1", status: "REQUESTED", paymentStatus: "UNPAID", estimatedFeeMinor: 100, createdAt: new Date("2026-12-01T00:00:00Z"), pickup: { areaName: "Dhanmondi", preferredDate: new Date("2026-12-02T00:00:00Z") } }]));

    const res = await request(app("customer")).get("/api/customer/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.cards.totalRequests).toBe(3);
    expect(res.body.data.cards.pendingRequests).toBe(2);
    expect(res.body.data.cards.completedCollections).toBe(1);
    expect(res.body.data.cards.totalWasteCollectedKg).toBe(12.5);
    expect(res.body.data.cards.totalAmountPaidMinor).toBe(5000);
    expect(res.body.data.statusOverview).toHaveLength(9);
    expect(res.body.data.recentRequests[0].requestNumber).toBe("GC-1");

    // scope: first aggregate match uses customerId
    const firstMatch = mocks.reqAggregate.mock.calls[0][0][0].$match;
    expect(String(firstMatch.customerId)).toBe(CUSTOMER_ID);
    // revenue filter requires paidAt date (no updatedAt fallback)
    const payMatch = mocks.payAggregate.mock.calls[0][0][0].$match;
    expect(payMatch.status).toBe("PAID");
    expect(payMatch.paidAt).toEqual({ $type: "date" });
    expect(String(payMatch.customerId)).toBe(CUSTOMER_ID);
  });

  it("customer dashboard empty state returns zeros and 12-status overview", async () => {
    const token = await tokenFor(privateKey, CUSTOMER_ID, "customer");
    mocks.reqAggregate.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    mocks.payAggregate.mockResolvedValueOnce([]);
    mocks.reqFind.mockReturnValue(makeFindChain([]));

    const res = await request(app("customer")).get("/api/customer/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const c = res.body.data.cards;
    expect(c.totalRequests).toBe(0);
    expect(c.pendingRequests).toBe(0);
    expect(c.scheduledPickups).toBe(0);
    expect(c.completedCollections).toBe(0);
    expect(c.totalWasteCollectedKg).toBe(0);
    expect(c.totalAmountPaidMinor).toBe(0);
    expect(res.body.data.recentRequests).toEqual([]);
    expect(res.body.data.statusOverview.every((s: { count: number }) => s.count === 0)).toBe(true);
  });

  it("rejects wrong role for customer dashboard", async () => {
    const token = await tokenFor(privateKey, OPERATOR_ID, "operator");
    const res = await request(app("operator")).get("/api/customer/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("operator dashboard is scoped to own operator and returns 12-month zero-filled series", async () => {
    const token = await tokenFor(privateKey, OPERATOR_ID, "operator");
    mocks.reqAggregate
      .mockResolvedValueOnce([{ _id: "APPROVED", count: 1 }, { _id: "COMPLETED", count: 2 }]) // counts
      .mockResolvedValueOnce([{ _id: null, total: 30 }]) // waste
      .mockResolvedValueOnce([]) // monthly assigned
      .mockResolvedValueOnce([]) // monthly collected
      .mockResolvedValueOnce([]); // category
    const res = await request(app("operator")).get("/api/operator/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.cards.totalAssignedRequests).toBe(3);
    expect(d.cards.newAssignedRequests).toBe(1);
    expect(d.cards.completedRequests).toBe(2);
    expect(d.cards.totalCollectedWasteKg).toBe(30);
    expect(d.monthlyCollectionStats).toHaveLength(12);
    expect(d.monthlyCollectionStats.every((m: { assignedCount: number; collectedCount: number; collectedWeightKg: number }) => m.assignedCount === 0 && m.collectedCount === 0 && m.collectedWeightKg === 0)).toBe(true);
    // scoped
    const firstMatch = mocks.reqAggregate.mock.calls[0][0][0].$match;
    expect(String(firstMatch.operatorId)).toBe(OPERATOR_ID);
  });

  it("operator cannot access admin dashboard and customer cannot access operator dashboard", async () => {
    const opToken = await tokenFor(privateKey, OPERATOR_ID, "operator");
    const custToken = await tokenFor(privateKey, CUSTOMER_ID, "customer");
    const a = await request(app("operator")).get("/api/admin/dashboard").set("Authorization", `Bearer ${opToken}`);
    expect(a.status).toBe(403);
    const b = await request(app("customer")).get("/api/operator/dashboard").set("Authorization", `Bearer ${custToken}`);
    expect(b.status).toBe(403);
  });

  it("admin dashboard returns shape, 12-month zero-fill, and revenue uses PAID+paidAt only", async () => {
    const token = await tokenFor(privateKey, ADMIN_ID, "admin");
    mocks.userCountDocuments.mockResolvedValueOnce(5).mockResolvedValueOnce(2); // customers, operators
    mocks.reqAggregate
      .mockResolvedValueOnce([{ _id: "COMPLETED", count: 4 }, { _id: "REQUESTED", count: 3 }]) // counts
      .mockResolvedValueOnce([{ _id: null, total: 55 }]) // waste
      .mockResolvedValueOnce([{ _id: null, total: 20 }]) // recycled
      .mockResolvedValueOnce([]) // monthly requests
      .mockResolvedValueOnce([]) // category
      .mockResolvedValueOnce([]) // recycledVsNon
      .mockResolvedValueOnce([]) // monthly waste
      .mockResolvedValueOnce([]) // area
      .mockResolvedValueOnce([]); // center
    mocks.payAggregate
      .mockResolvedValueOnce([{ _id: null, total: 9900 }]) // revenueAgg
      .mockResolvedValueOnce([]); // monthly revenue

    const res = await request(app("admin")).get("/api/admin/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.cards.totalCustomers).toBe(5);
    expect(d.cards.totalOperators).toBe(2);
    expect(d.cards.totalCollectionRequests).toBe(7);
    expect(d.cards.completedRequests).toBe(4);
    expect(d.cards.totalWasteCollectedKg).toBe(55);
    expect(d.cards.totalRecycledWasteKg).toBe(20);
    expect(d.cards.totalRevenueMinor).toBe(9900);
    expect(d.monthlyCollectionRequests).toHaveLength(12);
    expect(d.monthlyRevenue).toHaveLength(12);
    expect(d.monthlyWasteCollectionStats).toHaveLength(12);
    expect(d.monthlyCollectionRequests.every((m: { count: number }) => m.count === 0)).toBe(true);
    expect(d.monthlyRevenue.every((m: { amountMinor: number }) => m.amountMinor === 0)).toBe(true);
    expect(d.statusDistribution).toHaveLength(9);

    // revenue aggregate match enforces PAID + paidAt date (no updatedAt fallback)
    const revMatch = mocks.payAggregate.mock.calls[0][0][0].$match;
    expect(revMatch.status).toBe("PAID");
    expect(revMatch.paidAt).toEqual({ $type: "date" });
    // monthly revenue also enforces paidAt exists
    const monthlyRevMatch = mocks.payAggregate.mock.calls[1][0][0].$match;
    expect(monthlyRevMatch.status).toBe("PAID");
    expect(monthlyRevMatch.paidAt.$type).toBe("date");
  });

  it("admin dashboard excludes PAID-without-paidAt from revenue by filter contract (empty result when only such payments exist)", async () => {
    const token = await tokenFor(privateKey, ADMIN_ID, "admin");
    mocks.userCountDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    mocks.reqAggregate.mockResolvedValue([]); // all request aggs
    // first call is revenueAgg, second monthly revenue - both return empty because PAID-without-paidAt is filtered out by query
    mocks.payAggregate.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const res = await request(app("admin")).get("/api/admin/dashboard").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.cards.totalRevenueMinor).toBe(0);
    expect(res.body.data.monthlyRevenue.every((m: { amountMinor: number }) => m.amountMinor === 0)).toBe(true);
    const revMatch = mocks.payAggregate.mock.calls[0][0][0].$match;
    expect(revMatch).toEqual({ status: "PAID", paidAt: { $type: "date" } });
  });
});
