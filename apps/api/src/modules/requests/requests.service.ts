import crypto from "node:crypto";
import mongoose from "mongoose";
import { DATE_ONLY_REGEX, LIMITS, OBJECT_ID_REGEX, TIME_SLOTS, createCollectionRequestSchema, type TimeSlot } from "@greencycle/shared";
import { AppError } from "../../lib/errors.js";
import { WasteCategory } from "../../models/WasteCategory.js";
import { ServiceArea } from "../../models/ServiceArea.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";
import { Notification } from "../../models/Notification.js";

type UserDoc = { _id: mongoose.Types.ObjectId; name?: string; email?: string; phone?: string | null; role?: string; banned?: boolean | null; banExpires?: Date | null };

export function todayUtcDateOnly(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isPastDateOnly(value: string): boolean {
  return value < todayUtcDateOnly();
}

export function normalizeWeightKg(value: number): number {
  if (!Number.isFinite(value) || value <= 0 || value > LIMITS.WEIGHT_KG_MAX) {
    throw new AppError(400, "VALIDATION_ERROR", "Weight must be greater than 0 and within allowed limit");
  }
  // Weight to 2 decimals (kg).
  return Math.round(value * 100) / 100;
}

export function calcEstimatedFeeMinor(estimatedWeightKg: number, unitPricePerKgMinor: number): number {
  // Per item in poisha with one Math.round; sum integers.
  return Math.round(estimatedWeightKg * unitPricePerKgMinor);
}

export function generateRequestNumber(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GC-${y}${m}${d}-${rand}`;
}

export function parseObjectIdString(value: unknown, field: string): mongoose.Types.ObjectId {
  if (typeof value !== "string" || !OBJECT_ID_REGEX.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}`);
  }
  return new mongoose.Types.ObjectId(value);
}

async function getUserById(userId: string): Promise<UserDoc | null> {
  if (!OBJECT_ID_REGEX.test(userId)) return null;
  const users = mongoose.connection.collection<UserDoc>("user");
  return users.findOne({ _id: new mongoose.Types.ObjectId(userId) }, { projection: { name: 1, email: 1, phone: 1, role: 1, banned: 1, banExpires: 1 } });
}

export function assertValidPhone(phone: unknown): string {
  if (typeof phone !== "string" || !/^\+?[0-9\s\-()]{8,20}$/.test(phone.trim())) {
    throw new AppError(400, "VALIDATION_ERROR", "A valid phone number is required before submitting a pickup request.", [{ path: "profile.phone", message: "A valid phone number is required" }]);
  }
  return phone.trim();
}

export function parseTimeSlot(value: unknown): TimeSlot {
  if (typeof value !== "string" || !TIME_SLOTS.includes(value as TimeSlot)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid time slot");
  }
  return value as TimeSlot;
}

export function parsePreferredDate(value: unknown): string {
  if (typeof value !== "string" || !DATE_ONLY_REGEX.test(value)) {
    throw new AppError(400, "VALIDATION_ERROR", "preferredDate must be a valid YYYY-MM-DD date");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(value)) {
    throw new AppError(400, "VALIDATION_ERROR", "preferredDate must be a valid calendar date");
  }
  if (isPastDateOnly(value)) {
    throw new AppError(400, "VALIDATION_ERROR", "Preferred date cannot be in the past");
  }
  return value;
}

// Read-only admin lookup for notifications. Query and projection are visible; no writes.
export async function findAdminRecipientIds(): Promise<mongoose.Types.ObjectId[]> {
  const users = mongoose.connection.collection<UserDoc>("user");
  const admins = await users
    .find({ role: "admin", banned: { $ne: true } }, { projection: { _id: 1 } })
    .toArray();
  return admins.map((a) => a._id);
}

async function notifyBestEffort(docs: Array<{ recipientId: mongoose.Types.ObjectId; type: "NEW_REQUEST" | "REQUEST_CANCELLED"; title: string; message: string; requestId?: mongoose.Types.ObjectId | null }>) {
  if (docs.length === 0) return;
  try {
    await Notification.insertMany(docs.map((d) => ({ ...d, isRead: false, readAt: null })));
  } catch (err) {
    console.error("notification insert failed", err);
  }
}

export async function createRequestForCustomer(input: { customerId: string; body: unknown }) {
  const user = await getUserById(input.customerId);
  if (!user) throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  if (user.banned) throw new AppError(403, "ACCOUNT_DISABLED", "Your account is disabled");
  const phone = assertValidPhone(user.phone);

  // Reuse existing Zod schema for shape/field validation, then apply business checks.
  const parsed = createCollectionRequestSchema.safeParse(input.body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new AppError(400, "VALIDATION_ERROR", first?.message ?? "Invalid request data");
  }
  const body = parsed.data;
  const preferredDate = parsePreferredDate(body.preferredDate); // rejects past
  parseTimeSlot(body.preferredTimeSlot);

  const area = await ServiceArea.findById(body.areaId).lean();
  if (!area || !area.isActive) throw new AppError(400, "VALIDATION_ERROR", "Selected service area is invalid or inactive");

  const seen = new Set<string>();
  const normalizedItems = [] as Array<Record<string, unknown>>;
  let estimatedWeightKgTotal = 0;
  let estimatedFeeMinorTotal = 0;

  for (const item of body.items) {
    if (seen.has(item.categoryId)) throw new AppError(400, "VALIDATION_ERROR", "Duplicate category in request items");
    seen.add(item.categoryId);
    const estimatedWeightKg = normalizeWeightKg(item.estimatedWeightKg);
    const category = await WasteCategory.findById(item.categoryId).lean();
    if (!category || !category.isActive) throw new AppError(400, "VALIDATION_ERROR", "Selected category is invalid or inactive");

    const estimatedFeeMinor = calcEstimatedFeeMinor(estimatedWeightKg, category.pricePerKgMinor);
    estimatedWeightKgTotal = Math.round((estimatedWeightKgTotal + estimatedWeightKg) * 100) / 100;
    estimatedFeeMinorTotal += estimatedFeeMinor;

    normalizedItems.push({
      categoryId: category._id,
      categoryName: category.name,
      unitPricePerKgMinor: category.pricePerKgMinor,
      estimatedWeightKg,
      estimatedFeeMinor,
      ...(item.description ? { description: item.description } : {}),
      ...(item.wasteImageUrl ? { wasteImageUrl: item.wasteImageUrl } : {}),
      ...(item.wasteImageId ? { wasteImageId: item.wasteImageId } : {}),
      recycling: { status: "PENDING" },
    });
  }

  const now = new Date();
  const history = [{ status: "REQUESTED" as const, at: now, by: new mongoose.Types.ObjectId(input.customerId), byRole: "customer" as const, note: "Request submitted" }];

  type CreatedRequest = { _id: mongoose.Types.ObjectId; requestNumber: string; toObject: () => Record<string, unknown> };
  let created: CreatedRequest | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const doc = await CollectionRequest.create({
        requestNumber: generateRequestNumber(now),
        customerId: new mongoose.Types.ObjectId(input.customerId),
        customer: { name: user.name ?? "", email: user.email ?? "", phone },
        operatorId: null,
        operatorName: null,
        items: normalizedItems,
        pickup: {
          areaId: area._id,
          areaName: area.name,
          city: area.city,
          address: body.address,
          preferredDate: new Date(`${preferredDate}T00:00:00.000Z`),
          preferredTimeSlot: body.preferredTimeSlot,
          ...(body.instructions ? { instructions: body.instructions } : {}),
        },
        status: "REQUESTED",
        paymentStatus: "UNPAID",
        currency: "bdt",
        estimatedWeightKg: estimatedWeightKgTotal,
        estimatedFeeMinor: estimatedFeeMinorTotal,
        statusHistory: history,
      });
      created = doc as unknown as CreatedRequest;
      break;
    } catch (err) {
      const e = err as { code?: number; keyPattern?: Record<string, unknown> };
      if (e?.code === 11000 && e?.keyPattern?.requestNumber && attempt < 4) continue;
      throw err;
    }
  }
  if (!created) throw new AppError(500, "INTERNAL_ERROR", "Could not generate request number");
  const createdRequest = created;

  const admins = await findAdminRecipientIds();
  await notifyBestEffort(admins.map((recipientId) => ({
    recipientId,
    type: "NEW_REQUEST" as const,
    title: "New pickup request",
    message: `New request ${createdRequest.requestNumber} was submitted.`,
    requestId: createdRequest._id,
  })));

  return createdRequest.toObject();
}

export async function listCustomerRequests(input: {
  customerId: string;
  page: number;
  limit: number;
  search?: string;
  status?: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
}) {
  const filter: Record<string, unknown> = { customerId: new mongoose.Types.ObjectId(input.customerId) };
  if (input.status) filter.status = input.status;
  if (input.search) filter.requestNumber = new RegExp(input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const skip = (input.page - 1) * input.limit;
  const sort: Record<string, 1 | -1> = { [input.sortBy]: input.sortOrder === "asc" ? 1 : -1 };
  const [items, total] = await Promise.all([
    CollectionRequest.find(filter).sort(sort).skip(skip).limit(input.limit).lean(),
    CollectionRequest.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) } };
}

export async function getCustomerRequestById(input: { customerId: string; requestId: string }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const doc = await CollectionRequest.findById(requestId).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(doc.customerId) !== String(input.customerId)) throw new AppError(404, "NOT_FOUND", "Request not found");
  return doc;
}

const CANCELLABLE = new Set(["REQUESTED", "APPROVED", "SCHEDULED"]);

export async function cancelCustomerRequest(input: { customerId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  let reason: string | undefined;
  if (input.body && typeof input.body === "object" && !Array.isArray(input.body)) {
    const b = input.body as Record<string, unknown>;
    for (const k of Object.keys(b)) if (k !== "reason") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
    if (typeof b.reason === "string") reason = b.reason.trim();
    if (reason && reason.length > 500) throw new AppError(400, "VALIDATION_ERROR", "Reason must be 500 characters or less");
  } else if (input.body !== undefined && input.body !== null) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  }

  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.customerId) !== String(input.customerId)) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (!CANCELLABLE.has(existing.status)) throw new AppError(409, "INVALID_STATE", "Request cannot be cancelled in its current status");

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, customerId: new mongoose.Types.ObjectId(input.customerId), status: { $in: ["REQUESTED", "APPROVED", "SCHEDULED"] } },
    {
      $set: {
        status: "CANCELLED",
        cancellation: {
          ...(reason ? { reason } : {}),
          at: now,
          by: new mongoose.Types.ObjectId(input.customerId),
          byRole: "customer",
        },
      },
      $push: { statusHistory: { status: "CANCELLED", at: now, by: new mongoose.Types.ObjectId(input.customerId), byRole: "customer", note: reason || "Cancelled by customer" } },
    },
    { new: true },
  ).lean();

  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be cancelled in its current status");

  const recipients: mongoose.Types.ObjectId[] = await findAdminRecipientIds();
  if (updated.operatorId) recipients.push(updated.operatorId as mongoose.Types.ObjectId);
  await notifyBestEffort(recipients.map((recipientId) => ({
    recipientId,
    type: "REQUEST_CANCELLED" as const,
    title: "Request cancelled",
    message: `Request ${updated.requestNumber} was cancelled by the customer.`,
    requestId: updated._id as mongoose.Types.ObjectId,
  })));

  return updated;
}
