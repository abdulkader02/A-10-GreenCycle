import { Router } from "express";
import { createRecyclingCenterSchema, updateRecyclingCenterSchema } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendError, sendSuccess } from "../../lib/errors.js";
import { escapeRegex, parseBooleanQuery, parseObjectId, parsePagination, parseSearch, parseSort, pickAllowedFields, requireNonEmptyPatch } from "../../lib/request.js";
import { RecyclingCenter } from "../../models/RecyclingCenter.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";

const ADMIN_FIELDS = ["name", "city", "address", "description", "isActive"] as const;
const ADMIN_SORT = ["name", "createdAt"] as const;

type CenterDoc = { _id: unknown; name: string; city?: string; address?: string; description?: string; isActive: boolean; createdAt: Date; updatedAt: Date };

function toPublic(doc: CenterDoc) {
  return { id: String(doc._id), name: doc.name, city: doc.city ?? undefined, address: doc.address ?? undefined, description: doc.description ?? undefined };
}
function toAdmin(doc: CenterDoc, usageCount?: number) {
  return { id: String(doc._id), name: doc.name, city: doc.city ?? "", address: doc.address ?? "", description: doc.description ?? "", isActive: Boolean(doc.isActive), ...(usageCount == null ? {} : { usageCount }), createdAt: doc.createdAt, updatedAt: doc.updatedAt };
}
function isDuplicateKey(err: unknown) { return !!err && typeof err === "object" && (err as { code?: number }).code === 11000; }

export function createRecyclingCentersRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/recycling-centers", auth.requireAuth, async (_req, res, next) => {
    try {
      const items = await RecyclingCenter.find({ isActive: true }).sort({ name: 1 }).lean();
      sendSuccess(res, items.map((d) => toPublic(d as unknown as CenterDoc)));
    } catch (err) { next(err); }
  });

  router.get("/api/admin/recycling-centers", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const sort = parseSort(req.query as Record<string, unknown>, ADMIN_SORT, "createdAt", "desc");
      const search = parseSearch((req.query as Record<string, unknown>).search);
      const isActive = parseBooleanQuery((req.query as Record<string, unknown>).isActive, "isActive");
      const filter: Record<string, unknown> = {};
      if (typeof isActive === "boolean") filter.isActive = isActive;
      if (search) { const rx = new RegExp(escapeRegex(search), "i"); filter.$or = [{ name: rx }, { city: rx }, { address: rx }, { description: rx }]; }
      const [items, total] = await Promise.all([
        RecyclingCenter.find(filter).sort(sort).skip(skip).limit(limit).lean(),
        RecyclingCenter.countDocuments(filter),
      ]);
      sendSuccess(res, items.map((d) => toAdmin(d as unknown as CenterDoc)), 200, { page, limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / limit)) });
    } catch (err) { next(err); }
  });

  router.post("/api/admin/recycling-centers", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const data = createRecyclingCenterSchema.parse(pickAllowedFields(req.body, ADMIN_FIELDS));
      const doc = await RecyclingCenter.create(data);
      sendSuccess(res, toAdmin(doc.toObject() as unknown as CenterDoc), 201);
    } catch (err) { if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Recycling center already exists")); next(err); }
  });

  router.get("/api/admin/recycling-centers/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await RecyclingCenter.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Recycling center not found");
      const usageCount = await CollectionRequest.countDocuments({ "items.recycling.recyclingCenterId": id });
      sendSuccess(res, toAdmin(doc as unknown as CenterDoc, usageCount));
    } catch (err) { next(err); }
  });

  router.patch("/api/admin/recycling-centers/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const body = pickAllowedFields(req.body, ADMIN_FIELDS); requireNonEmptyPatch(body);
      const data = updateRecyclingCenterSchema.parse(body);
      const doc = await RecyclingCenter.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true }).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Recycling center not found");
      sendSuccess(res, toAdmin(doc as unknown as CenterDoc));
    } catch (err) { if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Recycling center already exists")); next(err); }
  });

  router.delete("/api/admin/recycling-centers/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await RecyclingCenter.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Recycling center not found");
      const used = await CollectionRequest.exists({ "items.recycling.recyclingCenterId": id });
      if (used) return next(new AppError(409, "CENTER_IN_USE", "Recycling center is used by requests and cannot be deleted. Deactivate it instead."));
      await RecyclingCenter.deleteOne({ _id: id });
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
