import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  updateProfile: vi.fn(),
  getIdentityAdminService: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("../src/lib/auth-guard.js", () => ({ getServerSession: mocks.getServerSession }));
vi.mock("../src/lib/identity-service.js", () => ({ getIdentityAdminService: mocks.getIdentityAdminService }));

import { updateOwnProfile } from "../src/lib/profile-actions.js";

describe("updateOwnProfile (server action helper)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerSession.mockResolvedValue({ user: { id: "u1", role: "customer" } });
    mocks.updateProfile.mockResolvedValue({ id: "u1" });
    mocks.getIdentityAdminService.mockReturnValue({ updateProfile: mocks.updateProfile });
  });

  it("whitelists name/phone/image only and ignores email/role/password", async () => {
    const res = await updateOwnProfile({ name: "New Name", phone: "+8801700000000", image: "https://i.ibb.co/a.png", email: "x@e.com", role: "admin", password: "secret123" });
    expect(res.ok).toBe(true);
    expect(mocks.updateProfile).toHaveBeenCalledWith("u1", {
      name: "New Name",
      phone: "+8801700000000",
      image: "https://i.ibb.co/a.png",
    });
  });

  it("rejects when not signed in", async () => {
    mocks.getServerSession.mockResolvedValue(null);
    const res = await updateOwnProfile({ name: "X" });
    expect(res.ok).toBe(false);
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });
});
