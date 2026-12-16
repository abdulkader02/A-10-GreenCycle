import { describe, expect, it } from "vitest";
import {
  IMGBB_CDN_PREFIX,
  LIMITS,
  PAYMENT_STATUSES,
  RECYCLING_ITEM_STATUSES,
  REQUEST_STATUSES,
  ROLES,
  TIME_SLOTS,
  UPLOAD_PURPOSES,
} from "../src/index.js";

describe("shared constants", () => {
  it("defines expected roles and statuses", () => {
    expect(ROLES).toEqual(["customer", "operator", "admin"]);
    expect(REQUEST_STATUSES).toHaveLength(9);
    expect(PAYMENT_STATUSES).toEqual(["UNPAID", "PENDING", "PAID", "FAILED"]);
    expect(RECYCLING_ITEM_STATUSES).toEqual(["PENDING", "PROCESSED"]);
    expect(UPLOAD_PURPOSES).toEqual([
      "category-image",
      "profile-image",
      "waste-image",
      "collection-proof",
    ]);
    expect(TIME_SLOTS).toEqual(["MORNING_09_12", "AFTERNOON_12_15", "EVENING_15_18"]);
  });

  it("defines ImgBB CDN prefix and upload limits", () => {
    expect(IMGBB_CDN_PREFIX).toBe("https://i.ibb.co/");
    expect(LIMITS.MAX_UPLOAD_BYTES_DEFAULT).toBe(5 * 1024 * 1024);
    expect(LIMITS.MAX_UPLOAD_BYTES_CEILING).toBe(10 * 1024 * 1024);
  });
});
