import { OBJECT_ID_REGEX, type UpdateProfileInput } from "@greencycle/shared";
import { ObjectId, type Db } from "mongodb";
import type {
  IdentityAdminStore,
  IdentityBanState,
  StoredIdentityUser,
} from "./identity-admin";

interface MongoIdentityUserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  phone?: string | null;
  image?: string | null;
  role?: string | null;
  banned?: boolean | null;
  banExpires?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function toObjectId(userId: string): ObjectId | null {
  if (!OBJECT_ID_REGEX.test(userId)) return null;
  return new ObjectId(userId);
}

function toStoredUser(doc: MongoIdentityUserDoc): StoredIdentityUser {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    phone: doc.phone ?? null,
    image: doc.image ?? null,
    role: doc.role ?? "",
    banned: Boolean(doc.banned),
    banExpires: doc.banExpires ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Narrow Better Auth collection helper for trusted server-side identity operations
 * (bootstrap / Stage 6 admin-only server actions). It never writes role/email/password
 * or account credential fields.
 */
export function createMongoIdentityStore(db: Db): IdentityAdminStore {
  const users = db.collection<MongoIdentityUserDoc>("user");
  const sessions = db.collection("session");
  const accounts = db.collection("account");

  const findUserById = async (userId: string): Promise<StoredIdentityUser | null> => {
    const objectId = toObjectId(userId);
    if (!objectId) return null;
    const doc = await users.findOne({ _id: objectId });
    return doc ? toStoredUser(doc) : null;
  };

  return {
    findUserById,

    async updateProfile(userId, patch: UpdateProfileInput) {
      const objectId = toObjectId(userId);
      if (!objectId) return null;

      const update: Record<string, unknown> = { updatedAt: new Date() };
      if (patch.name !== undefined) update.name = patch.name;
      if (patch.phone !== undefined) update.phone = patch.phone;
      if (patch.image !== undefined) update.image = patch.image;

      const result = await users.updateOne({ _id: objectId }, { $set: update });
      if (result.matchedCount === 0) return null;
      return findUserById(userId);
    },

    async setBanState(userId: string, state: IdentityBanState) {
      const objectId = toObjectId(userId);
      if (!objectId) return null;

      const result = await users.updateOne(
        { _id: objectId },
        {
          $set: {
            banned: state.banned,
            banReason: state.banReason,
            banExpires: state.banExpires,
            updatedAt: new Date(),
          },
        },
      );
      if (result.matchedCount === 0) return null;
      return findUserById(userId);
    },

    async deleteSessionsForUser(userId: string) {
      const objectId = toObjectId(userId);
      if (!objectId) return;
      await sessions.deleteMany({ userId: objectId });
    },

    async deleteUserAndAuthData(userId: string) {
      const objectId = toObjectId(userId);
      if (!objectId) return;
      await accounts.deleteMany({ userId: objectId });
      await sessions.deleteMany({ userId: objectId });
      await users.deleteOne({ _id: objectId });
    },
  };
}
