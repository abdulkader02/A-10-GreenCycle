import { Types } from "mongoose";
import { LIMITS, OBJECT_ID_REGEX } from "@greencycle/shared";
import { AppError } from "./errors.js";

export function parseObjectId(value: unknown, field = "id"): Types.ObjectId {
  const raw = typeof value === "string" ? value : Array.isArray(value) ? value[0] : "";
  if (typeof raw !== "string" || !OBJECT_ID_REGEX.test(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}`);
  }
  return new Types.ObjectId(raw);
}

export function pickAllowedFields<T extends Record<string, unknown>>(
  input: unknown,
  allowed: readonly string[],
): Partial<T> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  }
  const source = input as Record<string, unknown>;
  const keys = Object.keys(source);
  for (const key of keys) {
    if (!allowed.includes(key)) {
      throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${key}`);
    }
  }
  const out: Partial<T> = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      (out as Record<string, unknown>)[key] = source[key];
    }
  }
  return out;
}

export function parsePagination(query: Record<string, unknown>, maxLimit: number = LIMITS.PAGINATION_MAX_LIMIT) {
  const pageRaw = query.page == null ? "1" : String(query.page);
  const limitRaw = query.limit == null ? String(LIMITS.PAGINATION_DEFAULT_LIMIT) : String(query.limit);
  const page = Number(pageRaw);
  const limit = Number(limitRaw);
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError(400, "VALIDATION_ERROR", "page must be an integer >= 1");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new AppError(400, "VALIDATION_ERROR", `limit must be an integer between 1 and ${maxLimit}`);
  }
  return { page, limit, skip: (page - 1) * limit };
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseSort(
  query: Record<string, unknown>,
  allowed: readonly string[],
  defaultField: string,
  defaultOrder: "asc" | "desc" = "desc",
) {
  const sortBy = query.sortBy == null ? defaultField : String(query.sortBy);
  const sortOrder = query.sortOrder == null ? defaultOrder : String(query.sortOrder);
  if (!allowed.includes(sortBy)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid sortBy value");
  }
  if (sortOrder !== "asc" && sortOrder !== "desc") {
    throw new AppError(400, "VALIDATION_ERROR", "sortOrder must be asc or desc");
  }
  const dir = sortOrder === "asc" ? 1 : -1;
  if (sortBy === "_id") {
    return { _id: dir } as Record<string, 1 | -1>;
  }
  return { [sortBy]: dir, _id: dir } as Record<string, 1 | -1>;
}

export function parseBooleanQuery(value: unknown, field: string): boolean | undefined {
  if (value == null || value === "") return undefined;
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;
  throw new AppError(400, "VALIDATION_ERROR", `${field} must be true or false`);
}

export function parseSearch(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  const search = String(value).trim();
  if (search.length > LIMITS.SEARCH_MAX_LENGTH) {
    throw new AppError(400, "VALIDATION_ERROR", `search must be at most ${LIMITS.SEARCH_MAX_LENGTH} characters`);
  }
  return search || undefined;
}

export function requireNonEmptyPatch(body: Record<string, unknown>) {
  if (Object.keys(body).length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "At least one field must be provided");
  }
}

export function assertImgbbUrl(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.startsWith("https://i.ibb.co/")) {
    throw new AppError(400, "INVALID_IMAGE_URL", `${field} must be an ImgBB URL`);
  }
  return value;
}
