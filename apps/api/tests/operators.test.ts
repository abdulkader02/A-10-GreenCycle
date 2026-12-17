import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  countDocuments: vi.fn(),
  findOne: vi.fn(),
  aggregate: vi.fn(),
  paymentCount: vi.fn(),
  userFind: vi.fn(),
  userFindOne: vi.fn(),
  userCount: vi.fn(),
}));

vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: {
    find: mocks.find,
    countDocuments: mocks.countDocuments,
    aggregate: mocks.aggregate,
  },
}));

vi.mock("../src/models/Payment.js", () => ({
  Payment: { countDocuments: mocks.paymentCount },
}));

vi.mock("mongoose", async () => {
  const actual = await vi.importActual<typeof import("mongoose")>("mongoose");
  return {
    ...actual,
    default: {
      ...actual.default,
      connection: {
        collection: () => ({
          find: mocks.userFind,
          findOne: mocks.userFindOne,
          countDocuments: mocks.userCount,
        }),
      },
    },
  };
});

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const OP_ID = "507f1f77bcf86cd799439011";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin" }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject("507f1f77bcf86cd799439099").setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

describe("admin operator read endpoints", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); });

  function app(role: "admin" | "customer" | "operator" = "admin", opts?: { banned?: boolean }) {
    return createApp({ webOrigin: ISSUER, auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: null, image: null, banned: opts?.banned ?? false, banExpires: null }) } });
  }

  it("rejects non-admin for operator list (403)", async () => {
    const token = await tokenFor(privateKey);
    const res = await request(app("customer")).get("/api/admin/operators").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("returns 403 ACCOUNT_DISABLED for banned admin on GET /api/admin/operators", async () => {
    const token = await tokenFor(privateKey);
    const res = await request(app("admin", { banned: true })).get("/api/admin/operators").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
  });

  it("returns operator list with stats for admin", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFind.mockReturnValue({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => [{ _id: { toString: () => OP_ID }, name: "Op", email: "op@e.com", role: "operator", banned: false }] }) }) }) });
    mocks.userCount.mockResolvedValue(1);
    mocks.aggregate.mockResolvedValue([{ _id: OP_ID, assignedTotal: 2, activeAssigned: 1, completedAssigned: 1 }]);
    const res = await request(app("admin")).get("/api/admin/operators").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].name).toBe("Op");
    expect(res.body.data[0].stats.assignedTotal).toBe(2);
  });

  it("returns usage used=true when operator has assigned requests/payments", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: OP_ID });
    mocks.countDocuments.mockResolvedValue(2); // assigned requests
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => [{ _id: "r1" }, { _id: "r2" }] }) });
    mocks.paymentCount.mockResolvedValue(1);
    const res = await request(app("admin")).get(`/api/admin/operators/${OP_ID}/usage`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.used).toBe(true);
    expect(res.body.data.assignedRequestCount).toBe(2);
    expect(res.body.data.paymentCount).toBe(1);
  });

  it("returns usage used=false when operator has no records", async () => {
    const token = await tokenFor(privateKey);
    mocks.userFindOne.mockResolvedValue({ _id: OP_ID });
    mocks.countDocuments.mockResolvedValue(0);
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => [] }) });
    mocks.paymentCount.mockResolvedValue(0);
    const res = await request(app("admin")).get(`/api/admin/operators/${OP_ID}/usage`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.used).toBe(false);
  });
});
