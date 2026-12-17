/**
 * Framework-agnostic domain constants and enums shared across web and API.
 * Platform currency is BDT (OD-03 resolved 2026-12-17) and remains env-provided
 * (`STRIPE_CURRENCY=bdt`, no hardcoded default in code).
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

export const NOTIFICATION_TYPES = [
  "NEW_REQUEST",
  "REQUEST_APPROVED",
  "OPERATOR_ASSIGNED",
  "REQUEST_REJECTED",
  "REQUEST_CANCELLED",
  "REQUEST_REASSIGNED",
  "PICKUP_SCHEDULED",
  "WASTE_COLLECTED",
  "PAYMENT_DUE",
  "PAYMENT_COMPLETED",
  "PAYMENT_FAILED",
  "RECYCLING_COMPLETED",
  "REQUEST_COMPLETED",
  "ACCOUNT_CREATED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const HISTORY_ACTOR_ROLES = ["customer", "operator", "admin", "system"] as const;
export type HistoryActorRole = (typeof HISTORY_ACTOR_ROLES)[number];

export const CANCELLATION_ROLES = ["customer", "admin"] as const;
export type CancellationRole = (typeof CANCELLATION_ROLES)[number];

export const WEBHOOK_EVENT_STATUSES = ["RECEIVED", "PROCESSED", "FAILED"] as const;
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const IMGBB_CDN_PREFIX = "https://i.ibb.co/";
export const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const LIMITS = {
  MAX_UPLOAD_BYTES_DEFAULT: 5 * 1024 * 1024,
  MAX_UPLOAD_BYTES_CEILING: 10 * 1024 * 1024,
  PAGINATION_DEFAULT_LIMIT: 10,
  PAGINATION_MAX_LIMIT: 100,
  SEARCH_MAX_LENGTH: 100,
  REQUEST_ITEMS_MAX: 20,
  WEIGHT_KG_MAX: 100_000,
  PRICE_PER_KG_MINOR_MAX: 100_000_000,
  RECYCLING_TOLERANCE_KG: 0.001,
} as const;
