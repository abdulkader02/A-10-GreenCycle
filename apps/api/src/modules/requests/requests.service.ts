import crypto from "node:crypto";
import mongoose from "mongoose";
import { DATE_ONLY_REGEX, LIMITS, OBJECT_ID_REGEX, TIME_SLOTS, createCollectionRequestSchema, recordCollectionSchema, schedulePickupSchema, type TimeSlot } from "@greencycle/shared";
import { AppError } from "../../lib/errors.js";
import { buildPaymentQuote } from "../payments/payments.service.js";
import { RecyclingCenter } from "../../models/RecyclingCenter.js";
import { WasteCategory } from "../../models/WasteCategory.js";
import { ServiceArea } from "../../models/ServiceArea.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";
import { Notification } from "../../models/Notification.js";

type UserDoc = { _id: mongoose.Types.ObjectId; name?: string; email?: string; phone?: string | null; role?: string; banned?: boolean | null; banExpires?: Date | null };

export function buildRequestListSort(sortBy: string, sortOrder: "asc" | "desc"): Record<string, 1 | -1> {
  const dir = sortOrder === "asc" ? 1 : -1;
  return sortBy === "_id" ? { _id: dir } : { [sortBy]: dir, _id: dir };
}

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

async function notifyBestEffort(docs: Array<{ recipientId: mongoose.Types.ObjectId; type: import("@greencycle/shared").NotificationType; title: string; message: string; requestId?: mongoose.Types.ObjectId | null }>) {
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
  const sort = buildRequestListSort(input.sortBy, input.sortOrder);
  const [items, total] = await Promise.all([
    CollectionRequest.find(filter).sort(sort).skip(skip).limit(input.limit).lean(),
    CollectionRequest.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) } };
}

export async function getCustomerRequestById(input: { customerId: string; requestId: string; bdtToUsdRate?: number }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const doc = await CollectionRequest.findById(requestId).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(doc.customerId) !== String(input.customerId)) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (typeof input.bdtToUsdRate === "number" && typeof doc.finalFeeMinor === "number" && doc.finalFeeMinor > 0) {
    return { ...doc, paymentQuote: buildPaymentQuote(doc.finalFeeMinor, input.bdtToUsdRate) };
  }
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

function escapeSearchRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseBoundedSearch(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  const search = String(value).trim();
  if (!search) return undefined;
  if (search.length > 100) throw new AppError(400, "VALIDATION_ERROR", "search must be at most 100 characters");
  return search;
}

async function findActiveOperator(operatorId: string): Promise<{ _id: mongoose.Types.ObjectId; name: string }> {
  const user = await getUserById(operatorId);
  if (!user || user.role !== "operator") throw new AppError(400, "INVALID_OPERATOR", "Operator not found");
  const banned = Boolean(user.banned) && (!user.banExpires || new Date(user.banExpires).getTime() > Date.now());
  if (banned) throw new AppError(400, "INVALID_OPERATOR", "Operator is inactive");
  return { _id: user._id, name: user.name ?? "" };
}

export async function listAdminRequests(input: {
  page: number; limit: number; search?: string; status?: string; paymentStatus?: string; sortBy: string; sortOrder: "asc" | "desc";
}) {
  const filter: Record<string, unknown> = {};
  if (input.status) filter.status = input.status;
  if (input.paymentStatus) filter.paymentStatus = input.paymentStatus;
  if (input.search) {
    const rx = new RegExp(escapeSearchRegex(input.search), "i");
    filter.$or = [{ requestNumber: rx }, { "customer.name": rx }, { "customer.email": rx }, { "customer.phone": rx }];
  }
  const skip = (input.page - 1) * input.limit;
  const sort = buildRequestListSort(input.sortBy, input.sortOrder);
  const [items, total] = await Promise.all([
    CollectionRequest.find(filter).sort(sort).skip(skip).limit(input.limit).lean(),
    CollectionRequest.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) } };
}

export async function getAdminRequestById(requestId: string) {
  const id = parseObjectIdString(requestId, "id");
  const doc = await CollectionRequest.findById(id).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Request not found");
  return doc;
}

function requireReason(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (k !== "reason") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  const reason = typeof b.reason === "string" ? b.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) throw new AppError(400, "VALIDATION_ERROR", "Reason must be 3-500 characters");
  return reason;
}
function parseOptionalReason(body: unknown): string | undefined {
  if (body == null) return undefined;
  if (typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (k !== "reason") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  if (b.reason == null || b.reason === "") return undefined;
  if (typeof b.reason !== "string") throw new AppError(400, "VALIDATION_ERROR", "Reason must be a string");
  const reason = b.reason.trim();
  if (!reason) return undefined;
  if (reason.length > 500) throw new AppError(400, "VALIDATION_ERROR", "Reason must be 500 characters or less");
  return reason;
}
function parseOperatorBody(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (k !== "operatorId") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  if (typeof b.operatorId !== "string" || !OBJECT_ID_REGEX.test(b.operatorId)) throw new AppError(400, "VALIDATION_ERROR", "Invalid operatorId");
  return b.operatorId;
}

export async function approveAdminRequest(input: { adminId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const operatorId = parseOperatorBody(input.body);
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "REQUESTED") throw new AppError(409, "INVALID_STATE", "Request cannot be approved in its current status");

  // Re-read operator fresh immediately before atomic update.
  const operator = await findActiveOperator(operatorId);

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, status: "REQUESTED" },
    {
      $set: { status: "APPROVED", operatorId: operator._id, operatorName: operator.name },
      $push: { statusHistory: { status: "APPROVED", at: now, by: new mongoose.Types.ObjectId(input.adminId), byRole: "admin", note: `Assigned to ${operator.name}` } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be approved in its current status");

  await notifyBestEffort([
    { recipientId: updated.customerId as mongoose.Types.ObjectId, type: "REQUEST_APPROVED", title: "Request approved", message: `Your request ${updated.requestNumber} was approved.`, requestId: updated._id as mongoose.Types.ObjectId },
    { recipientId: operator._id, type: "OPERATOR_ASSIGNED", title: "New assignment", message: `You were assigned request ${updated.requestNumber}.`, requestId: updated._id as mongoose.Types.ObjectId },
  ]);
  return updated;
}

export async function rejectAdminRequest(input: { adminId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const reason = requireReason(input.body);
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "REQUESTED") throw new AppError(409, "INVALID_STATE", "Request cannot be rejected in its current status");

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, status: "REQUESTED" },
    {
      $set: { status: "REJECTED", rejection: { reason, at: now, by: new mongoose.Types.ObjectId(input.adminId) } },
      $push: { statusHistory: { status: "REJECTED", at: now, by: new mongoose.Types.ObjectId(input.adminId), byRole: "admin", note: reason } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be rejected in its current status");

  await notifyBestEffort([
    { recipientId: updated.customerId as mongoose.Types.ObjectId, type: "REQUEST_REJECTED", title: "Request rejected", message: `Your request ${updated.requestNumber} was rejected. Reason: ${reason}`, requestId: updated._id as mongoose.Types.ObjectId },
  ]);
  return updated;
}

export async function reassignAdminRequest(input: { adminId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const operatorId = parseOperatorBody(input.body);
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (!["APPROVED", "SCHEDULED"].includes(existing.status)) throw new AppError(409, "INVALID_STATE", "Request cannot be reassigned in its current status");
  if (existing.operatorId && String(existing.operatorId) === operatorId) throw new AppError(400, "INVALID_OPERATOR", "Operator is already assigned to this request");

  // Re-read operator fresh immediately before atomic update.
  const operator = await findActiveOperator(operatorId);
  const oldOperatorId = existing.operatorId ? (existing.operatorId as mongoose.Types.ObjectId) : null;

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, status: { $in: ["APPROVED", "SCHEDULED"] } },
    {
      $set: { operatorId: operator._id, operatorName: operator.name },
      $push: { statusHistory: { status: existing.status, at: now, by: new mongoose.Types.ObjectId(input.adminId), byRole: "admin", note: `Reassigned to ${operator.name}` } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be reassigned in its current status");

  const docs = [
    { recipientId: operator._id, type: "OPERATOR_ASSIGNED" as const, title: "New assignment", message: `You were assigned request ${updated.requestNumber}.`, requestId: updated._id as mongoose.Types.ObjectId },
    { recipientId: updated.customerId as mongoose.Types.ObjectId, type: "REQUEST_REASSIGNED" as const, title: "Operator reassigned", message: `Your request ${updated.requestNumber} was reassigned to a new operator.`, requestId: updated._id as mongoose.Types.ObjectId },
  ];
  if (oldOperatorId && String(oldOperatorId) !== String(operator._id)) {
    docs.push({ recipientId: oldOperatorId, type: "REQUEST_REASSIGNED" as const, title: "Request reassigned", message: `Request ${updated.requestNumber} was reassigned to another operator.`, requestId: updated._id as mongoose.Types.ObjectId });
  }
  await notifyBestEffort(docs);
  return updated;
}

export async function cancelAdminRequest(input: { adminId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const reason = parseOptionalReason(input.body);
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (!["REQUESTED", "APPROVED", "SCHEDULED"].includes(existing.status)) throw new AppError(409, "INVALID_STATE", "Request cannot be cancelled in its current status");

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, status: { $in: ["REQUESTED", "APPROVED", "SCHEDULED"] } },
    {
      $set: {
        status: "CANCELLED",
        cancellation: { ...(reason ? { reason } : {}), at: now, by: new mongoose.Types.ObjectId(input.adminId), byRole: "admin" },
      },
      $push: { statusHistory: { status: "CANCELLED", at: now, by: new mongoose.Types.ObjectId(input.adminId), byRole: "admin", note: reason || "Cancelled by admin" } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be cancelled in its current status");

  const recipients: mongoose.Types.ObjectId[] = [updated.customerId as mongoose.Types.ObjectId];
  if (updated.operatorId) recipients.push(updated.operatorId as mongoose.Types.ObjectId);
  await notifyBestEffort(recipients.map((recipientId) => ({
    recipientId,
    type: "REQUEST_CANCELLED" as const,
    title: "Request cancelled",
    message: `Request ${updated.requestNumber} was cancelled by admin.${reason ? ` Reason: ${reason}` : ""}`,
    requestId: updated._id as mongoose.Types.ObjectId,
  })));
  return updated;
}

export { parseBoundedSearch };

function toDateOnlyUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
function isFutureDateOnly(value: string): boolean {
  return value > todayUtcDateOnly();
}

export async function listOperatorRequests(input: { operatorId: string; page: number; limit: number; search?: string; status?: string; sortBy: string; sortOrder: "asc" | "desc" }) {
  const filter: Record<string, unknown> = { operatorId: new mongoose.Types.ObjectId(input.operatorId) };
  if (input.status) filter.status = input.status;
  if (input.search) {
    const rx = new RegExp(escapeSearchRegex(input.search), "i");
    filter.$or = [{ requestNumber: rx }, { "customer.name": rx }, { "pickup.areaName": rx }];
  }
  const skip = (input.page - 1) * input.limit;
  const sort = buildRequestListSort(input.sortBy, input.sortOrder);
  const [items, total] = await Promise.all([
    CollectionRequest.find(filter).sort(sort).skip(skip).limit(input.limit).lean(),
    CollectionRequest.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) } };
}

export async function getOperatorRequestById(input: { operatorId: string; requestId: string }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const doc = await CollectionRequest.findById(requestId).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(doc.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  return doc;
}

export async function scheduleOperatorRequest(input: { operatorId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const parsed = schedulePickupSchema.safeParse(input.body);
  if (!parsed.success) throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid schedule data");
  const { scheduledDate, timeSlot } = parsed.data;
  if (isPastDateOnly(scheduledDate)) throw new AppError(400, "VALIDATION_ERROR", "Scheduled date cannot be in the past");
  parseTimeSlot(timeSlot);

  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "APPROVED" && existing.status !== "SCHEDULED") {
    throw new AppError(409, "INVALID_STATE", "Request cannot be scheduled in its current status");
  }

  const now = new Date();
  const isReschedule = existing.status === "SCHEDULED";
  // Reschedule only while SCHEDULED; notify each time.
  const nextStatus = isReschedule ? "SCHEDULED" : "SCHEDULED";
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, operatorId: new mongoose.Types.ObjectId(input.operatorId), status: existing.status },
    {
      $set: {
        status: nextStatus,
        schedule: { date: toDateOnlyUtc(scheduledDate), timeSlot, confirmedAt: now, confirmedBy: new mongoose.Types.ObjectId(input.operatorId) },
      },
      $push: { statusHistory: { status: "SCHEDULED", at: now, by: new mongoose.Types.ObjectId(input.operatorId), byRole: "operator", note: isReschedule ? "Pickup rescheduled" : "Pickup scheduled" } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request cannot be scheduled in its current status");

  await notifyBestEffort([{ recipientId: updated.customerId as mongoose.Types.ObjectId, type: "PICKUP_SCHEDULED", title: "Pickup scheduled", message: `Your request ${updated.requestNumber} pickup was ${isReschedule ? "rescheduled" : "scheduled"}.`, requestId: updated._id as mongoose.Types.ObjectId }]);
  return updated;
}

export async function recordOperatorCollection(input: { operatorId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  const parsed = recordCollectionSchema.safeParse(input.body);
  if (!parsed.success) throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid collection data");
  const body = parsed.data;

  // collectedAt must be today or earlier only
  if (isFutureDateOnly(body.collectedAt)) throw new AppError(400, "VALIDATION_ERROR", "Collected date cannot be in the future");

  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "SCHEDULED") throw new AppError(409, "INVALID_STATE", "Collection can only be recorded for scheduled requests");

  const requestItems = (existing.items ?? []) as Array<{ _id: mongoose.Types.ObjectId; unitPricePerKgMinor: number; actualWeightKg?: number; actualFeeMinor?: number }>;
  const seen = new Set<string>();
  const actualByItemId = new Map<string, number>();
  for (const item of body.items) {
    if (seen.has(item.itemId)) throw new AppError(400, "VALIDATION_ERROR", "Duplicate itemId in collection items");
    seen.add(item.itemId);
    // Weight to 2 decimals, max 500 kg per item.
    if (!Number.isFinite(item.actualWeightKg) || item.actualWeightKg <= 0 || item.actualWeightKg > 500) {
      throw new AppError(400, "VALIDATION_ERROR", "Actual weight must be greater than 0 and at most 500 kg");
    }
    const rounded = Math.round(item.actualWeightKg * 100) / 100;
    if (Math.abs(rounded - item.actualWeightKg) > 1e-9) {
      throw new AppError(400, "VALIDATION_ERROR", "Actual weight must have at most 2 decimal places");
    }
    actualByItemId.set(item.itemId, rounded);
  }

  // Ensure all request items are present exactly once and no unknown itemIds
  if (actualByItemId.size !== requestItems.length) {
    throw new AppError(400, "VALIDATION_ERROR", "All request items must be included exactly once");
  }
  for (const reqItem of requestItems) {
    const id = String(reqItem._id);
    if (!actualByItemId.has(id)) throw new AppError(400, "VALIDATION_ERROR", "Collection items must match request items");
  }
  for (const itemId of actualByItemId.keys()) {
    if (!requestItems.some((ri) => String(ri._id) === itemId)) {
      throw new AppError(400, "VALIDATION_ERROR", "Unknown itemId in collection items");
    }
  }

  let actualWeightKgTotal = 0;
  let finalFeeMinor = 0;
  for (const ri of requestItems) {
    const id = String(ri._id);
    const actualWeightKg = actualByItemId.get(id)!;
    const actualFeeMinor = Math.round(actualWeightKg * ri.unitPricePerKgMinor); // one Math.round per item
    actualWeightKgTotal = Math.round((actualWeightKgTotal + actualWeightKg) * 100) / 100;
    finalFeeMinor += actualFeeMinor; // sum integers
  }

  const original = (existing.items ?? []) as Array<Record<string, unknown> & { _id: mongoose.Types.ObjectId; unitPricePerKgMinor: number }>;
  const mergedItems = original.map((it) => {
    const id = String(it._id);
    const actualWeightKg = actualByItemId.get(id)!;
    const actualFeeMinor = Math.round(actualWeightKg * Number(it.unitPricePerKgMinor));
    return { ...it, actualWeightKg, actualFeeMinor };
  });

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, operatorId: new mongoose.Types.ObjectId(input.operatorId), status: "SCHEDULED" },
    {
      $set: {
        status: "COLLECTED",
        items: mergedItems,
        actualWeightKg: actualWeightKgTotal,
        finalFeeMinor, // draft final fee
        collection: {
          collectedAt: toDateOnlyUtc(body.collectedAt),
          ...(body.notes ? { notes: body.notes } : {}),
          ...(body.proofImageUrl ? { proofImageUrl: body.proofImageUrl } : {}),
          ...(body.proofImageId ? { proofImageId: body.proofImageId } : {}),
          recordedAt: now,
          recordedBy: new mongoose.Types.ObjectId(input.operatorId),
        },
      },
      $push: { statusHistory: { status: "COLLECTED", at: now, by: new mongoose.Types.ObjectId(input.operatorId), byRole: "operator", note: "Collection recorded" } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Collection could not be recorded");

  await notifyBestEffort([{ recipientId: updated.customerId as mongoose.Types.ObjectId, type: "WASTE_COLLECTED", title: "Waste collected", message: `Waste for request ${updated.requestNumber} was collected.`, requestId: updated._id as mongoose.Types.ObjectId }]);
  return updated;
}

export async function confirmOperatorFee(input: { operatorId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  if (input.body && typeof input.body === "object" && !Array.isArray(input.body) && Object.keys(input.body as Record<string, unknown>).length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be an empty object");
  }
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "COLLECTED") throw new AppError(409, "INVALID_STATE", "Fee can only be confirmed for collected requests");

  // Recompute fee server-side from saved actual weights/unit prices.
  const items = (existing.items ?? []) as Array<{ actualWeightKg?: number; unitPricePerKgMinor: number }>;
  let finalFeeMinor = 0;
  let actualWeightKgTotal = 0;
  for (const it of items) {
    const w = Number(it.actualWeightKg);
    if (!Number.isFinite(w) || w <= 0) throw new AppError(400, "VALIDATION_ERROR", "Collected item weights are missing");
    const actualFeeMinor = Math.round(w * it.unitPricePerKgMinor);
    finalFeeMinor += actualFeeMinor;
    actualWeightKgTotal = Math.round((actualWeightKgTotal + w) * 100) / 100;
  }

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, operatorId: new mongoose.Types.ObjectId(input.operatorId), status: "COLLECTED" },
    {
      $set: {
        status: "AWAITING_PAYMENT",
        actualWeightKg: actualWeightKgTotal,
        finalFeeMinor,
        finalFeeConfirmedAt: now,
      },
      $push: { statusHistory: { status: "AWAITING_PAYMENT", at: now, by: new mongoose.Types.ObjectId(input.operatorId), byRole: "operator", note: "Final fee confirmed" } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Fee could not be confirmed");

  await notifyBestEffort([{ recipientId: updated.customerId as mongoose.Types.ObjectId, type: "PAYMENT_DUE", title: "Payment due", message: `Payment is due for request ${updated.requestNumber}.`, requestId: updated._id as mongoose.Types.ObjectId }]);
  return updated;
}


function toHundredthsKg(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 500) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must be between 0 and 500 kg`);
  }
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) > 1e-9) {
    throw new AppError(400, "VALIDATION_ERROR", `${field} must have at most 2 decimal places`);
  }
  return Math.round(rounded * 100); // integer hundredths
}

function buildRecyclingSummary(items: Array<{ actualWeightKg?: number; recycling?: { status?: string; recyclableWeightKg?: number; nonRecyclableWeightKg?: number } }>) {
  let processedItems = 0;
  let recyclableWeightKg = 0;
  let nonRecyclableWeightKg = 0;
  for (const it of items) {
    if (it.recycling?.status === "PROCESSED") {
      processedItems += 1;
      recyclableWeightKg = Math.round((recyclableWeightKg + Number(it.recycling.recyclableWeightKg ?? 0)) * 100) / 100;
      nonRecyclableWeightKg = Math.round((nonRecyclableWeightKg + Number(it.recycling.nonRecyclableWeightKg ?? 0)) * 100) / 100;
    }
  }
  const totalItems = items.length;
  return {
    allProcessed: totalItems > 0 && processedItems === totalItems,
    processedItems,
    totalItems,
    recyclableWeightKg,
    nonRecyclableWeightKg,
  };
}

export async function recordOperatorRecycling(input: { operatorId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  if (!input.body || typeof input.body !== "object" || Array.isArray(input.body)) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  }
  const body = input.body as Record<string, unknown>;
  for (const k of Object.keys(body)) if (k !== "items") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  if (!Array.isArray(body.items) || body.items.length < 1) {
    throw new AppError(400, "VALIDATION_ERROR", "items must be a non-empty array");
  }

  const parsedItems: Array<{ itemId: string; recyclableWeightKg: number; nonRecyclableWeightKg: number; recyclingCenterId?: string; notes?: string }> = [];
  const seen = new Set<string>();
  for (const raw of body.items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AppError(400, "VALIDATION_ERROR", "Each item must be an object");
    const r = raw as Record<string, unknown>;
    for (const k of Object.keys(r)) if (!["itemId", "recyclableWeightKg", "nonRecyclableWeightKg", "recyclingCenterId", "notes"].includes(k)) {
      throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
    }
    const itemId = typeof r.itemId === "string" ? r.itemId : "";
    if (!itemId || !/^[0-9a-fA-F]{24}$/.test(itemId)) throw new AppError(400, "VALIDATION_ERROR", "itemId is invalid");
    if (seen.has(itemId)) throw new AppError(400, "VALIDATION_ERROR", "Duplicate itemId in recycling items");
    seen.add(itemId);
    const recyclableWeightKg = typeof r.recyclableWeightKg === "number" ? r.recyclableWeightKg : NaN;
    const nonRecyclableWeightKg = typeof r.nonRecyclableWeightKg === "number" ? r.nonRecyclableWeightKg : NaN;
    let recyclingCenterId: string | undefined;
    if (r.recyclingCenterId !== undefined && r.recyclingCenterId !== null && r.recyclingCenterId !== "") {
      if (typeof r.recyclingCenterId !== "string" || !/^[0-9a-fA-F]{24}$/.test(r.recyclingCenterId)) throw new AppError(400, "VALIDATION_ERROR", "recyclingCenterId is invalid");
      recyclingCenterId = r.recyclingCenterId;
    }
    let notes: string | undefined;
    if (r.notes !== undefined) {
      if (typeof r.notes !== "string") throw new AppError(400, "VALIDATION_ERROR", "notes must be a string");
      const trimmed = r.notes.trim();
      if (trimmed.length > 500) throw new AppError(400, "VALIDATION_ERROR", "notes must be 500 characters or less");
      if (trimmed) notes = trimmed;
    }
    parsedItems.push({ itemId, recyclableWeightKg, nonRecyclableWeightKg, ...(recyclingCenterId ? { recyclingCenterId } : {}), ...(notes ? { notes } : {}) });
  }

  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "PAID") throw new AppError(409, "INVALID_STATE", "Recycling can only be recorded for paid requests");

  const items = (existing.items ?? []) as Array<Record<string, unknown> & { _id: mongoose.Types.ObjectId; actualWeightKg?: number; recycling?: { status?: string } }>;
  const byId = new Map(items.map((it) => [String(it._id), it]));

  // Validate all first (no writes before validation)
  const centerIds = [...new Set(parsedItems.map((i) => i.recyclingCenterId).filter((v): v is string => !!v))];
  const centers = centerIds.length > 0
    ? await RecyclingCenter.find({ _id: { $in: centerIds.map((id) => new mongoose.Types.ObjectId(id)) } }).lean()
    : [];
  const centerMap = new Map(centers.map((c) => [String((c as { _id: mongoose.Types.ObjectId })._id), c as { _id: mongoose.Types.ObjectId; name: string; isActive: boolean }]));
  for (const cid of centerIds) {
    const c = centerMap.get(cid);
    if (!c || c.isActive !== true) throw new AppError(400, "VALIDATION_ERROR", "Recycling center must be active");
  }

  for (const p of parsedItems) {
    const item = byId.get(p.itemId);
    if (!item) throw new AppError(400, "VALIDATION_ERROR", "Unknown itemId in recycling items");
    if (item.recycling?.status === "PROCESSED") throw new AppError(409, "INVALID_STATE", "Recycling item is already processed");
    const actualHundredths = toHundredthsKg(Number(item.actualWeightKg), "actualWeightKg");
    const recHundredths = toHundredthsKg(p.recyclableWeightKg, "recyclableWeightKg");
    const nonRecHundredths = toHundredthsKg(p.nonRecyclableWeightKg, "nonRecyclableWeightKg");
    if (recHundredths + nonRecHundredths !== actualHundredths) {
      throw new AppError(400, "VALIDATION_ERROR", "recyclableWeightKg + nonRecyclableWeightKg must equal actualWeightKg");
    }
  }

  const now = new Date();
  const operatorOid = new mongoose.Types.ObjectId(input.operatorId);
  const mergedItems = items.map((it) => {
    const p = parsedItems.find((x) => x.itemId === String(it._id));
    if (!p) return it;
    if (it.recycling?.status === "PROCESSED") return it; // do not overwrite
    const center = p.recyclingCenterId ? centerMap.get(p.recyclingCenterId) : undefined;
    return {
      ...it,
      recycling: {
        status: "PROCESSED",
        recyclableWeightKg: Math.round(p.recyclableWeightKg * 100) / 100,
        nonRecyclableWeightKg: Math.round(p.nonRecyclableWeightKg * 100) / 100,
        ...(center ? { recyclingCenterId: center._id, recyclingCenterName: center.name } : {}),
        ...(p.notes ? { notes: p.notes } : {}),
        processedAt: now,
        processedBy: operatorOid,
      },
    };
  });

  const summary = buildRecyclingSummary(mergedItems as Array<{ actualWeightKg?: number; recycling?: { status?: string; recyclableWeightKg?: number; nonRecyclableWeightKg?: number } }>);
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, operatorId: operatorOid, status: "PAID" },
    {
      $set: {
        items: mergedItems,
        recyclingTotals: { recyclableWeightKg: summary.recyclableWeightKg, nonRecyclableWeightKg: summary.nonRecyclableWeightKg },
      },
      $push: { statusHistory: { status: "PAID", at: now, by: operatorOid, byRole: "operator", note: `Recycling recorded for ${parsedItems.length} item(s)` } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Recycling could not be recorded");

  await notifyBestEffort([{ recipientId: updated.customerId as mongoose.Types.ObjectId, type: "RECYCLING_COMPLETED", title: "Recycling recorded", message: `Recycling was recorded for request ${updated.requestNumber}.`, requestId: updated._id as mongoose.Types.ObjectId }]);
  return { request: updated, allProcessed: summary.allProcessed, recyclingSummary: summary };
}

export async function completeOperatorRequest(input: { operatorId: string; requestId: string; body: unknown }) {
  const requestId = parseObjectIdString(input.requestId, "id");
  if (input.body && typeof input.body === "object" && !Array.isArray(input.body) && Object.keys(input.body as Record<string, unknown>).length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be an empty object");
  }
  const existing = await CollectionRequest.findById(requestId).lean();
  if (!existing) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(existing.operatorId ?? "") !== input.operatorId) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (existing.status !== "PAID") throw new AppError(409, "INVALID_STATE", "Only paid requests can be completed");

  const items = (existing.items ?? []) as Array<{ recycling?: { status?: string } }>;
  const allProcessed = items.length > 0 && items.every((it) => it.recycling?.status === "PROCESSED");
  if (!allProcessed) throw new AppError(409, "INVALID_STATE", "All items must be processed before completion");

  const now = new Date();
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, operatorId: new mongoose.Types.ObjectId(input.operatorId), status: "PAID" },
    {
      $set: { status: "COMPLETED", completedAt: now },
      $push: { statusHistory: { status: "COMPLETED", at: now, by: new mongoose.Types.ObjectId(input.operatorId), byRole: "operator", note: "Request completed" } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(409, "INVALID_STATE", "Request could not be completed");

  await notifyBestEffort([{ recipientId: updated.customerId as mongoose.Types.ObjectId, type: "REQUEST_COMPLETED", title: "Request completed", message: `Request ${updated.requestNumber} has been completed.`, requestId: updated._id as mongoose.Types.ObjectId }]);
  return updated;
}
