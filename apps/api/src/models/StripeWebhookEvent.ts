import { WEBHOOK_EVENT_STATUSES, type WebhookEventStatus } from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model } from "mongoose";

export interface StripeWebhookEventDoc {
  eventId: string;
  type: string;
  status: WebhookEventStatus;
  attempts: number;
  lastError?: string;
  firstReceivedAt: Date;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type StripeWebhookEventDocument = HydratedDocument<StripeWebhookEventDoc>;

const stripeWebhookEventSchema = new Schema<StripeWebhookEventDoc>(
  {
    eventId: { type: String, required: true, trim: true },
    type: { type: String, required: true, trim: true },
    status: { type: String, enum: WEBHOOK_EVENT_STATUSES, required: true, default: "RECEIVED" },
    attempts: { type: Number, required: true, default: 1, min: 1 },
    lastError: { type: String, trim: true },
    firstReceivedAt: { type: Date, required: true },
    processedAt: { type: Date },
  },
  {
    collection: "stripewebhookevents",
    timestamps: true,
  },
);

stripeWebhookEventSchema.index({ eventId: 1 }, { unique: true });

export const StripeWebhookEvent: Model<StripeWebhookEventDoc> =
  (mongoose.models.StripeWebhookEvent as Model<StripeWebhookEventDoc>) ??
  model<StripeWebhookEventDoc>("StripeWebhookEvent", stripeWebhookEventSchema);
