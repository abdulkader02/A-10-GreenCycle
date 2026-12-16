/**
 * Framework-agnostic domain constants and enums shared across web and API.
 * Note: Platform currency is intentionally NOT defined here (OD-03 open).
 */

export const ROLES = ["customer", "operator", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const REQUEST_STATUSES = [
  "REQUESTED",
  "APPROVED",
  "SCHEDULED",
  "COLLECTED",
  "AWAITING_PAYMENT",
  "PAID",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const PAYMENT_STATUSES = ["UNPAID", "PENDING", "PAID", "FAILED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_TRANSACTION_STATUSES = ["PENDING", "PAID", "FAILED"] as const;
export type PaymentTransactionStatus = (typeof PAYMENT_TRANSACTION_STATUSES)[number];

export const RECYCLING_ITEM_STATUSES = ["PENDING", "PROCESSED"] as const;
export type RecyclingItemStatus = (typeof RECYCLING_ITEM_STATUSES)[number];

export const UPLOAD_PURPOSES = [
  "category-image",
  "profile-image",
  "waste-image",
  "collection-proof",
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export const TIME_SLOTS = ["MORNING_09_12", "AFTERNOON_12_15", "EVENING_15_18"] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];

export const TIME_SLOT_LABELS: Record<TimeSlot, string> = {
  MORNING_09_12: "9:00 AM - 12:00 PM",
  AFTERNOON_12_15: "12:00 PM - 3:00 PM",
  EVENING_15_18: "3:00 PM - 6:00 PM",
};

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const IMGBB_CDN_PREFIX = "https://i.ibb.co/";

export const LIMITS = {
  MAX_UPLOAD_BYTES_DEFAULT: 5 * 1024 * 1024,
  MAX_UPLOAD_BYTES_CEILING: 10 * 1024 * 1024,
  PAGINATION_DEFAULT_LIMIT: 10,
  PAGINATION_MAX_LIMIT: 100,
  SEARCH_MAX_LENGTH: 100,
  REQUEST_ITEMS_MAX: 20,
  WEIGHT_KG_MAX: 100_000,
} as const;
