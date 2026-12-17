import mongoose, { model, Schema, type HydratedDocument, type Model } from "mongoose";

export interface RecyclingCenterDoc {
  name: string;
  city?: string;
  address?: string;
  description?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RecyclingCenterDocument = HydratedDocument<RecyclingCenterDoc>;

const recyclingCenterSchema = new Schema<RecyclingCenterDoc>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    city: { type: String, trim: true, maxlength: 80 },
    address: { type: String, trim: true, maxlength: 300 },
    description: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    collection: "recyclingcenters",
    timestamps: true,
  },
);

recyclingCenterSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
recyclingCenterSchema.index({ isActive: 1 });

export const RecyclingCenter: Model<RecyclingCenterDoc> =
  (mongoose.models.RecyclingCenter as Model<RecyclingCenterDoc>) ??
  model<RecyclingCenterDoc>("RecyclingCenter", recyclingCenterSchema);
