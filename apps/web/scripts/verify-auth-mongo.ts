import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalJWKSet, jwtVerify } from "jose";
import { MongoClient } from "mongodb";
import { parseAuthEnv, type AuthEnv } from "../src/lib/auth-env.js";
import { createMongoAuth } from "../src/lib/auth-factory.js";
import { createTrustedUser, IdentityEmailTakenError } from "../src/lib/identity-admin.js";
import { loadWebEnvFiles } from "./env";

loadWebEnvFiles();

type AuthInstance = ReturnType<typeof createMongoAuth>;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function pass(message: string): void {
  console.log(`[verify-auth-mongo] PASS ${message}`);
}

async function request(
  auth: AuthInstance,
  baseUrl: string,
  route: string,
  init: { method?: string; body?: unknown; cookie?: string } = {},
): Promise<Response> {
  const headers = new Headers();
  if (init.body !== undefined) headers.set("content-type", "application/json");
  headers.set("origin", baseUrl);
  if (init.cookie) headers.set("cookie", init.cookie);
  return auth.handler(
    new Request(`${baseUrl}/api/auth${route}`, {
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

async function jsonBody<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function main(): Promise<void> {
  const baseEnv = parseAuthEnv(process.env);
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const webRoot = path.resolve(scriptDir, "..");
  const repoRoot = path.resolve(webRoot, "..", "..");
  const stamp = Date.now().toString(36);
  // Keep temp DB names short (Mongo/BSON limit 38 bytes in this environment).
  const tempPrefix = `gc_s2_${stamp}`;
  const tempDbName = `${tempPrefix}_v`;
  const bootstrapDbName = `${tempPrefix}_b`;
  assert(tempDbName !== baseEnv.MONGODB_DB, "Refusing to run against the configured database");

  const client = new MongoClient(baseEnv.MONGODB_URI);
  let connected = false;
  try {
    await client.connect();
    connected = true;
    console.log(`[verify-auth-mongo] Using temporary database ${tempDbName}`);

    const env: AuthEnv = { ...baseEnv, MONGODB_DB: tempDbName };
    const auth = createMongoAuth(env, client);
    const baseUrl = env.BETTER_AUTH_URL;
    const db = client.db(tempDbName);
    const users = db.collection("user");
    const accounts = db.collection("account");

    // --- Public email/password signup + user shape -----------------------
    const registration = {
      name: "  Ayesha Rahman  ",
      email: "Ayesha@Example.com",
      phone: "+8801712345678",
      password: "correct-horse-battery",
    };
    const signUp = await request(auth, baseUrl, "/sign-up/email", { body: registration });
    assert(signUp.status === 200, `sign-up failed with status ${signUp.status}`);
    const signUpBody = await jsonBody<{ token: string | null; user: Record<string, unknown> }>(signUp);
    assert(signUpBody.token, "sign-up did not issue a session token");
    assert(signUpBody.user.role === "customer", "public signup role must be customer");
    assert(signUpBody.user.banned === false, "public signup must not be banned");
    assert(signUpBody.user.email === "ayesha@example.com", "email must be normalized lowercase");
    assert(signUpBody.user.name === "Ayesha Rahman", "name must be trimmed");
    assert(signUpBody.user.phone === "+8801712345678", "phone must be stored");
    assert(signUpBody.user.emailVerified === false, "emailVerified default must be false");
    pass("public sign-up creates customer with role/phone restrictions");

    const storedUser = await users.findOne({ email: "ayesha@example.com" });
    assert(storedUser, "user document not found in MongoDB");
    assert(storedUser.role === "customer", "stored role mismatch");
    assert(storedUser.banned === false, "stored banned mismatch");
    assert(storedUser.phone === "+8801712345678", "stored phone mismatch");
    assert(storedUser.createdAt instanceof Date && storedUser.updatedAt instanceof Date, "timestamps missing");
    assert(storedUser.image === null || storedUser.image === undefined, "image should be empty");
    pass("user document fields match Better Auth/Mongoose model");

    const credentialAccount = await accounts.findOne({
      userId: storedUser._id,
      providerId: "credential",
    });
    assert(credentialAccount, "credential account not found");
    assert(typeof credentialAccount.password === "string", "password hash missing");
    assert(credentialAccount.password !== registration.password, "password must be hashed");
    assert(credentialAccount.password.includes(registration.password) === false, "password leaked in hash");
    pass("password stored hashed in credential account");

    // --- Email unique index + duplicate behaviour -------------------------
    const userIndexes = await users.indexes();
    const emailUniqueIndex = userIndexes.find(
      (index) => index.unique === true && index.key.email === 1,
    );
    assert(emailUniqueIndex, "unique email index missing on user collection");
    pass(`user unique email index present (${String(emailUniqueIndex.name)})`);

    let rawDuplicateCode: unknown;
    try {
      await users.insertOne({ email: "ayesha@example.com", name: "Duplicate" });
    } catch (error) {
      rawDuplicateCode = (error as { code?: unknown }).code;
    }
    assert(rawDuplicateCode === 11000, `raw duplicate email insert must fail with 11000 (got ${String(rawDuplicateCode)})`);
    pass("MongoDB duplicate-key E11000 rejects duplicate email at storage layer");

    const duplicateSignup = await request(auth, baseUrl, "/sign-up/email", {
      body: { ...registration, email: "AYESHA@example.com" },
    });
    const duplicateBody = await jsonBody<{ code?: string }>(duplicateSignup);
    assert(duplicateSignup.status === 422, `duplicate signup status ${duplicateSignup.status}`);
    assert(
      duplicateBody.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
      `unexpected duplicate error code ${String(duplicateBody.code)}`,
    );
    assert((await users.countDocuments({ email: "ayesha@example.com" })) === 1, "duplicate user created");
    pass("duplicate email rejected case-insensitively with 422");

    // --- Phone prerequisite and registration validation -------------------
    const missingPhone = await request(auth, baseUrl, "/sign-up/email", {
      body: {
        name: "No Phone",
        email: "nophone@example.com",
        password: "correct-horse-battery",
      },
    });
    const missingPhoneBody = await jsonBody<{ code?: string }>(missingPhone);
    assert(missingPhone.status === 400, `missing phone status ${missingPhone.status}`);
    assert(missingPhoneBody.code === "PHONE_REQUIRED", `missing phone code ${String(missingPhoneBody.code)}`);
    assert((await users.countDocuments({ email: "nophone@example.com" })) === 0, "user created without phone");

    const invalidPhone = await request(auth, baseUrl, "/sign-up/email", {
      body: { ...registration, email: "badphone@example.com", phone: "abc" },
    });
    const invalidPhoneBody = await jsonBody<{ code?: string }>(invalidPhone);
    assert(invalidPhone.status === 400, `invalid phone status ${invalidPhone.status}`);
    assert(invalidPhoneBody.code === "VALIDATION_ERROR", `invalid phone code ${String(invalidPhoneBody.code)}`);
    pass("phone required/validated before email signup creates user");

    // --- Role / ban field protection --------------------------------------
    const roleAttempt = await request(auth, baseUrl, "/sign-up/email", {
      body: { ...registration, email: "escalate@example.com", role: "admin" },
    });
    const roleAttemptBody = await jsonBody<{ code?: string }>(roleAttempt);
    assert(roleAttempt.status === 400, `role escalation status ${roleAttempt.status}`);
    assert(roleAttemptBody.code === "FIELD_NOT_ALLOWED", `role escalation code ${String(roleAttemptBody.code)}`);
    assert((await users.countDocuments({ email: "escalate@example.com" })) === 0, "role escalation created user");

    const banReasonAttempt = await request(auth, baseUrl, "/sign-up/email", {
      body: { ...registration, email: "banreason@example.com", banReason: "spam" },
    });
    const banReasonBody = await jsonBody<{ code?: string }>(banReasonAttempt);
    assert(banReasonAttempt.status === 400, `banReason attempt status ${banReasonAttempt.status}`);
    assert(banReasonBody.code === "FIELD_NOT_ALLOWED", `banReason code ${String(banReasonBody.code)}`);

    const bannedAttempt = await request(auth, baseUrl, "/sign-up/email", {
      body: { ...registration, email: "banned@example.com", banned: true },
    });
    assert(bannedAttempt.status === 200, `banned flag attempt status ${bannedAttempt.status}`);
    const bannedBody = await jsonBody<{ user: Record<string, unknown> }>(bannedAttempt);
    assert(bannedBody.user.banned === false, "banned:true must be ignored on public signup");
    assert((await users.findOne({ email: "banned@example.com" }))?.banned === false, "stored banned must be false");
    pass("public signup cannot set role, banReason, or banned status");

    // --- Trusted server-side creation (operator/admin) --------------------
    const operatorEmail = "operator@example.test";
    const operatorPassword = "operator-password-123";
    const operator = await createTrustedUser(auth, {
      name: "Operator One",
      email: operatorEmail,
      password: operatorPassword,
      role: "operator",
    });
    assert(operator.role === "operator", "trusted operator role mismatch");
    assert(operator.phone === null, "optional operator phone should default null");
    assert((await users.findOne({ email: operatorEmail }))?.role === "operator", "operator role not stored");

    const admin = await createTrustedUser(auth, {
      name: "Platform Admin",
      email: "admin@example.test",
      password: "admin-password-123",
      role: "admin",
    });
    assert(admin.role === "admin", "trusted admin role mismatch");
    let duplicateTrusted: unknown;
    try {
      await createTrustedUser(auth, {
        name: "Duplicate Admin",
        email: "admin@example.test",
        password: "admin-password-123",
        role: "admin",
      });
    } catch (error) {
      duplicateTrusted = error;
    }
    assert(duplicateTrusted instanceof IdentityEmailTakenError, "duplicate trusted email must map to EMAIL_TAKEN");
    pass("trusted creation assigns operator/admin roles and maps duplicate email");

    // --- Session + update-user restrictions (Google phone completion path)
    const login = await request(auth, baseUrl, "/sign-in/email", {
      body: { email: operatorEmail, password: operatorPassword },
    });
    assert(login.status === 200, `operator login failed with status ${login.status}`);
    const cookie = sessionCookie(login);
    assert(cookie.length > 0, "login did not issue session cookie");

    const updatePhone = await request(auth, baseUrl, "/update-user", {
      cookie,
      body: { phone: "+8801912345678" },
    });
    assert(updatePhone.status === 200, `update-user phone failed with status ${updatePhone.status}`);
    assert(
      (await users.findOne({ email: operatorEmail }))?.phone === "+8801912345678",
      "updated phone not persisted",
    );
    pass("update-user phone persists for profile completion");

    const badPhoneUpdate = await request(auth, baseUrl, "/update-user", {
      cookie,
      body: { phone: "abc" },
    });
    assert(badPhoneUpdate.status === 400, `invalid phone update status ${badPhoneUpdate.status}`);
    assert(
      (await users.findOne({ email: operatorEmail }))?.phone === "+8801912345678",
      "invalid phone must not overwrite stored phone",
    );

    const roleUpdate = await request(auth, baseUrl, "/update-user", {
      cookie,
      body: { role: "admin" },
    });
    const roleUpdateBody = await jsonBody<{ code?: string }>(roleUpdate);
    assert(roleUpdate.status === 400 && roleUpdateBody.code === "FIELD_NOT_ALLOWED", "update-user allowed role change");

    const bannedUpdate = await request(auth, baseUrl, "/update-user", {
      cookie,
      body: { banned: true },
    });
    const bannedUpdateBody = await jsonBody<{ code?: string }>(bannedUpdate);
    assert(bannedUpdate.status === 400 && bannedUpdateBody.code === "FIELD_NOT_ALLOWED", "update-user allowed banned change");
    const operatorAfter = await users.findOne({ email: operatorEmail });
    assert(operatorAfter?.role === "operator" && operatorAfter.banned === false, "user fields changed unexpectedly");
    pass("update-user rejects role/banned escalation and invalid phone");

    // --- JWT + JWKS verification ------------------------------------------
    const tokenResponse = await request(auth, baseUrl, "/token", { method: "GET", cookie });
    assert(tokenResponse.status === 200, `/token failed with status ${tokenResponse.status}`);
    const { token } = await jsonBody<{ token: string }>(tokenResponse);
    assert(token.split(".").length === 3, "token is not a JWT");

    const jwksResponse = await request(auth, baseUrl, "/jwks", { method: "GET" });
    assert(jwksResponse.status === 200, `/jwks failed with status ${jwksResponse.status}`);
    const jwks = await jsonBody<{ keys: Array<Record<string, unknown>> }>(jwksResponse);
    assert(jwks.keys.length > 0, "JWKS has no keys");
    assert(jwks.keys[0]?.alg === "EdDSA", "JWT alg must be EdDSA");
    assert(jwks.keys[0]?.kty === "OKP" && jwks.keys[0]?.crv === "Ed25519", "JWT key type mismatch");
    assert(jwks.keys[0]?.d === undefined, "private key must not be exposed in JWKS");

    const verified = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer: baseUrl,
      audience: baseUrl,
      algorithms: ["EdDSA"],
    });
    assert(verified.protectedHeader.alg === "EdDSA", "verified header alg mismatch");
    assert(verified.payload.role === "operator", "JWT role claim mismatch");
    assert(verified.payload.name === "Operator One", "JWT name claim mismatch");
    assert(verified.payload.email === operatorEmail, "JWT email claim mismatch");
    assert(typeof verified.payload.id === "string", "JWT id claim missing");
    assert(typeof verified.payload.sub === "string", "JWT sub claim missing");
    assert(
      Number(verified.payload.exp) - Number(verified.payload.iat) === 15 * 60,
      "JWT expiration must be 15 minutes",
    );
    pass("JWT EdDSA token issued with role/name/email and verifies against JWKS");

    let wrongAudienceRejected = false;
    try {
      await jwtVerify(token, createLocalJWKSet(jwks), {
        issuer: baseUrl,
        audience: "http://localhost:4000",
        algorithms: ["EdDSA"],
      });
    } catch {
      wrongAudienceRejected = true;
    }
    assert(wrongAudienceRejected, "JWT with wrong audience must be rejected");
    pass("JWT audience check rejects mismatched audience");

    // --- Bootstrap script idempotency (separate temp DB) ------------------
    const tsxCli = path.join(repoRoot, "node_modules", "tsx", "dist", "cli.mjs");
    const bootstrapScript = path.join(webRoot, "scripts", "bootstrap-admin.ts");
    assert(fs.existsSync(tsxCli), `tsx CLI not found at ${tsxCli}`);
    const bootstrapEnv = {
      ...process.env,
      MONGODB_DB: bootstrapDbName,
      ADMIN_NAME: "Bootstrap Admin",
      ADMIN_EMAIL: "bootstrap-admin@example.test",
      ADMIN_PASSWORD: "bootstrap-password-123",
      ADMIN_PHONE: "+8801700001111",
    };
    const firstRun = execFileSync(process.execPath, [tsxCli, bootstrapScript], {
      cwd: webRoot,
      env: bootstrapEnv,
      encoding: "utf8",
    });
    const secondRun = execFileSync(process.execPath, [tsxCli, bootstrapScript], {
      cwd: webRoot,
      env: bootstrapEnv,
      encoding: "utf8",
    });
    assert(firstRun.includes("Created admin account"), `bootstrap first run unexpected output: ${firstRun.trim()}`);
    assert(!firstRun.includes("bootstrap-password-123"), "bootstrap output leaked password");
    assert(secondRun.includes("already exists; skipping"), `bootstrap second run unexpected output: ${secondRun.trim()}`);

    const bootstrapDb = client.db(bootstrapDbName);
    const bootstrapAdmins = await bootstrapDb.collection("user").find({ role: "admin" }).toArray();
    assert(bootstrapAdmins.length === 1, `expected exactly 1 bootstrap admin, found ${bootstrapAdmins.length}`);
    const bootstrapAdmin = bootstrapAdmins[0];
    assert(bootstrapAdmin?.email === "bootstrap-admin@example.test", "bootstrap admin email mismatch");
    assert(bootstrapAdmin?.phone === "+8801700001111", "bootstrap admin phone mismatch");
    const bootstrapAccount = await bootstrapDb.collection("account").findOne({ userId: bootstrapAdmin?._id });
    assert(
      typeof bootstrapAccount?.password === "string" &&
        bootstrapAccount.password !== "bootstrap-password-123",
      "bootstrap admin password must be hashed",
    );

    const bootstrapAuth = createMongoAuth({ ...baseEnv, MONGODB_DB: bootstrapDbName }, client);
    const bootstrapLogin = await request(bootstrapAuth, baseUrl, "/sign-in/email", {
      body: { email: "bootstrap-admin@example.test", password: "bootstrap-password-123" },
    });
    assert(bootstrapLogin.status === 200, `bootstrap admin login failed with status ${bootstrapLogin.status}`);
    const bootstrapLoginBody = await jsonBody<{ user: Record<string, unknown> }>(bootstrapLogin);
    assert(bootstrapLoginBody.user.role === "admin", "bootstrap admin login role mismatch");
    pass("bootstrap-admin script creates one admin idempotently and can sign in");

    console.log("[verify-auth-mongo] ALL CHECKS PASSED");
  } finally {
    if (connected) {
      try {
        for (const dbName of [tempDbName, bootstrapDbName]) {
          if (dbName.startsWith(tempPrefix)) {
            await client.db(dbName).dropDatabase();
            console.log(`[verify-auth-mongo] Dropped temporary database ${dbName}`);
          }
        }
      } finally {
        await client.close();
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(`[verify-auth-mongo] FAILED: ${errorText(error)}`);
  process.exitCode = 1;
});
