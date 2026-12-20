import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const resetMongoClientMock = vi.fn();
const resetAuthMock = vi.fn();

vi.mock("../src/lib/mongo-client", () => ({
  resetMongoClient: resetMongoClientMock,
}));

vi.mock("../src/lib/auth", () => ({
  resetAuth: resetAuthMock,
}));

describe("withMongoRetry", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMongoClientMock.mockReset();
    resetAuthMock.mockReset();
    resetMongoClientMock.mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("retries once on MongoTopologyClosedError then succeeds", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = Object.assign(new Error("Topology is closed"), { name: "MongoTopologyClosedError" });
    const op = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");

    const result = await withMongoRetry(op);

    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry plain errors and rethrows unchanged", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = new Error("boom");
    const op = vi.fn().mockRejectedValueOnce(err);

    await expect(withMongoRetry(op)).rejects.toBe(err);
    expect(op).toHaveBeenCalledTimes(1);
    expect(resetMongoClientMock).not.toHaveBeenCalled();
    expect(resetAuthMock).not.toHaveBeenCalled();
  });

  it("retries once then throws clear unavailable error when second attempt fails", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err1 = Object.assign(new Error("Topology is closed"), { name: "MongoTopologyClosedError" });
    const err2 = Object.assign(new Error("Topology is closed"), { name: "MongoTopologyClosedError" });
    const op = vi.fn().mockRejectedValueOnce(err1).mockRejectedValueOnce(err2);

    await expect(withMongoRetry(op)).rejects.toMatchObject({
      message: "Authentication service is temporarily unavailable. Please try again.",
      cause: err2,
    });
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("retries once on MongoNotConnectedError then succeeds", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = Object.assign(new Error("not connected"), { name: "MongoNotConnectedError" });
    const op = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");

    const result = await withMongoRetry(op);

    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("retries once when message says client must be connected before running operations", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = new Error("Client must be connected before running operations");
    const op = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");

    const result = await withMongoRetry(op);

    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry validation-named errors and rethrows unchanged", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = Object.assign(new Error("invalid"), { name: "ZodError" });
    const op = vi.fn().mockRejectedValueOnce(err);

    await expect(withMongoRetry(op)).rejects.toBe(err);
    expect(op).toHaveBeenCalledTimes(1);
    expect(resetMongoClientMock).not.toHaveBeenCalled();
    expect(resetAuthMock).not.toHaveBeenCalled();
  });

  it("retries when cause is MongoTopologyClosedError (wrapped outer error)", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const cause = Object.assign(new Error("Topology is closed"), { name: "MongoTopologyClosedError" });
    const err = new Error("APIError: Failed to get session", { cause });
    const op = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");

    const result = await withMongoRetry(op);

    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("retries when matching error is nested two levels deep in cause chain", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const deepCause = Object.assign(new Error("Topology is closed"), { name: "MongoTopologyClosedError" });
    const mid = new Error("db failed", { cause: deepCause });
    const err = new Error("outer wrapper", { cause: mid });
    const op = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");

    const result = await withMongoRetry(op);

    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
    expect(resetMongoClientMock).toHaveBeenCalledTimes(1);
    expect(resetAuthMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry when cause chain contains only non-matching errors", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const cause = new TypeError("bad type");
    const err = new Error("wrapper", { cause });
    const op = vi.fn().mockRejectedValueOnce(err);

    await expect(withMongoRetry(op)).rejects.toBe(err);
    expect(op).toHaveBeenCalledTimes(1);
    expect(resetMongoClientMock).not.toHaveBeenCalled();
    expect(resetAuthMock).not.toHaveBeenCalled();
  });

  it("does not loop forever on cyclic cause chain", async () => {
    const { withMongoRetry } = await import("../src/lib/auth-runtime");
    const err = new Error("loop") as Error & { cause?: unknown };
    err.cause = err;
    const op = vi.fn().mockRejectedValueOnce(err);

    await expect(withMongoRetry(op)).rejects.toBe(err);
    expect(op).toHaveBeenCalledTimes(1);
    expect(resetMongoClientMock).not.toHaveBeenCalled();
    expect(resetAuthMock).not.toHaveBeenCalled();
  });
});
