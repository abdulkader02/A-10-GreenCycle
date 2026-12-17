import mongoose from "mongoose";
import { LIMITS, OBJECT_ID_REGEX } from "@greencycle/shared";
import { AppError } from "../../lib/errors.js";
import { Notification } from "../../models/Notification.js";

function parseObjectId(value: string, field: string) {
  if (!OBJECT_ID_REGEX.test(value)) throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}`);
  return new mongoose.Types.ObjectId(value);
}

export async function listNotifications(input: { userId: string; page: number; limit: number; unreadOnly: boolean }) {
  const recipientId = parseObjectId(input.userId, "userId");
  const filter: Record<string, unknown> = { recipientId };
  if (input.unreadOnly) filter.isRead = false;
  const skip = (input.page - 1) * input.limit;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId, isRead: false }),
  ]);
  return {
    items,
    meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) },
    unreadCount,
  };
}

export async function getUnreadCount(userId: string) {
  const recipientId = parseObjectId(userId, "userId");
  const unreadCount = await Notification.countDocuments({ recipientId, isRead: false });
  return { unreadCount };
}

export async function markNotificationRead(input: { userId: string; notificationId: string }) {
  const recipientId = parseObjectId(input.userId, "userId");
  const notificationId = parseObjectId(input.notificationId, "id");
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, recipientId },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true },
  ).lean();
  if (!updated) throw new AppError(404, "NOT_FOUND", "Notification not found");
  return updated;
}

export async function markAllNotificationsRead(userId: string) {
  const recipientId = parseObjectId(userId, "userId");
  const result = await Notification.updateMany(
    { recipientId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return { updatedCount: result.modifiedCount ?? 0 };
}

export const NOTIFICATION_LIMIT_MAX = Math.min(50, LIMITS.PAGINATION_MAX_LIMIT);
