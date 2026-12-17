import {
  CANCELLATION_ROLES,
  HISTORY_ACTOR_ROLES,
  LIMITS,
  PAYMENT_STATUSES,
  RECYCLING_ITEM_STATUSES,
  REQUEST_STATUSES,
  TIME_SLOTS,
  type CancellationRole,
  type HistoryActorRole,
  type PaymentStatus,
  type RecyclingItemStatus,
  type RequestStatus,
  type TimeSlot,
} from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export interface RequestItemRecycling {
  status: RecyclingItemStatus;
  recyclableWeightKg?: number;
  nonRecyclableWeightKg?: number;
  recyclingCenterId?: Types.ObjectId;
  recyclingCenterName?: string;
  notes?: string;
  processedAt?: Date;
  processedBy?: Types.ObjectId;
}

export interface RequestItem {
  _id: Types.ObjectId;
  categoryId: Types.ObjectId;
  categoryName: string;
  unitPricePerKgMinor: number;
  estimatedWeightKg: number;
  estimatedFeeMinor: number;
  description?: string;
  wasteImageUrl?: string;
  wasteImageId?: string;
  actualWeightKg?: number;
  actualFeeMinor?: number;
  recycling: RequestItemRecycling;
}

export interface StatusHistoryEntry {
  status: RequestStatus;
  at: Date;
  by?: Types.ObjectId;
  byRole?: HistoryActorRole;
  note?: string;
}

export interface CollectionRequestDoc {
  requestNumber: string;
  customerId: Types.ObjectId;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
  operatorId?: Types.ObjectId | null;
  operatorName?: string | null;
  items: RequestItem[];
  pickup: {
    areaId: Types.ObjectId;
    areaName: string;
    city: string;
    address: string;
    preferredDate: Date;
    preferredTimeSlot: TimeSlot;
    instructions?: string;
  };
  schedule?: {
    date: Date;
    timeSlot: TimeSlot;
    confirmedAt: Date;
    confirmedBy: Types.ObjectId;
  };
  status: RequestStatus;
  paymentStatus: PaymentStatus;
  currency: string;
  estimatedWeightKg: number;
  estimatedFeeMinor: number;
  actualWeightKg?: number;
  finalFeeMinor?: number;
  finalFeeConfirmedAt?: Date;
  recyclingTotals?: {
    recyclableWeightKg: number;
    nonRecyclableWeightKg: number;
  };
  collection?: {
    collectedAt: Date;
    notes?: string;
    proofImageUrl?: string;
    proofImageId?: string;
    recordedAt: Date;
    recordedBy: Types.ObjectId;
  };
  rejection?: {
    reason: string;
    at: Date;
    by: Types.ObjectId;
  };
  cancellation?: {
    reason?: string;
    at: Date;
    by: Types.ObjectId;
    byRole: CancellationRole;
  };
  paidAt?: Date;
  completedAt?: Date;
  statusHistory: StatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export type CollectionRequestDocument = HydratedDocument<CollectionRequestDoc>;

const itemRecyclingSchema = new Schema<RequestItemRecycling>(
  {
    status: { type: String, enum: RECYCLING_ITEM_STATUSES, required: true, default: "PENDING" },
    recyclableWeightKg: { type: Number, min: 0, max: LIMITS.WEIGHT_KG_MAX },
    nonRecyclableWeightKg: { type: Number, min: 0, max: LIMITS.WEIGHT_KG_MAX },
    recyclingCenterId: { type: Schema.Types.ObjectId, ref: "RecyclingCenter" },
    recyclingCenterName: { type: String, trim: true },
    notes: { type: String, trim: true, maxlength: 500 },
    processedAt: { type: Date },
    processedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false },
);

const requestItemSchema = new Schema<RequestItem>({
  categoryId: { type: Schema.Types.ObjectId, ref: "WasteCategory", required: true },
  categoryName: { type: String, required: true, trim: true },
  unitPricePerKgMinor: { type: Number, required: true, min: 1 },
  estimatedWeightKg: { type: Number, required: true, min: 0.001, max: LIMITS.WEIGHT_KG_MAX },
  estimatedFeeMinor: { type: Number, required: true, min: 0 },
  description: { type: String, trim: true, maxlength: 500 },
  wasteImageUrl: { type: String, trim: true },
  wasteImageId: { type: String, trim: true },
  actualWeightKg: { type: Number, min: 0.001, max: LIMITS.WEIGHT_KG_MAX },
  actualFeeMinor: { type: Number, min: 0 },
  recycling: { type: itemRecyclingSchema, required: true, default: () => ({ status: "PENDING" }) },
});

const statusHistorySchema = new Schema<StatusHistoryEntry>(
  {
    status: { type: String, enum: REQUEST_STATUSES, required: true },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    byRole: { type: String, enum: HISTORY_ACTOR_ROLES },
    note: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const collectionRequestSchema = new Schema<CollectionRequestDoc>(
  {
    requestNumber: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
    },
    operatorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    operatorName: { type: String, trim: true, default: null },
    items: {
      type: [requestItemSchema],
      required: true,
      validate: {
        validator: (items: RequestItem[]) =>
          Array.isArray(items) && items.length >= 1 && items.length <= LIMITS.REQUEST_ITEMS_MAX,
        message: `items must contain 1 to ${LIMITS.REQUEST_ITEMS_MAX} entries`,
      },
    },
    pickup: {
      areaId: { type: Schema.Types.ObjectId, ref: "ServiceArea", required: true },
      areaName: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true, minlength: 10, maxlength: 300 },
      preferredDate: { type: Date, required: true },
      preferredTimeSlot: { type: String, enum: TIME_SLOTS, required: true },
      instructions: { type: String, trim: true, maxlength: 500 },
    },
    schedule: {
      date: { type: Date },
      timeSlot: { type: String, enum: TIME_SLOTS },
      confirmedAt: { type: Date },
      confirmedBy: { type: Schema.Types.ObjectId, ref: "User" },
    },
    status: { type: String, enum: REQUEST_STATUSES, required: true, default: "REQUESTED" },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true, default: "UNPAID" },
    currency: { type: String, required: true, lowercase: true, trim: true },
    estimatedWeightKg: { type: Number, required: true, min: 0 },
    estimatedFeeMinor: { type: Number, required: true, min: 0 },
    actualWeightKg: { type: Number, min: 0 },
    finalFeeMinor: { type: Number, min: 0 },
    finalFeeConfirmedAt: { type: Date },
    recyclingTotals: {
      recyclableWeightKg: { type: Number, min: 0 },
      nonRecyclableWeightKg: { type: Number, min: 0 },
    },
    collection: {
      collectedAt: { type: Date },
      notes: { type: String, trim: true, maxlength: 500 },
      proofImageUrl: { type: String, trim: true },
      proofImageId: { type: String, trim: true },
      recordedAt: { type: Date },
      recordedBy: { type: Schema.Types.ObjectId, ref: "User" },
    },
    rejection: {
      reason: { type: String, trim: true, minlength: 3, maxlength: 500 },
      at: { type: Date },
      by: { type: Schema.Types.ObjectId, ref: "User" },
    },
    cancellation: {
      reason: { type: String, trim: true, maxlength: 500 },
      at: { type: Date },
      by: { type: Schema.Types.ObjectId, ref: "User" },
      byRole: { type: String, enum: CANCELLATION_ROLES },
    },
    paidAt: { type: Date },
    completedAt: { type: Date },
    statusHistory: { type: [statusHistorySchema], required: true, default: [] },
  },
  {
    collection: "collectionrequests",
    timestamps: true,
    // `collection` is an intentional lifecycle subdocument name.
    suppressReservedKeysWarning: true,
  },
);

collectionRequestSchema.index({ requestNumber: 1 }, { unique: true });
collectionRequestSchema.index({ customerId: 1, createdAt: -1 });
collectionRequestSchema.index({ operatorId: 1, status: 1, createdAt: -1 });
collectionRequestSchema.index({ status: 1, createdAt: -1 });
collectionRequestSchema.index({ paymentStatus: 1 });
collectionRequestSchema.index({ createdAt: -1 });
collectionRequestSchema.index({ "pickup.areaId": 1 });
collectionRequestSchema.index({ "pickup.preferredDate": 1 });
collectionRequestSchema.index({ "items.categoryId": 1 });
collectionRequestSchema.index({ "items.recycling.recyclingCenterId": 1 });
collectionRequestSchema.index({ "customer.name": 1 });

export const CollectionRequest: Model<CollectionRequestDoc> =
  (mongoose.models.CollectionRequest as Model<CollectionRequestDoc>) ??
  model<CollectionRequestDoc>("CollectionRequest", collectionRequestSchema);
