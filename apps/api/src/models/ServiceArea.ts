import mongoose, { model, Schema, type HydratedDocument, type Model } from "mongoose";

export interface ServiceAreaDoc {
  name: string;
  city: string;
  description?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ServiceAreaDocument = HydratedDocument<ServiceAreaDoc>;

const serviceAreaSchema = new Schema<ServiceAreaDoc>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    city: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    collection: "serviceareas",
    timestamps: true,
  },
);

serviceAreaSchema.index(
  { name: 1, city: 1 },
  { unique: true, collation: { locale: "en", strength: 2 } },
);
serviceAreaSchema.index({ isActive: 1 });

export const ServiceArea: Model<ServiceAreaDoc> =
  (mongoose.models.ServiceArea as Model<ServiceAreaDoc>) ??
  model<ServiceAreaDoc>("ServiceArea", serviceAreaSchema);
