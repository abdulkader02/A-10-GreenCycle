import type { Types } from "mongoose";
import { AppError } from "../lib/errors.js";
import type { AuthUser } from "./auth.js";

type OwnerId = Types.ObjectId | string | null | undefined;

export function isOwner(ownerId: OwnerId, auth: Pick<AuthUser, "userId">): boolean {
  if (ownerId == null) return false;
  return ownerId.toString().toLowerCase() === auth.userId.toLowerCase();
}

/**
 * Ownership/assignment guard for loaded resources. Services load the resource
 * first (missing -> 404), then call this helper so another user's existing
 * resource returns 403 FORBIDDEN without leaking mutable state.
 */
export function assertOwnership(
  ownerId: OwnerId,
  auth: Pick<AuthUser, "userId">,
  message = "You do not have permission to access this resource",
): void {
  if (!isOwner(ownerId, auth)) {
    throw new AppError(403, "FORBIDDEN", message);
  }
}
