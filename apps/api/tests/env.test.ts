import { describe, expect, it } from "vitest";
import { parseApiEnv, resolveJwksUrl } from "../src/config/env.js";

describe("parseApiEnv", () => {
  it("parses valid environment variables with defaults", () => {
    const env = parseApiEnv({
      MONGODB_URI: "mongodb://localhost:27017",
      BETTER_AUTH_URL: "http://localhost:3000/",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(4000);
    expect(env.MONGODB_URI).toBe("mongodb://localhost:27017");
    expect(env.MONGODB_DB).toBe("greencycle");
    expect(env.WEB_ORIGIN).toBe("http://localhost:3000");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(env.BETTER_AUTH_JWKS_URL).toBeUndefined();
    expect(resolveJwksUrl(env)).toBe("http://localhost:3000/api/auth/jwks");
  });

  it("fails fast naming missing variable without leaking secret values", () => {
    expect(() =>
      parseApiEnv({
        WEB_ORIGIN: "not-a-url",
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it("does not define a default platform currency", () => {
    const env = parseApiEnv({
      MONGODB_URI: "mongodb://localhost:27017",
      BETTER_AUTH_URL: "http://localhost:3000",
    }) as Record<string, unknown>;

    expect(env.STRIPE_CURRENCY).toBeUndefined();
  });
});
