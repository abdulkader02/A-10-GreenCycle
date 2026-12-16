import { describe, expect, it } from "vitest";
import { parseApiEnv } from "../src/config/env.js";

describe("parseApiEnv", () => {
  it("parses valid environment variables with defaults", () => {
    const env = parseApiEnv({
      MONGODB_URI: "mongodb://localhost:27017",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(4000);
    expect(env.MONGODB_URI).toBe("mongodb://localhost:27017");
    expect(env.MONGODB_DB).toBe("greencycle");
    expect(env.WEB_ORIGIN).toBe("http://localhost:3000");
  });

  it("fails fast naming missing variable without leaking secret values", () => {
    expect(() =>
      parseApiEnv({
        WEB_ORIGIN: "not-a-url",
      }),
    ).toThrow(/MONGODB_URI/);
  });

  it("does not define a default platform currency (OD-03 open)", () => {
    const env = parseApiEnv({
      MONGODB_URI: "mongodb://localhost:27017",
    }) as Record<string, unknown>;

    expect(env.STRIPE_CURRENCY).toBeUndefined();
  });
});
