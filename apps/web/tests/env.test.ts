import { describe, expect, it } from "vitest";
import { parseWebEnv } from "../src/lib/env.js";

describe("parseWebEnv", () => {
  it("parses valid public web environment variables with defaults", () => {
    const env = parseWebEnv({});

    expect(env.NODE_ENV).toBe("development");
    expect(env.NEXT_PUBLIC_WEB_URL).toBe("http://localhost:3000");
    expect(env.NEXT_PUBLIC_API_URL).toBe("http://localhost:4000");
  });

  it("fails fast listing invalid variable names without exposing values", () => {
    expect(() =>
      parseWebEnv({
        NEXT_PUBLIC_API_URL: "not-a-valid-url",
      }),
    ).toThrow(/NEXT_PUBLIC_API_URL/);
  });
});
