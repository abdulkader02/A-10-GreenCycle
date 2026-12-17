import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { assertOwnership, isOwner } from "../src/middleware/ownership.js";
import type { AuthUserRecord } from "../src/middleware/auth.js";

const ISSUER = "http://localhost:3000";
const AUDIENCE = ISSUER;
const USER_ID = "507f1f77bcf86cd799439011";
const OTHER_ID = "507f1f77bcf86cd799439012";

async function makeJwks() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.alg = "EdDSA";
  publicJwk.kid = "test-key-1";
  const jwks = createLocalJWKSet({ keys: [publicJwk] });
  return { privateKey, jwks };
}

type Claims = Record<string, unknown>;

async function signToken(
  privateKey: CryptoKey,
  claims: Claims = {},
  options: { issuer?: string; audience?: string; expiresInSeconds?: number; subject?: string } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const builder = new SignJWT({
    role: "customer",
    name: "Test User",
    email: "test@example.com",
    ...claims,
  })
    .setProtectedHeader({ alg: "EdDSA", kid: "test-key-1" })
    .setIssuedAt(now)
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setSubject(options.subject ?? USER_ID)
    .setExpirationTime(now + (options.expiresInSeconds ?? 900));

  return builder.sign(privateKey);
}

function makeApp(args: {
  jwks: ReturnType<typeof createLocalJWKSet>;
  loadUser?: (userId: string) => Promise<AuthUserRecord | null>;
}) {
  return createApp({
    webOrigin: "http://localhost:3000",
    auth: {
      issuer: ISSUER,
      audience: AUDIENCE,
      jwks: args.jwks,
      loadUser:
        args.loadUser ??
        (async () => ({
          name: "Test User",
          email: "test@example.com",
          role: "customer",
          phone: "+8801700000000",
          image: null,
          banned: false,
          banExpires: null,
        })),
    },
    configureRoutes(app, auth) {
      app.get("/api/protected", auth.requireAuth, (req, res) => {
        res.json({ success: true, data: req.auth });
      });
      app.get("/api/admin-only", auth.requireAuth, auth.requireRole("admin"), (_req, res) => {
        res.json({ success: true, data: { ok: true } });
      });
      app.get("/api/operator-or-admin", auth.requireAuth, auth.requireRole("operator", "admin"), (_req, res) => {
        res.json({ success: true, data: { ok: true } });
      });
    },
  });
}

describe("JWT auth middleware", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const created = await makeJwks();
    privateKey = created.privateKey;
    jwks = created.jwks;
  });

  it("rejects missing Authorization header", async () => {
    const app = makeApp({ jwks });
    const res = await request(app).get("/api/protected");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Authentication is required" },
    });
  });

  it("rejects malformed Authorization header", async () => {
    const app = makeApp({ jwks });
    const res = await request(app).get("/api/protected").set("Authorization", "Token abc");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("accepts a valid Bearer token and attaches DB-authoritative auth user", async () => {
    const app = makeApp({
      jwks,
      loadUser: async (userId) => ({
        name: "DB Name",
        email: "db@example.com",
        role: "customer",
        phone: "+8801700000000",
        image: null,
        banned: false,
        banExpires: null,
        // prove DB role is used by giving a token role claim that would differ
        // (claims are not trusted for authorization)
        ...(userId ? {} : {}),
      }),
    });
    const token = await signToken(privateKey, { role: "admin", name: "Token Name" });
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        userId: USER_ID,
        role: "customer",
        name: "DB Name",
        email: "db@example.com",
        phone: "+8801700000000",
        image: null,
      },
    });
  });

  it("rejects expired token", async () => {
    const app = makeApp({ jwks });
    const token = await signToken(privateKey, {}, { expiresInSeconds: -60 });
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects wrong issuer", async () => {
    const app = makeApp({ jwks });
    const token = await signToken(privateKey, {}, { issuer: "http://evil.example" });
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects wrong audience", async () => {
    const app = makeApp({ jwks });
    const token = await signToken(privateKey, {}, { audience: "http://localhost:4000" });
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects token when user is missing", async () => {
    const app = makeApp({ jwks, loadUser: async () => null });
    const token = await signToken(privateKey);
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects banned user with valid JWT", async () => {
    const app = makeApp({
      jwks,
      loadUser: async () => ({
        name: "Banned User",
        email: "banned@example.com",
        role: "operator",
        phone: null,
        image: null,
        banned: true,
        banExpires: null,
      }),
    });
    const token = await signToken(privateKey);
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: { code: "ACCOUNT_DISABLED", message: "This account has been disabled" },
    });
  });

  it("allows user when ban has expired", async () => {
    const app = makeApp({
      jwks,
      loadUser: async () => ({
        name: "Temp Banned",
        email: "temp@example.com",
        role: "customer",
        phone: null,
        image: null,
        banned: true,
        banExpires: new Date(Date.now() - 60_000),
      }),
    });
    const token = await signToken(privateKey);
    const res = await request(app).get("/api/protected").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it("rejects wrong role with 403 FORBIDDEN", async () => {
    const app = makeApp({
      jwks,
      loadUser: async () => ({
        name: "Customer",
        email: "customer@example.com",
        role: "customer",
        phone: null,
        image: null,
        banned: false,
        banExpires: null,
      }),
    });
    const token = await signToken(privateKey);
    const res = await request(app).get("/api/admin-only").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "FORBIDDEN",
        message: "You do not have permission to access this resource",
      },
    });
  });

  it("allows matching role", async () => {
    const app = makeApp({
      jwks,
      loadUser: async () => ({
        name: "Admin",
        email: "admin@example.com",
        role: "admin",
        phone: null,
        image: null,
        banned: false,
        banExpires: null,
      }),
    });
    const token = await signToken(privateKey);
    const res = await request(app).get("/api/admin-only").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.ok).toBe(true);
  });
});

describe("ownership helper", () => {
  it("matches owner ids as strings", () => {
    expect(isOwner(USER_ID, { userId: USER_ID })).toBe(true);
    expect(isOwner(USER_ID, { userId: OTHER_ID })).toBe(false);
    expect(isOwner(undefined, { userId: USER_ID })).toBe(false);
  });

  it("throws FORBIDDEN for non-owner", () => {
    expect(() => assertOwnership(OTHER_ID, { userId: USER_ID })).toThrowError(
      expect.objectContaining({ status: 403, code: "FORBIDDEN" }),
    );
  });
});
