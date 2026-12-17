import { Router } from "express";
import { createWasteCategorySchema, updateWasteCategorySchema } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendError, sendSuccess } from "../../lib/errors.js";
import { escapeRegex, parseBooleanQuery, parseObjectId, parsePagination, parseSearch, parseSort, pickAllowedFields, requireNonEmptyPatch } from "../../lib/request.js";
import { WasteCategory } from "../../models/WasteCategory.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";

const ADMIN_CATEGORY_FIELDS = ["name", "description", "acceptedExamples", "imageUrl", "imageId", "pricePerKgMinor", "isActive"] as const;
const ADMIN_CATEGORY_SORT = ["name", "pricePerKgMinor", "createdAt"] as const;

type CategoryDoc = {
  _id: unknown;
  name: string;
  description: string;
  acceptedExamples?: string[];
  imageUrl: string;
  imageId?: string;
  pricePerKgMinor: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toPublicCategory(doc: CategoryDoc) {
  return {
    id: String(doc._id),
    name: doc.name,
    description: doc.description,
    acceptedExamples: doc.acceptedExamples ?? [],
    imageUrl: doc.imageUrl,
    pricePerKgMinor: doc.pricePerKgMinor,
    currency: "bdt",
  };
}

function toAdminCategory(doc: CategoryDoc, usageCount?: number) {
  return {
    id: String(doc._id),
    name: doc.name,
    description: doc.description,
    acceptedExamples: doc.acceptedExamples ?? [],
    imageUrl: doc.imageUrl,
    imageId: doc.imageId ?? null,
    pricePerKgMinor: doc.pricePerKgMinor,
    isActive: Boolean(doc.isActive),
    ...(usageCount == null ? {} : { usageCount }),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function isDuplicateKey(err: unknown) {
  return !!err && typeof err === "object" && (err as { code?: number }).code === 11000;
}

export function createCategoriesRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/categories", async (_req, res, next) => {
    try {
      const items = await WasteCategory.find({ isActive: true }).sort({ name: 1 }).lean();
      sendSuccess(res, items.map((d) => toPublicCategory(d as unknown as CategoryDoc)));    } catch (err) { next(err); }
  });

  router.get("/api/categories/:id", async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const item = await WasteCategory.findOne({ _id: id, isActive: true }).lean();
      if (!item) return void sendError(res, 404, "NOT_FOUND", "Category not found");
      sendSuccess(res, toPublicCategory(item as unknown as CategoryDoc));    } catch (err) { next(err); }
  });

  router.get("/api/admin/categories", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const sort = parseSort(req.query as Record<string, unknown>, ADMIN_CATEGORY_SORT, "createdAt", "desc");
      const search = parseSearch((req.query as Record<string, unknown>).search);
      const isActive = parseBooleanQuery((req.query as Record<string, unknown>).isActive, "isActive");      const filter: Record<string, unknown> = {};
      if (typeof isActive === "boolean") filter.isActive = isActive;
      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        filter.$or = [{ name: rx }, { description: rx }];
      }
      const [items, total] = await Promise.all([
        WasteCategory.find(filter).sort(sort).skip(skip).limit(limit).lean(),
        WasteCategory.countDocuments(filter),
      ]);
      sendSuccess(res, items.map((d) => toAdminCategory(d as unknown as CategoryDoc)), 200, {        page, limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) { next(err); }
  });

  router.post("/api/admin/categories", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const body = pickAllowedFields(req.body, ADMIN_CATEGORY_FIELDS);
      const data = createWasteCategorySchema.parse(body);
      const doc = await WasteCategory.create(data);
      sendSuccess(res, toAdminCategory(doc.toObject() as unknown as CategoryDoc), 201);    } catch (err) {
      if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Category name already exists"));
      next(err);
    }
  });

  router.get("/api/admin/categories/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await WasteCategory.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Category not found");
      const usageCount = await CollectionRequest.countDocuments({ "items.categoryId": id });
      sendSuccess(res, toAdminCategory(doc as unknown as CategoryDoc, usageCount));    } catch (err) { next(err); }
  });

  router.patch("/api/admin/categories/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const body = pickAllowedFields(req.body, ADMIN_CATEGORY_FIELDS);
      requireNonEmptyPatch(body);
      const data = updateWasteCategorySchema.parse(body);
      const doc = await WasteCategory.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true }).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Category not found");
      sendSuccess(res, toAdminCategory(doc as unknown as CategoryDoc));    } catch (err) {
      if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Category name already exists"));
      next(err);
    }
  });

  router.delete("/api/admin/categories/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await WasteCategory.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Category not found");
      const used = await CollectionRequest.exists({ "items.categoryId": id });
      if (used) {
        return next(new AppError(409, "CATEGORY_IN_USE", "Category is used by requests and cannot be deleted. Deactivate it instead."));
      }
      await WasteCategory.deleteOne({ _id: id });
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
