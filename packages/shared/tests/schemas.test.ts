import { describe, expect, it } from "vitest";
import {
  completeProfilePhoneSchema,
  computeItemFeeMinor,
  createCheckoutSchema,
  createCollectionRequestSchema,
  createWasteCategorySchema,
  isRecyclingSplitValid,
  loginSchema,
  NOTIFICATION_TYPES,
  recordRecyclingSchema,
  registerSchema,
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

  it("validates registration, login, and phone completion without accepting role or ban fields", () => {
    const validRegistration = registerSchema.safeParse({
      name: "  Ayesha Rahman  ",
      email: "  Ayesha@Example.com ",
      phone: "+8801712345678",
      password: "correct-horse-battery",
    });
    expect(validRegistration.success).toBe(true);
    if (validRegistration.success) {
      expect(validRegistration.data.name).toBe("Ayesha Rahman");
      expect(validRegistration.data.email).toBe("ayesha@example.com");
    }

    expect(
      registerSchema.safeParse({
        name: "Ayesha Rahman",
        email: "ayesha@example.com",
        phone: "+8801712345678",
        password: "password123",
        role: "admin",
      }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: "Ayesha Rahman",
        email: "ayesha@example.com",
        phone: "+8801712345678",
        password: "password123",
        banned: true,
      }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: "A",
        email: "not-an-email",
        phone: "123",
        password: "short",
      }).success,
    ).toBe(false);

    expect(loginSchema.safeParse({ email: "USER@example.com", password: "secret" }).success).toBe(
      true,
    );
    expect(loginSchema.safeParse({ email: "user@example.com", password: "" }).success).toBe(false);
    expect(completeProfilePhoneSchema.safeParse({ phone: "+8801712345678" }).success).toBe(true);
    expect(completeProfilePhoneSchema.safeParse({ phone: "abc" }).success).toBe(false);
  });
});
