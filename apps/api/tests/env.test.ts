import { describe, expect, it } from "vitest";
import { parseApiEnv, resolveJwksUrl } from "../src/config/env.js";

const baseEnv = {
  MONGODB_URI: "mongodb://localhost:27017",
  BETTER_AUTH_URL: "http://localhost:3000/",
  STRIPE_SECRET_KEY: "sk_test_placeholder",
  STRIPE_WEBHOOK_SECRET: "whsec_placeholder",
  STRIPE_CURRENCY: "usd",
  BDT_TO_USD_RATE: "0.00801925",
} as const;

describe("parseApiEnv", () => {
  it("parses valid environment variables with defaults", () => {
    const env = parseApiEnv(baseEnv);

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(4000);
    expect(env.MONGODB_URI).toBe("mongodb://localhost:27017");
    expect(env.MONGODB_DB).toBe("greencycle");
    expect(env.WEB_ORIGIN).toBe("http://localhost:3000");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(env.BETTER_AUTH_JWKS_URL).toBeUndefined();
    expect(resolveJwksUrl(env)).toBe("http://localhost:3000/api/auth/jwks");
    expect(env.STRIPE_CURRENCY).toBe("usd");
    expect(env.BDT_TO_USD_RATE).toBe(0.00801925);
  });

  it("fails fast naming missing variable without leaking secret values", () => {
    expect(() =>
      parseApiEnv({
        WEB_ORIGIN: "not-a-url",
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it("requires STRIPE_CURRENCY to be explicitly usd (no default/fallback)", () => {
    expect(() =>
      parseApiEnv({
        ...baseEnv,
        STRIPE_CURRENCY: undefined,
      }),
    ).toThrow(/STRIPE_CURRENCY/);

    expect(() =>
      parseApiEnv({
        ...baseEnv,
        STRIPE_CURRENCY: "bdt",
      }),
    ).toThrow(/STRIPE_CURRENCY/);
  });

  it("requires BDT_TO_USD_RATE as finite number > 0", () => {
    expect(() => parseApiEnv({ ...baseEnv, BDT_TO_USD_RATE: undefined })).toThrow(/BDT_TO_USD_RATE/);
    expect(() => parseApiEnv({ ...baseEnv, BDT_TO_USD_RATE: "abc" })).toThrow(/BDT_TO_USD_RATE/);
    expect(() => parseApiEnv({ ...baseEnv, BDT_TO_USD_RATE: "0" })).toThrow(/BDT_TO_USD_RATE/);
    expect(() => parseApiEnv({ ...baseEnv, BDT_TO_USD_RATE: "-1" })).toThrow(/BDT_TO_USD_RATE/);
  });
});
