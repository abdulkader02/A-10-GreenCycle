import { beforeEach, describe, expect, it, vi } from "vitest";

const tokenMock = vi.fn();
const getWebEnvMock = vi.fn();

vi.mock("../src/lib/auth-client", () => ({
  authClient: {
    token: tokenMock,
  },
}));

vi.mock("../src/lib/env", () => ({
  getWebEnv: getWebEnvMock,
}));

describe("apiFetch", () => {
  beforeEach(() => {
    vi.resetModules();
    tokenMock.mockReset();
    getWebEnvMock.mockReset();
    getWebEnvMock.mockReturnValue({ NEXT_PUBLIC_API_URL: "http://localhost:4000" });
    global.fetch = vi.fn() as unknown as typeof fetch;
  });

  it("sends Better Auth JWT as Authorization Bearer for admin calls", async () => {
    tokenMock.mockResolvedValue({ data: { token: "jwt-token" }, error: null });
    (global.fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: { ok: true } }),
    });

    const { apiFetch } = await import("../src/lib/api-client");
    const result = await apiFetch<{ success: boolean; data: { ok: boolean } }>("/api/admin/categories");

    expect(result.data.ok).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, init] = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get("Authorization")).toBe("Bearer jwt-token");
  });
});
