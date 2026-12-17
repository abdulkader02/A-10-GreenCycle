import { describe, expect, it } from "vitest";
import { isGoogleAuthEnabled, parseAuthEnv } from "../src/lib/auth-env.js";

const BASE_ENV = {
  MONGODB_URI: "mongodb://localhost:27017",
  MONGODB_DB: "greencycle_test",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000/",
};

describe("parseAuthEnv", () => {
  it("parses valid auth environment and normalizes the base URL", () => {
    const env = parseAuthEnv(BASE_ENV);

    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(env.MONGODB_DB).toBe("greencycle_test");
    expect(env.NODE_ENV).toBe("development");
    expect(isGoogleAuthEnabled(env)).toBe(false);
  });

  it("accepts Google credentials only when both are present", () => {
    const env = parseAuthEnv({
      ...BASE_ENV,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
    });
    expect(isGoogleAuthEnabled(env)).toBe(true);

    expect(() => parseAuthEnv({ ...BASE_ENV, GOOGLE_CLIENT_ID: "client-id" })).toThrow(
      /GOOGLE_CLIENT_SECRET/,
    );
    expect(() => parseAuthEnv({ ...BASE_ENV, GOOGLE_CLIENT_SECRET: "client-secret" })).toThrow(
      /GOOGLE_CLIENT_ID/,
    );
  });

  it("treats blank Google values as unset", () => {
    const env = parseAuthEnv({
      ...BASE_ENV,
      GOOGLE_CLIENT_ID: "   ",
      GOOGLE_CLIENT_SECRET: "",
    });
    expect(isGoogleAuthEnabled(env)).toBe(false);
  });

  it("fails fast listing variable names without leaking secret values", () => {
    const weakSecret = "too-short-secret-value";
    let caught: Error | undefined;
    try {
      parseAuthEnv({ ...BASE_ENV, BETTER_AUTH_SECRET: weakSecret, BETTER_AUTH_URL: "not-a-url" });
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught?.message).toContain("BETTER_AUTH_SECRET");
    expect(caught?.message).toContain("BETTER_AUTH_URL");
    expect(caught?.message).not.toContain(weakSecret);
  });
});
