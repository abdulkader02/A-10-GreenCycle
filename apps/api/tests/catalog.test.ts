import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  catFind: vi.fn(),
  catFindOne: vi.fn(),
  catFindById: vi.fn(),
  catCreate: vi.fn(),
  catFindByIdAndUpdate: vi.fn(),
  catDeleteOne: vi.fn(),
  catCountDocuments: vi.fn(),
  areaFind: vi.fn(),
  areaFindById: vi.fn(),
  areaCreate: vi.fn(),
  areaFindByIdAndUpdate: vi.fn(),
  areaDeleteOne: vi.fn(),
  areaCountDocuments: vi.fn(),
  centerFind: vi.fn(),
  centerFindById: vi.fn(),
  centerCreate: vi.fn(),
  centerFindByIdAndUpdate: vi.fn(),
  centerDeleteOne: vi.fn(),
  centerCountDocuments: vi.fn(),
  reqExists: vi.fn(),
  reqCountDocuments: vi.fn(),
}));

vi.mock("../src/models/WasteCategory.js", () => ({
  WasteCategory: { find: mocks.catFind, findOne: mocks.catFindOne, findById: mocks.catFindById, create: mocks.catCreate, findByIdAndUpdate: mocks.catFindByIdAndUpdate, deleteOne: mocks.catDeleteOne, countDocuments: mocks.catCountDocuments },
}));
vi.mock("../src/models/ServiceArea.js", () => ({
  ServiceArea: { find: mocks.areaFind, findById: mocks.areaFindById, create: mocks.areaCreate, findByIdAndUpdate: mocks.areaFindByIdAndUpdate, deleteOne: mocks.areaDeleteOne, countDocuments: mocks.areaCountDocuments },
}));
vi.mock("../src/models/RecyclingCenter.js", () => ({
  RecyclingCenter: { find: mocks.centerFind, findById: mocks.centerFindById, create: mocks.centerCreate, findByIdAndUpdate: mocks.centerFindByIdAndUpdate, deleteOne: mocks.centerDeleteOne, countDocuments: mocks.centerCountDocuments },
}));
vi.mock("../src/models/CollectionRequest.js", () => ({
  CollectionRequest: { exists: mocks.reqExists, countDocuments: mocks.reqCountDocuments },
}));

import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const ID = "507f1f77bcf86cd799439011";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "k1";
  return { privateKey, jwks: createLocalJWKSet({ keys: [publicJwk] }) };
}
async function tokenFor(privateKey: CryptoKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin" }).setProtectedHeader({ alg: "EdDSA", kid: "k1" }).setIssuer(ISSUER).setAudience(ISSUER).setSubject(ID).setIssuedAt(now).setExpirationTime(now + 900).sign(privateKey);
}

describe("catalog APIs (Stage 4)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => { const m = await makeAuth(); privateKey = m.privateKey; jwks = m.jwks; });
  beforeEach(() => { vi.clearAllMocks(); });

  function app(role: "admin" | "customer" | "operator" = "admin") {
    return createApp({ webOrigin: "http://localhost:3000", auth: { issuer: ISSUER, audience: ISSUER, jwks, loadUser: async () => ({ name: "U", email: "u@e.com", role, phone: null, image: null, banned: false, banExpires: null }) } });
  }

  it("returns active categories only on public endpoint", async () => {
    mocks.catFind.mockReturnValue({ sort: () => ({ lean: async () => [{ _id: ID, name: "Plastic", description: "desc", acceptedExamples: ["bottles"], imageUrl: "https://i.ibb.co/a.png", pricePerKgMinor: 1500, isActive: true }] }) });
    const res = await request(app("customer")).get("/api/categories");
    expect(res.status).toBe(200);
    expect(mocks.catFind).toHaveBeenCalledWith({ isActive: true });
    expect(res.body.data[0].name).toBe("Plastic");
  });

  it("blocks non-admin from admin category create (wrong role)", async () => {
    const token = await tokenFor(privateKey);
    const res = await request(app("customer")).post("/api/admin/categories").set("Authorization", `Bearer ${token}`).send({ name: "Plastic" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("returns 409 CATEGORY_IN_USE when deleting used category", async () => {
    const token = await tokenFor(privateKey);
    mocks.catFindById.mockReturnValue({ lean: async () => ({ _id: ID, name: "Plastic" }) });
    mocks.reqExists.mockResolvedValue({ _id: "x" });
    const res = await request(app("admin")).delete(`/api/admin/categories/${ID}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CATEGORY_IN_USE");
    expect(mocks.catDeleteOne).not.toHaveBeenCalled();
  });

  it("returns 409 AREA_IN_USE when deleting used service area", async () => {
    const token = await tokenFor(privateKey);
    mocks.areaFindById.mockReturnValue({ lean: async () => ({ _id: ID, name: "Dhanmondi" }) });
    mocks.reqExists.mockResolvedValue({ _id: "x" });
    const res = await request(app("admin")).delete(`/api/admin/areas/${ID}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("AREA_IN_USE");
  });

  it("returns 409 CENTER_IN_USE when deleting used recycling center", async () => {
    const token = await tokenFor(privateKey);
    mocks.centerFindById.mockReturnValue({ lean: async () => ({ _id: ID, name: "Center" }) });
    mocks.reqExists.mockResolvedValue({ _id: "x" });
    const res = await request(app("admin")).delete(`/api/admin/recycling-centers/${ID}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CENTER_IN_USE");
  });

  it("returns active service areas only for authenticated users", async () => {
    const token = await tokenFor(privateKey);
    mocks.areaFind.mockReturnValue({ sort: () => ({ lean: async () => [{ _id: ID, name: "Dhanmondi", city: "Dhaka", description: "", isActive: true }] }) });
    const res = await request(app("admin")).get("/api/service-areas").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(mocks.areaFind).toHaveBeenCalledWith({ isActive: true });
  });
});
