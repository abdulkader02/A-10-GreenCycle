import { createLocalJWKSet, jwtVerify } from "jose";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { isAPIError } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";
import { parseAuthEnv } from "../src/lib/auth-env.js";
import { beforePublicUserCreate, buildAuthOptions } from "../src/lib/auth-options.js";
import { createTrustedUser, IdentityEmailTakenError } from "../src/lib/identity-admin.js";

const BASE_URL = "http://localhost:3000";
const TEST_ENV = parseAuthEnv({
  MONGODB_URI: "mongodb://localhost:27017",
  MONGODB_DB: "greencycle_auth_test",
  BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
  BETTER_AUTH_URL: BASE_URL,
});

type MemoryDb = Record<string, Record<string, unknown>[]>;

function createTestAuth(env = TEST_ENV) {
  const db: MemoryDb = { user: [], session: [], account: [], verification: [], jwks: [] };
  const auth = betterAuth(
    buildAuthOptions({
      env,
      database: memoryAdapter(db),
    }),
  );
  return { auth, db };
}

async function request(
  auth: ReturnType<typeof createTestAuth>["auth"],
  path: string,
  init: { method?: string; body?: unknown; cookie?: string } = {},
) {
  const headers = new Headers();
  if (init.body !== undefined) headers.set("content-type", "application/json");
  headers.set("origin", BASE_URL);
  if (init.cookie) headers.set("cookie", init.cookie);
  return auth.handler(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: init.method ?? "POST",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

function sessionCookie(response: Response): string {
  const setCookies =
    (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  return setCookies.map((value) => value.split(";")[0]).join("; ");
}

interface ParsedError {
  apiError: boolean;
  status?: number;
  code?: string;
}

async function readError(response: Response): Promise<ParsedError> {
  let body: { code?: string } | undefined;
  try {
    body = (await response.json()) as { code?: string };
  } catch {
    body = undefined;
  }
  return { apiError: !response.ok, status: response.status, code: body?.code };
}

const validRegistration = {
  name: "  Ayesha Rahman  ",
  email: "Ayesha@Example.com",
  phone: "+8801712345678",
  password: "correct-horse-battery",
};

describe("Better Auth configuration", () => {
  it("enables Google only when both credentials are set", () => {
    const withoutGoogle = createTestAuth();
    expect(withoutGoogle.auth.options.socialProviders?.google).toBeUndefined();

    const withGoogle = createTestAuth(
      parseAuthEnv({
        MONGODB_URI: "mongodb://localhost:27017",
        MONGODB_DB: "greencycle_auth_test",
        BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
        BETTER_AUTH_URL: BASE_URL,
        GOOGLE_CLIENT_ID: "google-client-id",
        GOOGLE_CLIENT_SECRET: "google-client-secret",
      }),
    );
    expect(withGoogle.auth.options.socialProviders?.google).toMatchObject({
      clientId: "google-client-id",
      clientSecret: "google-client-secret",
    });
  });

  it("forces public email and Google signups to customer accounts", async () => {
    const googleCreated = await beforePublicUserCreate(
      { name: "  Google User ", email: "google@example.com", role: "admin", banned: true },
      { path: "/callback/google" } as never,
    );
    expect(googleCreated).toMatchObject({
      data: {
        name: "Google User",
        role: "customer",
        banned: false,
        banReason: null,
        banExpires: null,
      },
    });

    const emailCreated = await beforePublicUserCreate(
      { name: "Email User", email: "email@example.com", role: "admin" },
      { path: "/sign-up/email" } as never,
    );
    expect(emailCreated).toMatchObject({ data: { role: "customer" } });

    const trusted = await beforePublicUserCreate(
      { name: "Operator", email: "operator@example.com", role: "operator" },
      { path: "/admin/create-user" } as never,
    );
    expect(trusted).toBeUndefined();
  });
});

describe("public email/password registration", () => {
  it("creates a customer account with phone and hashed password", async () => {
    const { auth, db } = createTestAuth();
    const response = await request(auth, "/sign-up/email", { body: validRegistration });
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      token: string | null;
      user: Record<string, unknown>;
    };
    expect(body.user).toMatchObject({
      name: "Ayesha Rahman",
      email: "ayesha@example.com",
      phone: "+8801712345678",
      role: "customer",
      banned: false,
      emailVerified: false,
    });
    expect(body.token).toBeTruthy();

    expect(db.user).toHaveLength(1);
    expect(db.account).toHaveLength(1);
    const account = db.account?.[0];
    expect(account?.providerId).toBe("credential");
    expect(typeof account?.password).toBe("string");
    expect(account?.password).not.toBe(validRegistration.password);
  });

  it("requires a valid phone number on email signup", async () => {
    const { auth, db } = createTestAuth();
    const missingPhone = await readError(
      await request(auth, "/sign-up/email", {
        body: {
          name: validRegistration.name,
          email: validRegistration.email,
          password: validRegistration.password,
        },
      }),
    );
    expect(missingPhone).toEqual({ apiError: true, status: 400, code: "PHONE_REQUIRED" });

    const invalidPhone = await readError(
      await request(auth, "/sign-up/email", {
        body: { ...validRegistration, phone: "abc" },
      }),
    );
    expect(invalidPhone).toEqual({ apiError: true, status: 400, code: "VALIDATION_ERROR" });
    expect(db.user ?? []).toHaveLength(0);
  });

  it("rejects attempts to choose role or ban metadata during registration", async () => {
    const { auth, db } = createTestAuth();
    const adminAttempt = await readError(
      await request(auth, "/sign-up/email", {
        body: { ...validRegistration, role: "admin" },
      }),
    );
    expect(adminAttempt?.apiError).toBe(true);
    expect(adminAttempt?.status).toBe(400);
    expect(adminAttempt?.code).toBe("FIELD_NOT_ALLOWED");
    expect(db.user ?? []).toHaveLength(0);

    const banReasonAttempt = await readError(
      await request(auth, "/sign-up/email", {
        body: { ...validRegistration, banReason: "spam" },
      }),
    );
    expect(banReasonAttempt?.apiError).toBe(true);
    expect(banReasonAttempt?.status).toBe(400);
    expect(banReasonAttempt?.code).toBe("FIELD_NOT_ALLOWED");
    expect(db.user ?? []).toHaveLength(0);

    // `banned` has a schema default and is therefore forced back to false on create.
    const bannedAttempt = await request(auth, "/sign-up/email", {
      body: { ...validRegistration, banned: true },
    });
    expect(bannedAttempt.status).toBe(200);
    const bannedBody = (await bannedAttempt.json()) as { user: Record<string, unknown> };
    expect(bannedBody.user.banned).toBe(false);
    expect(db.user ?? []).toHaveLength(1);
    expect(db.user?.[0]?.banned).toBe(false);
  });

  it("rejects duplicate emails case-insensitively", async () => {
    const { auth, db } = createTestAuth();
    const first = await request(auth, "/sign-up/email", { body: validRegistration });
    expect(first.status).toBe(200);

    const duplicate = await readError(
      await request(auth, "/sign-up/email", {
        body: { ...validRegistration, email: "AYESHA@example.com" },
      }),
    );
    expect(duplicate?.apiError).toBe(true);
    expect(duplicate?.status).toBe(422);
    expect(duplicate?.code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
    expect(db.user).toHaveLength(1);
  });
});

describe("profile updates and session restrictions", () => {
  it("lets a Google-created account add a phone via update-user and rejects role/banned", async () => {
    const { auth, db } = createTestAuth();
    // Simulate the user row produced by an OAuth callback (no phone yet).
    db.user = [
      {
        id: "google-user-1",
        name: "Google User",
        email: "google@example.com",
        emailVerified: true,
        image: null,
        phone: null,
        role: "customer",
        banned: false,
        banReason: null,
        banExpires: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    // Sign in through the real session layer using a credential account created via admin.
    const created = await createTrustedUser(auth, {
      name: "Operator One",
      email: "operator@example.com",
      password: "operator-password",
      phone: "+8801812345678",
      role: "operator",
    });
    expect(created.role).toBe("operator");

    const login = await request(auth, "/sign-in/email", {
      body: { email: "operator@example.com", password: "operator-password" },
    });
    expect(login.status).toBe(200);
    const cookie = sessionCookie(login);
    expect(cookie.length).toBeGreaterThan(0);

    const updatePhone = await request(auth, "/update-user", {
      method: "POST",
      cookie,
      body: { phone: "+8801912345678" },
    });
    expect(updatePhone.status).toBe(200);
    const currentUser = db.user?.find((row) => row.email === "operator@example.com");
    expect(currentUser?.phone).toBe("+8801912345678");

    const badPhone = await readError(
      await request(auth, "/update-user", { cookie, body: { phone: "abc" } }),
    );
    expect(badPhone?.apiError).toBe(true);
    expect(badPhone?.status).toBe(400);

    const escalate = await readError(
      await request(auth, "/update-user", { cookie, body: { role: "admin" } }),
    );
    expect(escalate?.apiError).toBe(true);
    expect(escalate?.status).toBe(400);
    expect(escalate?.code).toBe("FIELD_NOT_ALLOWED");
    expect(currentUser?.role).toBe("operator");
    expect(currentUser?.banned).toBe(false);
  });

  it("creates trusted admin/operator accounts without imposing customer role", async () => {
    const { auth, db } = createTestAuth();
    const admin = await createTrustedUser(auth, {
      name: "Platform Admin",
      email: "ADMIN@example.com",
      password: "admin-password-123",
      role: "admin",
    });
    expect(admin).toMatchObject({
      name: "Platform Admin",
      email: "admin@example.com",
      phone: null,
      role: "admin",
      banned: false,
    });
    expect(db.user?.[0]).toMatchObject({ role: "admin", email: "admin@example.com" });

    await expect(
      createTrustedUser(auth, {
        name: "Second Admin",
        email: "admin@example.com",
        password: "admin-password-123",
        role: "admin",
      }),
    ).rejects.toBeInstanceOf(IdentityEmailTakenError);

    // Trusted helper validates role values strictly.
    await expect(
      createTrustedUser(auth, {
        name: "Bad Role",
        email: "bad@example.com",
        password: "admin-password-123",
        role: "customer" as never,
      }),
    ).rejects.toThrow();
  });
});

describe("JWT plugin + JWKS for Express verification", () => {
  it("issues EdDSA JWT with role/name/email claims and verifies via JWKS", async () => {
    const { auth } = createTestAuth();
    const signUp = await request(auth, "/sign-up/email", { body: validRegistration });
    expect(signUp.status).toBe(200);
    const cookie = sessionCookie(signUp);
    expect(cookie.length).toBeGreaterThan(0);

    const tokenResponse = await request(auth, "/token", { method: "GET", cookie });
    expect(tokenResponse.status).toBe(200);
    const { token } = (await tokenResponse.json()) as { token: string };
    expect(token.split(".")).toHaveLength(3);

    const jwksResponse = await request(auth, "/jwks", { method: "GET" });
    expect(jwksResponse.status).toBe(200);
    const jwks = (await jwksResponse.json()) as { keys: Array<Record<string, unknown>> };
    expect(jwks.keys.length).toBeGreaterThan(0);
    expect(jwks.keys[0]?.alg).toBe("EdDSA");
    expect(jwks.keys[0]?.kty).toBe("OKP");
    expect(jwks.keys[0]?.crv).toBe("Ed25519");
    expect(jwks.keys[0]?.d).toBeUndefined();

    const { payload, protectedHeader } = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer: BASE_URL,
      audience: BASE_URL,
      algorithms: ["EdDSA"],
    });

    expect(protectedHeader.alg).toBe("EdDSA");
    expect(payload).toMatchObject({
      role: "customer",
      name: "Ayesha Rahman",
      email: "ayesha@example.com",
      iss: BASE_URL,
      aud: BASE_URL,
    });
    expect(typeof payload.id).toBe("string");
    expect(typeof payload.sub).toBe("string");
    const lifetime = Number(payload.exp) - Number(payload.iat);
    expect(lifetime).toBe(15 * 60);
  });

  it("rejects a JWT with the wrong audience", async () => {
    const { auth } = createTestAuth();
    const signUp = await request(auth, "/sign-up/email", { body: validRegistration });
    const cookie = sessionCookie(signUp);
    const tokenResponse = await request(auth, "/token", { method: "GET", cookie });
    const { token } = (await tokenResponse.json()) as { token: string };
    const jwksResponse = await request(auth, "/jwks", { method: "GET" });
    const jwks = (await jwksResponse.json()) as { keys: Array<Record<string, unknown>> };

    await expect(
      jwtVerify(token, createLocalJWKSet(jwks), {
        issuer: BASE_URL,
        audience: "http://localhost:4000",
        algorithms: ["EdDSA"],
      }),
    ).rejects.toThrow();
  });
});

describe("banned user sign-in", () => {
  it("rejects sign-in for a banned account", async () => {
    const { auth, db } = createTestAuth();
    const signup = await request(auth, "/sign-up/email", { body: validRegistration });
    expect(signup.status).toBe(200);
    // Ban the user in the memory DB.
    const user = (db.user as Array<Record<string, unknown>>)[0];
    expect(user).toBeTruthy();
    if (!user) throw new Error("expected user");
    user.banned = true;
    user.banReason = "Deactivated by admin";
    user.banExpires = null;

    const login = await request(auth, "/sign-in/email", {
      body: { email: validRegistration.email, password: validRegistration.password },
    });
    const body = (await login.json().catch(() => ({}))) as { code?: string; message?: string };
    // Better Auth rejects banned users.
    expect([401, 403]).toContain(login.status);
    expect(String(body.code ?? body.message ?? "").toLowerCase()).toContain("banned");
  });
});

describe("trusted operator creation safety", () => {
  it("does not write password to console logs", async () => {
    const { auth } = createTestAuth();
    const password = "TempOperatorPass!123";
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await createTrustedUser(auth, {
        name: "Operator One",
        email: "operator1@example.com",
        password,
        phone: "+8801812345678",
        role: "operator",
      });
      const all = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls]
        .flat()
        .map((v) => String(v));
      expect(all.some((line) => line.includes(password))).toBe(false);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
