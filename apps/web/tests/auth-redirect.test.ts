import { describe, expect, it } from "vitest";
import {
  completeProfileHref,
  isRole,
  roleHomePath,
  safeNextPath,
} from "../src/lib/auth-redirect.js";

describe("auth redirect helpers", () => {
  it("maps each role to its dashboard home", () => {
    expect(roleHomePath("customer")).toBe("/dashboard");
    expect(roleHomePath("operator")).toBe("/operator/dashboard");
    expect(roleHomePath("admin")).toBe("/admin/dashboard");
    expect(roleHomePath("superuser")).toBe("/login");
    expect(roleHomePath(undefined)).toBe("/login");
  });

  it("recognizes only known roles", () => {
    expect(isRole("customer")).toBe(true);
    expect(isRole("operator")).toBe(true);
    expect(isRole("admin")).toBe(true);
    expect(isRole("ADMIN")).toBe(false);
    expect(isRole(null)).toBe(false);
  });

  it("only allows same-origin relative next paths", () => {
    expect(safeNextPath("/dashboard/requests?page=2", "/dashboard")).toBe(
      "/dashboard/requests?page=2",
    );
    expect(safeNextPath("https://evil.example/phish", "/dashboard")).toBe("/dashboard");
    expect(safeNextPath("//evil.example/phish", "/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.example", "/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/dashboard\nSet-Cookie: x", "/dashboard")).toBe("/dashboard");
    expect(safeNextPath("", "/dashboard")).toBe("/dashboard");
    expect(safeNextPath(null, "/dashboard")).toBe("/dashboard");
  });

  it("builds an encoded complete-profile redirect", () => {
    expect(completeProfileHref("/dashboard?tab=1")).toBe(
      "/complete-profile?next=%2Fdashboard%3Ftab%3D1",
    );
  });
});
