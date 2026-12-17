import { z } from "zod";
import {
  DATE_ONLY_REGEX,
  IMGBB_CDN_PREFIX,
  LIMITS,
  OBJECT_ID_REGEX,
  TIME_SLOTS,
  UPLOAD_PURPOSES,
} from "./constants.js";
import { hasValidWeightPrecision } from "./money.js";

export const objectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, "Must be a valid 24-hex ObjectId");

export const imgbbUrlSchema = z
  .string()
  .trim()
  .max(500, "Image URL is too long")
  .refine((url) => url.startsWith(IMGBB_CDN_PREFIX), {
    message: `Image URL must start with ${IMGBB_CDN_PREFIX}`,
  });

export const dateOnlySchema = z
  .string()
  .trim()
  .regex(DATE_ONLY_REGEX, "Date must be in YYYY-MM-DD format")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "Invalid calendar date");

export const positiveWeightKgSchema = z
  .number()
  .finite()
  .positive("Weight must be greater than 0")
  .max(LIMITS.WEIGHT_KG_MAX, `Weight cannot exceed ${LIMITS.WEIGHT_KG_MAX} kg`)
  .refine(hasValidWeightPrecision, "Weight can have at most 3 decimal places");

export const nonNegativeWeightKgSchema = z
  .number()
  .finite()
  .min(0, "Weight cannot be negative")
  .max(LIMITS.WEIGHT_KG_MAX, `Weight cannot exceed ${LIMITS.WEIGHT_KG_MAX} kg`)
  .refine(hasValidWeightPrecision, "Weight can have at most 3 decimal places");

export const phoneSchema = z
  .string()
  .trim()
  .min(7, "Phone number is too short")
  .max(20, "Phone number is too long")
  .regex(/^[+\d\s()-]+$/, "Invalid phone number format");

// ============================================================================
// Authentication (never accepts role, banned, or other server-owned fields)
// ============================================================================
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254, "Email is too long");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be at most 100 characters"),
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "Password is required").max(128, "Password is too long"),
  })
  .strict();

export const completeProfilePhoneSchema = z
  .object({
    phone: phoneSchema,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CompleteProfilePhoneInput = z.infer<typeof completeProfilePhoneSchema>;

// ============================================================================
// User Profile (never accepts role, banned, or password fields)
// ============================================================================
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: phoneSchema.optional(),
    image: imgbbUrlSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (data) => data.name !== undefined || data.phone !== undefined || data.image !== undefined,
    { message: "At least one profile field must be provided" },
  );

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ============================================================================
// Waste Category (Admin)
// ============================================================================
export const createWasteCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().min(10).max(1000),
    acceptedExamples: z
      .array(z.string().trim().min(1).max(80))
      .min(1, "At least one accepted waste example is required")
      .max(20),
    imageUrl: imgbbUrlSchema,
    imageId: z.string().trim().min(1).max(100).optional(),
    pricePerKgMinor: z.number().int().positive().max(LIMITS.PRICE_PER_KG_MINOR_MAX),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateWasteCategorySchema = createWasteCategorySchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type CreateWasteCategoryInput = z.infer<typeof createWasteCategorySchema>;
export type UpdateWasteCategoryInput = z.infer<typeof updateWasteCategorySchema>;

// ============================================================================
// Service Area (Admin)
// ============================================================================
export const createServiceAreaSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateServiceAreaSchema = createServiceAreaSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type CreateServiceAreaInput = z.infer<typeof createServiceAreaSchema>;
export type UpdateServiceAreaInput = z.infer<typeof updateServiceAreaSchema>;

// ============================================================================
// Recycling Center (Admin)
// ============================================================================
export const createRecyclingCenterSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    city: z.string().trim().max(80).optional(),
    address: z.string().trim().max(300).optional(),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateRecyclingCenterSchema = createRecyclingCenterSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type CreateRecyclingCenterInput = z.infer<typeof createRecyclingCenterSchema>;
export type UpdateRecyclingCenterInput = z.infer<typeof updateRecyclingCenterSchema>;

// ============================================================================
// Collection Request & Lifecycle (never accepts unitPrice, fee, amount, status, role)
// ============================================================================
export const createRequestItemSchema = z
  .object({
    categoryId: objectIdSchema,
    estimatedWeightKg: positiveWeightKgSchema,
    description: z.string().trim().max(500).optional(),
    wasteImageUrl: imgbbUrlSchema.optional(),
    wasteImageId: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const createCollectionRequestSchema = z
  .object({
    items: z.array(createRequestItemSchema).min(1).max(LIMITS.REQUEST_ITEMS_MAX),
    areaId: objectIdSchema,
    address: z.string().trim().min(10).max(300),
    preferredDate: dateOnlySchema,
    preferredTimeSlot: z.enum(TIME_SLOTS),
    instructions: z.string().trim().max(500).optional(),
  })
  .strict();

export const schedulePickupSchema = z
  .object({
    scheduledDate: dateOnlySchema,
    timeSlot: z.enum(TIME_SLOTS),
  })
  .strict();

export const recordCollectionSchema = z
  .object({
    collectedAt: dateOnlySchema,
    notes: z.string().trim().max(500).optional(),
    proofImageUrl: imgbbUrlSchema.optional(),
    proofImageId: z.string().trim().min(1).max(100).optional(),
    items: z
      .array(
        z
          .object({
            itemId: objectIdSchema,
            actualWeightKg: positiveWeightKgSchema,
          })
          .strict(),
      )
      .min(1)
      .max(LIMITS.REQUEST_ITEMS_MAX),
  })
  .strict();

export const recordRecyclingItemSchema = z
  .object({
    itemId: objectIdSchema,
    recyclableWeightKg: nonNegativeWeightKgSchema,
    nonRecyclableWeightKg: nonNegativeWeightKgSchema,
    recyclingCenterId: objectIdSchema.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const recordRecyclingSchema = z
  .object({
    items: z.array(recordRecyclingItemSchema).min(1).max(LIMITS.REQUEST_ITEMS_MAX),
  })
  .strict();

export const assignOperatorSchema = z
  .object({
    operatorId: objectIdSchema,
  })
  .strict();

export const rejectRequestSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const cancelRequestSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export type CreateCollectionRequestInput = z.infer<typeof createCollectionRequestSchema>;
export type SchedulePickupInput = z.infer<typeof schedulePickupSchema>;
export type RecordCollectionInput = z.infer<typeof recordCollectionSchema>;
export type RecordRecyclingInput = z.infer<typeof recordRecyclingSchema>;

// ============================================================================
// Payments & Uploads (never accepts amount, currency, or payment status)
// ============================================================================
export const createCheckoutSchema = z
  .object({
    requestId: objectIdSchema,
  })
  .strict();

export const verifyPaymentSchema = z
  .object({
    sessionId: z.string().trim().min(5).max(200),
  })
  .strict();

export const uploadPurposeSchema = z.object({
  purpose: z.enum(UPLOAD_PURPOSES),
});

export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
