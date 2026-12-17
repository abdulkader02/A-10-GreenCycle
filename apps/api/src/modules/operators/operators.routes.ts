import { Router } from "express";
import mongoose from "mongoose";
import type { AppAuth } from "../../app.js";
import { sendError, sendSuccess } from "../../lib/errors.js";
import { escapeRegex, parseObjectId, parsePagination, parseSearch, parseSort, parseBooleanQuery } from "../../lib/request.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";
import { Payment } from "../../models/Payment.js";

const SORT_FIELDS = ["createdAt", "name", "email"] as const;

type UserDoc = {
  _id: mongoose.Types.ObjectId;
  name?: string;
  email?: string;
  phone?: string | null;
  image?: string | null;
  role?: string;
  banned?: boolean | null;
  banExpires?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

function toOperator(dto: UserDoc) {
  return {
    id: String(dto._id),
    name: dto.name ?? "",
    email: dto.email ?? "",
    phone: dto.phone ?? null,
    image: dto.image ?? null,
    role: "operator" as const,
    banned: Boolean(dto.banned),
    banExpires: dto.banExpires ?? null,
    createdAt: dto.createdAt ?? null,
    updatedAt: dto.updatedAt ?? null,
  };
}

async function getStats(operatorIds: mongoose.Types.ObjectId[]) {
  if (operatorIds.length === 0) return new Map<string, { assignedTotal: number; activeAssigned: number; completedAssigned: number }>();
  const rows = await CollectionRequest.aggregate<{
    _id: mongoose.Types.ObjectId;
    assignedTotal: number;
    activeAssigned: number;
    completedAssigned: number;
  }>([
    { $match: { operatorId: { $in: operatorIds } } },
    {
      $group: {
        _id: "$operatorId",
        assignedTotal: { $sum: 1 },
        activeAssigned: { $sum: { $cond: [{ $in: ["$status", ["APPROVED", "SCHEDULED", "COLLECTED", "AWAITING_PAYMENT", "PAID"]] }, 1, 0] } },
        completedAssigned: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), { assignedTotal: r.assignedTotal, activeAssigned: r.activeAssigned, completedAssigned: r.completedAssigned }]));
}

export function createOperatorsRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/admin/operators", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const sort = parseSort(req.query as Record<string, unknown>, SORT_FIELDS, "createdAt", "desc");
      const search = parseSearch((req.query as Record<string, unknown>).search);
      const banned = parseBooleanQuery((req.query as Record<string, unknown>).banned, "banned");
      const filter: Record<string, unknown> = { role: "operator" };
      if (typeof banned === "boolean") filter.banned = banned;
      if (search) {
        const rx = new RegExp(escapeRegex(search), "i");
        filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
      }
      const users = mongoose.connection.collection<UserDoc>("user");
      const [items, total] = await Promise.all([
        users.find(filter, { projection: { name: 1, email: 1, phone: 1, image: 1, role: 1, banned: 1, banExpires: 1, createdAt: 1, updatedAt: 1 } }).sort(sort).skip(skip).limit(limit).toArray(),
        users.countDocuments(filter),
      ]);
      const stats = await getStats(items.map((i) => i._id));
      const data = items.map((item) => ({
        ...toOperator(item),
        stats: stats.get(String(item._id)) ?? { assignedTotal: 0, activeAssigned: 0, completedAssigned: 0 },
      }));
      sendSuccess(res, data, 200, { page, limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / limit)) });
    } catch (err) { next(err); }
  });

  router.get("/api/admin/operators/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const users = mongoose.connection.collection<UserDoc>("user");
      const user = await users.findOne({ _id: id, role: "operator" }, { projection: { name: 1, email: 1, phone: 1, image: 1, role: 1, banned: 1, banExpires: 1, createdAt: 1, updatedAt: 1 } });
      if (!user) return void sendError(res, 404, "NOT_FOUND", "Operator not found");
      const stats = await getStats([id]);
      sendSuccess(res, { ...toOperator(user), stats: stats.get(String(id)) ?? { assignedTotal: 0, activeAssigned: 0, completedAssigned: 0 } });
    } catch (err) { next(err); }
  });

  router.get("/api/admin/operators/:id/requests", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const users = mongoose.connection.collection<UserDoc>("user");
      const exists = await users.findOne({ _id: id, role: "operator" }, { projection: { _id: 1 } });
      if (!exists) return void sendError(res, 404, "NOT_FOUND", "Operator not found");
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const filter = { operatorId: id };
      const [items, total] = await Promise.all([
        CollectionRequest.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .select({ requestNumber: 1, status: 1, paymentStatus: 1, "customer.name": 1, "customer.phone": 1, "pickup.areaName": 1, "pickup.address": 1, "pickup.preferredDate": 1, createdAt: 1, finalFeeMinor: 1 })
          .lean(),
        CollectionRequest.countDocuments(filter),
      ]);
      const data = items.map((r) => {
        const row = r as unknown as {
          _id: mongoose.Types.ObjectId;
          requestNumber: string;
          status: string;
          paymentStatus?: string;
          customer?: { name?: string; phone?: string };
          pickup?: { areaName?: string; address?: string; preferredDate?: string };
          finalFeeMinor?: number;
          createdAt?: Date;
        };
        return {
          id: String(row._id),
          requestNumber: row.requestNumber,
          status: row.status,
          paymentStatus: row.paymentStatus ?? "UNPAID",
          customerName: row.customer?.name ?? "",
          customerPhone: row.customer?.phone ?? "",
          areaName: row.pickup?.areaName ?? "",
          address: row.pickup?.address ?? "",
          preferredDate: row.pickup?.preferredDate ?? null,
          finalFeeMinor: row.finalFeeMinor ?? 0,
          createdAt: row.createdAt ?? null,
        };
      });
      sendSuccess(res, data, 200, { page, limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / limit)) });
    } catch (err) { next(err); }
  });

  router.get("/api/admin/operators/:id/usage", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id);
      const users = mongoose.connection.collection<UserDoc>("user");
      const exists = await users.findOne({ _id: id, role: "operator" }, { projection: { _id: 1 } });
      if (!exists) return void sendError(res, 404, "NOT_FOUND", "Operator not found");

      const assignedRequestCount = await CollectionRequest.countDocuments({ operatorId: id });
      // "Used" also includes any payment record in any status for operator-assigned requests.
      const assignedRequestIds = assignedRequestCount > 0
        ? (await CollectionRequest.find({ operatorId: id }).select({ _id: 1 }).lean()).map((r) => r._id)
        : [];
      const paymentCount = assignedRequestIds.length > 0
        ? await Payment.countDocuments({ requestId: { $in: assignedRequestIds } })
        : 0;

      const used = assignedRequestCount > 0 || paymentCount > 0;
      // Source-of-truth usage check for delete guard. Caller (Next.js admin action) checks immediately before delete.
      // RACE WINDOW: request/payment may be created between check and delete; Stage 9/10 must not assume this is closed.
      sendSuccess(res, { used, assignedRequestCount, paymentCount });
    } catch (err) { next(err); }
  });

  return router;
}
