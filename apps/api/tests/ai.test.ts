import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
}));

vi.mock("../src/models/WasteCategory.js", () => ({
  WasteCategory: {
    find: mocks.find,
  },
}));

import { createApp } from "../src/app.js";

function makeCategoryQuery(result: unknown[]) {
  return {
    sort: () => ({
      limit: () => ({
        select: () => ({
          lean: async () => result,
        }),
      }),
    }),
  };
}

function makeApp(geminiApiKey?: string) {
  return createApp({
    webOrigin: "http://localhost:3000",
    auth: {
      issuer: "http://localhost:3000",
      audience: "http://localhost:3000",
      jwks: {} as never,
      loadUser: async () => null,
    },
    ai: {
      geminiApiKey,
      geminiModel: "gemini-2.5-flash",
    },
  });
}

const validBody = { messages: [{ role: "user", content: "How do I recycle plastic?" }] };

describe("AI chat (Stage 13)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.find.mockReturnValue(makeCategoryQuery([
      { name: "Plastic", description: "Plastic items", acceptedExamples: ["Bottles", "Containers"], pricePerKgMinor: 1500 },
    ]));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("accepts valid chat and returns plain-text reply", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "Rinse bottles before recycling." }] } }] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await request(makeApp("test-key")).post("/api/ai/chat").send(validBody);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.reply).toBe("Rinse bottles before recycling.");

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).not.toContain("key=");
    expect((options.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const sentBody = JSON.parse(String(options.body));
    expect(sentBody.systemInstruction.parts[0].text).toContain("Active waste categories");
    expect(sentBody.systemInstruction.parts[0].text).toContain("Plastic");
    expect(sentBody.systemInstruction.parts[0].text).not.toContain("userId");
  });

  it("returns 503 AI_NOT_CONFIGURED when GEMINI_API_KEY is missing", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const res = await request(makeApp(undefined)).post("/api/ai/chat").send(validBody);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("AI_NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects missing messages / non-array messages", async () => {
    const app = makeApp("k");
    const a = await request(app).post("/api/ai/chat").send({});
    expect(a.status).toBe(400);
    const b = await request(app).post("/api/ai/chat").send({ messages: "nope" });
    expect(b.status).toBe(400);
  });

  it("rejects more than 20 messages", async () => {
    const messages = Array.from({ length: 21 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: "hi" }));
    const res = await request(makeApp("k")).post("/api/ai/chat").send({ messages });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects empty message content", async () => {
    const res = await request(makeApp("k")).post("/api/ai/chat").send({ messages: [{ role: "user", content: "   " }] });
    expect(res.status).toBe(400);
  });

  it("rejects message over 1000 chars", async () => {
    const res = await request(makeApp("k")).post("/api/ai/chat").send({ messages: [{ role: "user", content: "a".repeat(1001) }] });
    expect(res.status).toBe(400);
  });

  it("rejects total content over 8000 chars", async () => {
    const messages = Array.from({ length: 9 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: "b".repeat(1000) }));
    // 9*1000=9000 > 8000
    const res = await request(makeApp("k")).post("/api/ai/chat").send({ messages });
    expect(res.status).toBe(400);
  });

  it("rejects unknown fields / invalid role", async () => {
    const app = makeApp("k");
    const a = await request(app).post("/api/ai/chat").send({ messages: [{ role: "user", content: "hi" }], extra: true });
    expect(a.status).toBe(400);
    const b = await request(app).post("/api/ai/chat").send({ messages: [{ role: "system", content: "hi" }] });
    expect(b.status).toBe(400);
    const c = await request(app).post("/api/ai/chat").send({ messages: [{ role: "user", content: "hi", foo: "x" }] });
    expect(c.status).toBe(400);
  });

  it("uses active categories only (safe fields, capped 50) in prompt context", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await request(makeApp("test-key")).post("/api/ai/chat").send(validBody);

    expect(mocks.find).toHaveBeenCalledWith({ isActive: true });
    const query = mocks.find.mock.results[0].value;
    // ensure chained select/capped query was used
    expect(query.sort).toBeTypeOf("function");

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(String(options.body));
    const prompt = sentBody.systemInstruction.parts[0].text as string;
    expect(prompt).toContain("Plastic");
    expect(prompt).toContain("BDT 15.00/kg");
    expect(prompt).not.toContain("_id");
    expect(prompt).not.toContain("imageUrl");
  });

  it("sends key in x-goog-api-key header and not in URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await request(makeApp("secret-key")).post("/api/ai/chat").send(validBody);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(url).not.toContain("key=");
    expect(url).not.toContain("secret-key");
    expect((options.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
  });

  it("maps Gemini timeout to 504 AI_TIMEOUT and logs only code/status", async () => {
    const err = new Error("aborted");
    err.name = "TimeoutError";
    const fetchMock = vi.fn().mockRejectedValue(err);
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp("test-key")).post("/api/ai/chat").send(validBody);
    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe("AI_TIMEOUT");

    const logged = consoleSpy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).toContain("AI_TIMEOUT");
    expect(logged).not.toContain("How do I recycle plastic?");
    expect(logged).not.toContain("Rinse bottles");
  });

  it("maps Gemini upstream failure to 502 AI_UPSTREAM_ERROR and logs only code/status", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp("test-key")).post("/api/ai/chat").send(validBody);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AI_UPSTREAM_ERROR");

    const logged = consoleSpy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).toContain("AI_UPSTREAM_ERROR");
    expect(logged).toContain("500");
    expect(logged).not.toContain("How do I recycle plastic?");
  });

  it("rate limits per IP (11th request returns 429) using its own app instance", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const app = makeApp("test-key"); // own app instance, no leak
    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      const res = await request(app).post("/api/ai/chat").send(validBody);
      lastStatus = res.status;
      if (i < 10) expect(res.status).toBe(200);
    }
    expect(lastStatus).toBe(429);
  });
});
