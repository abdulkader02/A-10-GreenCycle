import { Router } from "express";
import { createServiceAreaSchema, updateServiceAreaSchema } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendError, sendSuccess } from "../../lib/errors.js";
import { escapeRegex, parseBooleanQuery, parseObjectId, parsePagination, parseSearch, parseSort, pickAllowedFields, requireNonEmptyPatch } from "../../lib/request.js";
import { ServiceArea } from "../../models/ServiceArea.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";

const ADMIN_FIELDS = ["name", "city", "description", "isActive"] as const;
const ADMIN_SORT = ["name", "city", "createdAt"] as const;

type AreaDoc = { _id: unknown; name: string; city: string; description?: string; isActive: boolean; createdAt: Date; updatedAt: Date };

function toPublic(doc: AreaDoc) {
  return { id: String(doc._id), name: doc.name, city: doc.city, description: doc.description ?? "" };
}
function toAdmin(doc: AreaDoc, usageCount?: number) {
  return { id: String(doc._id), name: doc.name, city: doc.city, description: doc.description ?? "", isActive: Boolean(doc.isActive), ...(usageCount == null ? {} : { usageCount }), createdAt: doc.createdAt, updatedAt: doc.updatedAt };
}
function isDuplicateKey(err: unknown) { return !!err && typeof err === "object" && (err as { code?: number }).code === 11000; }

export function createAreasRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/service-areas", auth.requireAuth, async (_req, res, next) => {
    try {
      const items = await ServiceArea.find({ isActive: true }).sort({ name: 1, city: 1 }).lean();
      sendSuccess(res, items.map((d) => toPublic(d as unknown as AreaDoc)));
    } catch (err) { next(err); }
  });

  router.get("/api/admin/areas", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const sort = parseSort(req.query as Record<string, unknown>, ADMIN_SORT, "createdAt", "desc");
      const search = parseSearch((req.query as Record<string, unknown>).search);
      const isActive = parseBooleanQuery((req.query as Record<string, unknown>).isActive, "isActive");
      const filter: Record<string, unknown> = {};
      if (typeof isActive === "boolean") filter.isActive = isActive;
      if (search) { const rx = new RegExp(escapeRegex(search), "i"); filter.$or = [{ name: rx }, { city: rx }, { description: rx }]; }
      const [items, total] = await Promise.all([
        ServiceArea.find(filter).sort(sort).skip(skip).limit(limit).lean(),
        ServiceArea.countDocuments(filter),
      ]);
      sendSuccess(res, items.map((d) => toAdmin(d as unknown as AreaDoc)), 200, { page, limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / limit)) });
    } catch (err) { next(err); }
  });

  router.post("/api/admin/areas", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const data = createServiceAreaSchema.parse(pickAllowedFields(req.body, ADMIN_FIELDS));
      const doc = await ServiceArea.create(data);
      sendSuccess(res, toAdmin(doc.toObject() as unknown as AreaDoc), 201);
    } catch (err) { if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Service area already exists")); next(err); }
  });

  router.get("/api/admin/areas/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await ServiceArea.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Service area not found");
      const usageCount = await CollectionRequest.countDocuments({ "pickup.areaId": id });
      sendSuccess(res, toAdmin(doc as unknown as AreaDoc, usageCount));
    } catch (err) { next(err); }
  });

  router.patch("/api/admin/areas/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const body = pickAllowedFields(req.body, ADMIN_FIELDS); requireNonEmptyPatch(body);
      const data = updateServiceAreaSchema.parse(body);
      const doc = await ServiceArea.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true }).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Service area not found");
      sendSuccess(res, toAdmin(doc as unknown as AreaDoc));
    } catch (err) { if (isDuplicateKey(err)) return next(new AppError(409, "DUPLICATE_RESOURCE", "Service area already exists")); next(err); }
  });

  router.delete("/api/admin/areas/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const doc = await ServiceArea.findById(id).lean();
      if (!doc) return void sendError(res, 404, "NOT_FOUND", "Service area not found");
      const used = await CollectionRequest.exists({ "pickup.areaId": id });
      if (used) return next(new AppError(409, "AREA_IN_USE", "Service area is used by requests and cannot be deleted. Deactivate it instead."));
      await ServiceArea.deleteOne({ _id: id });
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
