import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("API health & error handling", () => {
  const app = createApp({
    webOrigin: "http://localhost:3000",
    auth: {
      issuer: "http://localhost:3000",
      audience: "http://localhost:3000",
      // Health/error routes are public; key resolver is never used.
      jwks: async () => {
        throw new Error("JWKS should not be called for public routes");
      },
    },
  });

  it("GET /api/health returns 200 with standard envelope", async () => {
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        status: "ok",
        db: expect.stringMatching(/^(disconnected|connected|connecting|disconnecting)$/),
      },
    });
  });

  it("unknown routes return 404 NOT_FOUND envelope", async () => {
    const res = await request(app).get("/api/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found",
      },
    });
  });

  it("malformed JSON returns 400 VALIDATION_ERROR envelope", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{invalid-json");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Malformed JSON request body",
      },
    });
  });
});
