import { LIMITS } from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model } from "mongoose";

export interface WasteCategoryDoc {
  name: string;
  description: string;
  acceptedExamples: string[];
  imageUrl: string;
  imageId?: string;
  pricePerKgMinor: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type WasteCategoryDocument = HydratedDocument<WasteCategoryDoc>;

const wasteCategorySchema = new Schema<WasteCategoryDoc>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    acceptedExamples: {
      type: [String],
      required: true,
      validate: {
        validator(items: string[]) {
          return (
            Array.isArray(items) &&
            items.length >= 1 &&
            items.length <= 20 &&
            items.every((item) => typeof item === "string" && item.trim().length >= 1 && item.trim().length <= 80)
          );
        },
        message: "acceptedExamples must contain 1 to 20 non-empty items (max 80 chars each)",
      },
    },
    imageUrl: { type: String, required: true, trim: true },
    imageId: { type: String, trim: true },
    pricePerKgMinor: {
      type: Number,
      required: true,
      min: 1,
      max: LIMITS.PRICE_PER_KG_MINOR_MAX,
      validate: {
        validator: Number.isInteger,
        message: "pricePerKgMinor must be an integer",
      },
    },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    collection: "wastecategories",
    timestamps: true,
  },
);

wasteCategorySchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
wasteCategorySchema.index({ isActive: 1, name: 1 });

export const WasteCategory: Model<WasteCategoryDoc> =
  (mongoose.models.WasteCategory as Model<WasteCategoryDoc>) ??
  model<WasteCategoryDoc>("WasteCategory", wasteCategorySchema);
