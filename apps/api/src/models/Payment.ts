import { PAYMENT_TRANSACTION_STATUSES, type PaymentTransactionStatus } from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export interface PaymentDoc {
  requestId: Types.ObjectId;
  requestNumber: string;
  customerId: Types.ObjectId;
  bdtAmountMinor: number; // original BDT poisha (saved at checkout)
  usdAmountMinor: number; // Stripe charge amount in USD cents (saved at checkout)
  exchangeRateBdtToUsd: number; // fixed owner-set rate used for this payment
  currency: string; // Stripe charge currency ("usd")
  gateway: "stripe";
  status: PaymentTransactionStatus;
  stripeCheckoutSessionId: string;
  stripePaymentIntentId?: string;
  paymentMethod?: string;
  failureReason?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDocument = HydratedDocument<PaymentDoc>;

const isInteger = (v: unknown) => typeof v === "number" && Number.isInteger(v);

const paymentSchema = new Schema<PaymentDoc>(
  {
    requestId: { type: Schema.Types.ObjectId, ref: "CollectionRequest", required: true },
    requestNumber: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    bdtAmountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: isInteger, message: "bdtAmountMinor must be an integer" },
    },
    usdAmountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: isInteger, message: "usdAmountMinor must be an integer" },
    },
    exchangeRateBdtToUsd: {
      type: Number,
      required: true,
      validate: {
        validator: (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0,
        message: "exchangeRateBdtToUsd must be a finite number > 0",
      },
    },
    currency: { type: String, required: true, lowercase: true, trim: true },
    gateway: { type: String, enum: ["stripe"], required: true, default: "stripe" },
    status: {
      type: String,
      enum: PAYMENT_TRANSACTION_STATUSES,
      required: true,
      default: "PENDING",
    },
    stripeCheckoutSessionId: { type: String, required: true, trim: true },
    stripePaymentIntentId: { type: String, trim: true },
    paymentMethod: { type: String, trim: true },
    failureReason: { type: String, trim: true },
    paidAt: { type: Date },
  },
  {
    collection: "payments",
    timestamps: true,
  },
);

// Partial unique indexes prevent duplicate-null errors and enforce payment invariants:
// - At most one PAID payment and one open PENDING attempt per request.
// - Expired/cancelled/superseded PENDING records move to FAILED, unblocking retries.
// Explicit index names are required because MongoDB rejects duplicate generated names
// for the two single-field partial indexes sharing `requestId`.
paymentSchema.index(
  { stripeCheckoutSessionId: 1 },
  {
    name: "unique_stripe_checkout_session_id",
    unique: true,
    partialFilterExpression: { stripeCheckoutSessionId: { $type: "string" } },
  },
);
paymentSchema.index(
  { stripePaymentIntentId: 1 },
  {
    name: "unique_stripe_payment_intent_id",
    unique: true,
    partialFilterExpression: { stripePaymentIntentId: { $type: "string" } },
  },
);
paymentSchema.index(
  { requestId: 1 },
  {
    name: "unique_paid_payment_per_request",
    unique: true,
    partialFilterExpression: { status: "PAID" },
  },
);
paymentSchema.index(
  { requestId: 1 },
  {
    name: "unique_pending_payment_per_request",
    unique: true,
    partialFilterExpression: { status: "PENDING" },
  },
);
paymentSchema.index({ customerId: 1, createdAt: -1 });
paymentSchema.index({ requestId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, paidAt: -1 });

export const Payment: Model<PaymentDoc> =
  (mongoose.models.Payment as Model<PaymentDoc>) ?? model<PaymentDoc>("Payment", paymentSchema);
