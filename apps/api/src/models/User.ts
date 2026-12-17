import { ROLES, type Role } from "@greencycle/shared";
import mongoose, { model, Schema, type HydratedDocument, type Model } from "mongoose";

export interface UserDoc {
  name: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  phone?: string | null;
  image?: string | null;
  banned?: boolean;
  banReason?: string | null;
  banExpires?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<UserDoc>;

/**
 * Read-only Mongoose projection of Better Auth's `user` collection.
 * Better Auth owns indexes and writes on this collection.
 */
const userSchema = new Schema<UserDoc>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: ROLES, default: "customer", required: true },
    phone: { type: String, trim: true, default: null },
    image: { type: String, trim: true, default: null },
    banned: { type: Boolean, default: false },
    banReason: { type: String, default: null },
    banExpires: { type: Date, default: null },
  },
  {
    collection: "user",
    timestamps: true,
  },
);

export const User: Model<UserDoc> = (mongoose.models.User as Model<UserDoc>) ?? model<UserDoc>("User", userSchema);
