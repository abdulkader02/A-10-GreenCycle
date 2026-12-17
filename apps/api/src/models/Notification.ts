import { NOTIFICATION_TYPES, type NotificationType } from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export interface NotificationDoc {
  recipientId: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  requestId?: Types.ObjectId | null;
  isRead: boolean;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<NotificationDoc>;

const notificationSchema = new Schema<NotificationDoc>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    requestId: { type: Schema.Types.ObjectId, ref: "CollectionRequest", default: null },
    isRead: { type: Boolean, required: true, default: false },
    readAt: { type: Date, default: null },
  },
  {
    collection: "notifications",
    timestamps: true,
  },
);

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, isRead: 1 });

export const Notification: Model<NotificationDoc> =
  (mongoose.models.Notification as Model<NotificationDoc>) ??
  model<NotificationDoc>("Notification", notificationSchema);
