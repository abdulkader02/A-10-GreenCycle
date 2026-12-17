import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";

const ISSUER = "http://localhost:3000";
const USER_ID = "507f1f77bcf86cd799439011";

async function makeAuth() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "test-key-1";
  const jwks = createLocalJWKSet({ keys: [publicJwk] });
  return { privateKey, jwks };
}

async function tokenFor(privateKey: CryptoKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin", name: "Admin", email: "admin@example.com" })
    .setProtectedHeader({ alg: "EdDSA", kid: "test-key-1" })
    .setIssuedAt(now)
    .setIssuer(ISSUER)
    .setAudience(ISSUER)
    .setSubject(USER_ID)
    .setExpirationTime(now + 900)
    .sign(privateKey);
}

describe("POST /api/uploads/image", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const made = await makeAuth();
    privateKey = made.privateKey;
    jwks = made.jwks;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.IMGBB_API_KEY;
    delete process.env.MAX_UPLOAD_BYTES;
  });

  function makeApp(role: "admin" | "customer" | "operator" = "admin") {
    return createApp({
      webOrigin: "http://localhost:3000",
      auth: {
        issuer: ISSUER,
        audience: ISSUER,
        jwks,
        loadUser: async () => ({
          name: "User",
          email: "u@example.com",
          role,
          phone: null,
          image: null,
          banned: false,
          banExpires: null,
        }),
      },
    });
  }

  it("rejects wrong role for category-image purpose", async () => {
    const app = makeApp("customer");
    const token = await tokenFor(privateKey);
    const res = await request(app)
      .post("/api/uploads/image")
      .set("Authorization", `Bearer ${token}`)
      .field("purpose", "category-image")
      .attach("file", Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: "a.png", contentType: "image/png" });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("rejects invalid file type by magic bytes", async () => {
    const app = makeApp("admin");
    const token = await tokenFor(privateKey);
    const res = await request(app)
      .post("/api/uploads/image")
      .set("Authorization", `Bearer ${token}`)
      .field("purpose", "category-image")
      .attach("file", Buffer.from("not-an-image"), { filename: "a.png", contentType: "image/png" });

    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("uploads valid image to ImgBB and returns safe metadata", async () => {
    process.env.IMGBB_API_KEY = "test-imgbb-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          id: "img123",
          url: "https://i.ibb.co/abc/img.png",
          display_url: "https://i.ibb.co/abc/img.png",
          width: "100",
          height: "80",
          size: "1234",
        },
      }),
    }));

    const app = makeApp("admin");
    const token = await tokenFor(privateKey);
    // Minimal valid 1x1 transparent PNG.
    const png = Buffer.from(
      "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
      "hex",
    );
    const res = await request(app)
      .post("/api/uploads/image")
      .set("Authorization", `Bearer ${token}`)
      .field("purpose", "category-image")
      .attach("file", png, { filename: "plastic.png", contentType: "image/png" });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      url: "https://i.ibb.co/abc/img.png",
      imageId: "img123",
      purpose: "category-image",
      format: "png",
      width: 100,
      height: 80,
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
