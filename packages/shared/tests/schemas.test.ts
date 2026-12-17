import { describe, expect, it } from "vitest";
import {
  computeItemFeeMinor,
  createCheckoutSchema,
  createCollectionRequestSchema,
  createWasteCategorySchema,
  isRecyclingSplitValid,
  NOTIFICATION_TYPES,
  recordRecyclingSchema,
  updateProfileSchema,
} from "../src/index.js";

const VALID_ID = "507f1f77bcf86cd799439011";
const VALID_IMGBB_URL = "https://i.ibb.co/abc123/sample.jpg";

describe("shared schemas & fee helpers", () => {
  it("validates profile updates and rejects role escalation or non-ImgBB URLs", () => {
    expect(updateProfileSchema.safeParse({ name: "Ayesha", phone: "+8801712345678" }).success).toBe(
      true,
    );
    expect(updateProfileSchema.safeParse({ image: VALID_IMGBB_URL }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ image: null }).success).toBe(true);

    // Must reject role or non-ImgBB URLs
    expect(updateProfileSchema.safeParse({ name: "Ayesha", role: "admin" }).success).toBe(false);
    expect(
      updateProfileSchema.safeParse({ image: "https://example.com/avatar.png" }).success,
    ).toBe(false);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it("validates WasteCategory with acceptedExamples and ImgBB imageUrl", () => {
    const valid = createWasteCategorySchema.safeParse({
      name: "Plastic",
      description: "Clean household plastic bottles and containers.",
      acceptedExamples: ["PET bottles", "HDPE jugs"],
      imageUrl: VALID_IMGBB_URL,
      pricePerKgMinor: 150,
    });
    expect(valid.success).toBe(true);

    const missingExamples = createWasteCategorySchema.safeParse({
      name: "Plastic",
      description: "Clean household plastic bottles and containers.",
      acceptedExamples: [],
      imageUrl: VALID_IMGBB_URL,
      pricePerKgMinor: 150,
    });
    expect(missingExamples.success).toBe(false);
  });

  it("rejects unit price, fee, status, or role in CollectionRequest input", () => {
    const valid = createCollectionRequestSchema.safeParse({
      items: [
        {
          categoryId: VALID_ID,
          estimatedWeightKg: 2.5,
          description: "Sorted bottles",
          wasteImageUrl: VALID_IMGBB_URL,
        },
      ],
      areaId: VALID_ID,
      address: "House 12, Road 4, Dhanmondi, Dhaka",
      preferredDate: "2026-12-20",
      preferredTimeSlot: "MORNING_09_12",
      instructions: "Call on arrival",
    });
    expect(valid.success).toBe(true);

    expect(
      createCollectionRequestSchema.safeParse({
        items: [{ categoryId: VALID_ID, estimatedWeightKg: 2.5, unitPricePerKgMinor: 999 }],
        areaId: VALID_ID,
        address: "House 12, Road 4, Dhanmondi, Dhaka",
        preferredDate: "2026-12-20",
        preferredTimeSlot: "MORNING_09_12",
      }).success,
    ).toBe(false);

    expect(
      createCollectionRequestSchema.safeParse({
        items: [{ categoryId: VALID_ID, estimatedWeightKg: 2.5 }],
        areaId: VALID_ID,
        address: "House 12, Road 4, Dhanmondi, Dhaka",
        preferredDate: "2026-12-20",
        preferredTimeSlot: "MORNING_09_12",
        status: "PAID",
        estimatedFeeMinor: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects client-supplied amount or status in checkout input", () => {
    expect(createCheckoutSchema.safeParse({ requestId: VALID_ID }).success).toBe(true);
    expect(
      createCheckoutSchema.safeParse({ requestId: VALID_ID, amountMinor: 1, status: "PAID" })
        .success,
    ).toBe(false);
  });

  it("validates recycling split, fee math, and notification types", () => {
    expect(computeItemFeeMinor(2.5, 150)).toBe(375);
    expect(computeItemFeeMinor(1.235, 100)).toBe(124);
    expect(isRecyclingSplitValid(10, 7.5, 2.5)).toBe(true);
    expect(isRecyclingSplitValid(10, 7.5, 2.0)).toBe(false);

    expect(
      recordRecyclingSchema.safeParse({
        items: [
          {
            itemId: VALID_ID,
            recyclableWeightKg: 4.5,
            nonRecyclableWeightKg: 0.5,
            notes: "Cleanly sorted",
          },
        ],
      }).success,
    ).toBe(true);

    expect(NOTIFICATION_TYPES).toEqual(
      expect.arrayContaining([
        "NEW_REQUEST",
        "REQUEST_APPROVED",
        "REQUEST_REJECTED",
        "PICKUP_SCHEDULED",
        "WASTE_COLLECTED",
        "PAYMENT_COMPLETED",
        "RECYCLING_COMPLETED",
      ]),
    );
  });
});
