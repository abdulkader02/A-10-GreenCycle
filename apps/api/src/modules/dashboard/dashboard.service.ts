import mongoose from "mongoose";
import { REQUEST_STATUSES, type RequestStatus } from "@greencycle/shared";
import { CollectionRequest } from "../../models/CollectionRequest.js";
import { Payment } from "../../models/Payment.js";
import type { AdminDashboardData, CustomerDashboardData, OperatorDashboardData } from "./dashboard.types.js";

const PENDING_REQUEST_STATUSES: RequestStatus[] = ["REQUESTED", "APPROVED"];
const COLLECTED_OR_AFTER: RequestStatus[] = ["COLLECTED", "AWAITING_PAYMENT", "PAID", "COMPLETED"];

function toObjectId(id: string) {
  return new mongoose.Types.ObjectId(id);
}

function monthKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function last12UtcMonths(): string[] {
  const now = new Date();
  const months: string[] = [];
  // 11 months back through current month = 12 months
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    months.push(monthKey(d));
  }
  return months;
}


function roundKg(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function safeNum(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

const PAID_WITH_PAID_AT_MATCH = {
  status: "PAID",
  paidAt: { $type: "date" },
} as const;

export async function getCustomerDashboard(customerId: string): Promise<CustomerDashboardData> {
  const cid = toObjectId(customerId);

  const [countsByStatus, wasteAgg, paidAgg, recent] = await Promise.all([
    CollectionRequest.aggregate<{ _id: RequestStatus; count: number }>([
      { $match: { customerId: cid } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate<{ _id: null; total: number }>([
      { $match: { customerId: cid, actualWeightKg: { $type: "number" } } },
      { $group: { _id: null, total: { $sum: "$actualWeightKg" } } },
    ]),
    Payment.aggregate<{ _id: null; total: number }>([
      { $match: { customerId: cid, ...PAID_WITH_PAID_AT_MATCH } },
      { $group: { _id: null, total: { $sum: "$bdtAmountMinor" } } },
    ]),
    CollectionRequest.find({ customerId: cid })
      .sort({ createdAt: -1 })
      .limit(5)
      .select("requestNumber status paymentStatus estimatedFeeMinor finalFeeMinor createdAt pickup.preferredDate pickup.areaName")
      .lean(),
  ]);

  const countMap = new Map<RequestStatus, number>();
  for (const row of countsByStatus) countMap.set(row._id, row.count);

  const totalRequests = [...countMap.values()].reduce((a, b) => a + b, 0);
  const pendingRequests = PENDING_REQUEST_STATUSES.reduce((a, s) => a + (countMap.get(s) ?? 0), 0);
  const scheduledPickups = countMap.get("SCHEDULED") ?? 0;
  const completedCollections = countMap.get("COMPLETED") ?? 0;
  const totalWasteCollectedKg = roundKg(safeNum(wasteAgg[0]?.total));
  const totalAmountPaidMinor = Math.round(safeNum(paidAgg[0]?.total));

  const statusOverview = REQUEST_STATUSES.map((status) => ({
    status,
    count: countMap.get(status) ?? 0,
  }));

  return {
    cards: {
      totalRequests,
      pendingRequests,
      scheduledPickups,
      completedCollections,
      totalWasteCollectedKg,
      totalAmountPaidMinor,
    },
    recentRequests: recent.map((r) => ({
      _id: String(r._id),
      requestNumber: r.requestNumber,
      status: r.status,
      paymentStatus: r.paymentStatus,
      estimatedFeeMinor: r.estimatedFeeMinor,
      finalFeeMinor: r.finalFeeMinor,
      createdAt: (r.createdAt as Date).toISOString(),
      pickup: r.pickup
        ? {
            preferredDate: (r.pickup as { preferredDate?: Date }).preferredDate
              ? new Date((r.pickup as { preferredDate?: Date }).preferredDate as Date).toISOString().slice(0, 10)
              : undefined,
            areaName: (r.pickup as { areaName?: string }).areaName,
          }
        : undefined,
    })),
    statusOverview,
  };
}

export async function getOperatorDashboard(operatorId: string): Promise<OperatorDashboardData> {
  const oid = toObjectId(operatorId);
  const months = last12UtcMonths();
  const rangeStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 11, 1));

  const [countsByStatus, wasteAgg, monthlyAssigned, monthlyCollected, categoryAgg] = await Promise.all([
    CollectionRequest.aggregate<{ _id: RequestStatus; count: number }>([
      { $match: { operatorId: oid } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate<{ _id: null; total: number }>([
      { $match: { operatorId: oid, actualWeightKg: { $type: "number" } } },
      { $group: { _id: null, total: { $sum: "$actualWeightKg" } } },
    ]),
    CollectionRequest.aggregate<{ _id: string; count: number }>([
      { $match: { operatorId: oid, createdAt: { $gte: rangeStart } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" } }, count: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate<{ _id: string; count: number; weight: number }>([
      { $match: { operatorId: oid, "collection.collectedAt": { $type: "date", $gte: rangeStart } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$collection.collectedAt", timezone: "UTC" } }, count: { $sum: 1 }, weight: { $sum: { $ifNull: ["$actualWeightKg", 0] } } } },
    ]),
    CollectionRequest.aggregate<{ _id: { categoryId: unknown; categoryName: string }; weightKg: number; itemCount: number }>([
      { $match: { operatorId: oid, "items.actualWeightKg": { $type: "number" } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeightKg": { $type: "number" } } },
      { $group: { _id: { categoryId: "$items.categoryId", categoryName: "$items.categoryName" }, weightKg: { $sum: "$items.actualWeightKg" }, itemCount: { $sum: 1 } } },
      { $sort: { weightKg: -1 } },
    ]),
  ]);

  const countMap = new Map<RequestStatus, number>();
  for (const row of countsByStatus) countMap.set(row._id, row.count);

  const totalAssignedRequests = [...countMap.values()].reduce((a, b) => a + b, 0);
  const newAssignedRequests = countMap.get("APPROVED") ?? 0;
  const scheduledPickups = countMap.get("SCHEDULED") ?? 0;
  const collectedRequests = COLLECTED_OR_AFTER.reduce((a, s) => a + (countMap.get(s) ?? 0), 0);
  const completedRequests = countMap.get("COMPLETED") ?? 0;
  const totalCollectedWasteKg = roundKg(safeNum(wasteAgg[0]?.total));

  const assignedMap = new Map(monthlyAssigned.map((r) => [r._id, r.count]));
  const collectedMap = new Map(monthlyCollected.map((r) => [r._id, r]));
  const monthlyCollectionStats = months.map((month) => ({
    month,
    assignedCount: assignedMap.get(month) ?? 0,
    collectedCount: collectedMap.get(month)?.count ?? 0,
    collectedWeightKg: roundKg(safeNum(collectedMap.get(month)?.weight)),
  }));

  return {
    cards: {
      totalAssignedRequests,
      newAssignedRequests,
      scheduledPickups,
      collectedRequests,
      completedRequests,
      totalCollectedWasteKg,
    },
    monthlyCollectionStats,
    wasteCategoryDistribution: categoryAgg.map((r) => ({
      categoryId: String(r._id.categoryId),
      categoryName: r._id.categoryName || "Unknown",
      weightKg: roundKg(safeNum(r.weightKg)),
      itemCount: r.itemCount,
    })),
  };
}

export async function getAdminDashboard(): Promise<AdminDashboardData> {
  const months = last12UtcMonths();
  const rangeStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 11, 1));
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database connection is not available");

  const usersCol = db.collection("user");

  const [
    totalCustomers,
    totalOperators,
    countsByStatus,
    wasteAgg,
    recycledAgg,
    revenueAgg,
    monthlyRequests,
    monthlyRevenue,
    categoryAgg,
    recycledVsNon,
    monthlyWaste,
    areaAgg,
    centerAgg,
  ] = await Promise.all([
    usersCol.countDocuments({ role: "customer" }),
    usersCol.countDocuments({ role: "operator" }),
    CollectionRequest.aggregate<{ _id: RequestStatus; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    CollectionRequest.aggregate<{ _id: null; total: number }>([
      { $match: { actualWeightKg: { $type: "number" } } },
      { $group: { _id: null, total: { $sum: "$actualWeightKg" } } },
    ]),
    CollectionRequest.aggregate<{ _id: null; total: number }>([
      { $unwind: "$items" },
      { $match: { "items.recycling.status": "PROCESSED", "items.recycling.recyclableWeightKg": { $type: "number" } } },
      { $group: { _id: null, total: { $sum: "$items.recycling.recyclableWeightKg" } } },
    ]),
    Payment.aggregate<{ _id: null; total: number }>([
      { $match: { ...PAID_WITH_PAID_AT_MATCH } },
      { $group: { _id: null, total: { $sum: "$bdtAmountMinor" } } },
    ]),
    CollectionRequest.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: rangeStart } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" } }, count: { $sum: 1 } } },
    ]),
    Payment.aggregate<{ _id: string; amountMinor: number }>([
      { $match: { ...PAID_WITH_PAID_AT_MATCH, paidAt: { $type: "date", $gte: rangeStart } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "UTC" } }, amountMinor: { $sum: "$bdtAmountMinor" } } },
    ]),
    CollectionRequest.aggregate<{ _id: { categoryId: unknown; categoryName: string }; weightKg: number; itemCount: number }>([
      { $match: { "items.actualWeightKg": { $type: "number" } } },
      { $unwind: "$items" },
      { $match: { "items.actualWeightKg": { $type: "number" } } },
      { $group: { _id: { categoryId: "$items.categoryId", categoryName: "$items.categoryName" }, weightKg: { $sum: "$items.actualWeightKg" }, itemCount: { $sum: 1 } } },
      { $sort: { weightKg: -1 } },
    ]),
    CollectionRequest.aggregate<{ _id: null; recyclableWeightKg: number; nonRecyclableWeightKg: number }>([
      { $unwind: "$items" },
      { $match: { "items.recycling.status": "PROCESSED" } },
      { $group: { _id: null, recyclableWeightKg: { $sum: { $ifNull: ["$items.recycling.recyclableWeightKg", 0] } }, nonRecyclableWeightKg: { $sum: { $ifNull: ["$items.recycling.nonRecyclableWeightKg", 0] } } } },
    ]),
    CollectionRequest.aggregate<{ _id: string; requestCount: number; actualWeightKg: number; recyclableWeightKg: number; nonRecyclableWeightKg: number }>([
      { $match: { "collection.collectedAt": { $type: "date", $gte: rangeStart } } },
      {
        $project: {
          collectedMonth: { $dateToString: { format: "%Y-%m", date: "$collection.collectedAt", timezone: "UTC" } },
          actualWeightKg: { $ifNull: ["$actualWeightKg", 0] },
          recyclableWeightKg: { $ifNull: ["$recyclingTotals.recyclableWeightKg", 0] },
          nonRecyclableWeightKg: { $ifNull: ["$recyclingTotals.nonRecyclableWeightKg", 0] },
        },
      },
      { $group: { _id: "$collectedMonth", requestCount: { $sum: 1 }, actualWeightKg: { $sum: "$actualWeightKg" }, recyclableWeightKg: { $sum: "$recyclableWeightKg" }, nonRecyclableWeightKg: { $sum: "$nonRecyclableWeightKg" } } },
    ]),
    CollectionRequest.aggregate<{ _id: { areaId: unknown; areaName: string; city: string }; requestCount: number; actualWeightKg: number; paidRevenueMinor: number }>([
      {
        $lookup: {
          from: "payments",
          let: { reqId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$requestId", "$reqId"] }, status: "PAID", paidAt: { $type: "date" } } },
            { $project: { bdtAmountMinor: 1 } },
          ],
          as: "paidPayments",
        },
      },
      {
        $addFields: {
          paidRevenueMinor: {
            $ifNull: [{ $sum: "$paidPayments.bdtAmountMinor" }, 0],
          },
        },
      },
      {
        $group: {
          _id: { areaId: "$pickup.areaId", areaName: "$pickup.areaName", city: "$pickup.city" },
          requestCount: { $sum: 1 },
          actualWeightKg: { $sum: { $ifNull: ["$actualWeightKg", 0] } },
          paidRevenueMinor: { $sum: "$paidRevenueMinor" },
        },
      },
      { $sort: { requestCount: -1 } },
    ]),
    CollectionRequest.aggregate<{ _id: { recyclingCenterId: unknown; recyclingCenterName: string | null }; processedItemCount: number; recyclableWeightKg: number; nonRecyclableWeightKg: number }>([
      { $unwind: "$items" },
      { $match: { "items.recycling.status": "PROCESSED" } },
      {
        $group: {
          _id: { recyclingCenterId: "$items.recycling.recyclingCenterId", recyclingCenterName: "$items.recycling.recyclingCenterName" },
          processedItemCount: { $sum: 1 },
          recyclableWeightKg: { $sum: { $ifNull: ["$items.recycling.recyclableWeightKg", 0] } },
          nonRecyclableWeightKg: { $sum: { $ifNull: ["$items.recycling.nonRecyclableWeightKg", 0] } },
        },
      },
      { $sort: { processedItemCount: -1 } },
    ]),
  ]);

  const countMap = new Map<RequestStatus, number>();
  for (const row of countsByStatus) countMap.set(row._id, row.count);
  const totalCollectionRequests = [...countMap.values()].reduce((a, b) => a + b, 0);

  const reqMonthMap = new Map(monthlyRequests.map((r) => [r._id, r.count]));
  const revMonthMap = new Map(monthlyRevenue.map((r) => [r._id, r.amountMinor]));
  const wasteMonthMap = new Map(monthlyWaste.map((r) => [r._id, r]));

  return {
    cards: {
      totalCustomers,
      totalOperators,
      totalCollectionRequests,
      pendingRequests: PENDING_REQUEST_STATUSES.reduce((a, s) => a + (countMap.get(s) ?? 0), 0),
      scheduledPickups: countMap.get("SCHEDULED") ?? 0,
      completedRequests: countMap.get("COMPLETED") ?? 0,
      totalWasteCollectedKg: roundKg(safeNum(wasteAgg[0]?.total)),
      totalRecycledWasteKg: roundKg(safeNum(recycledAgg[0]?.total)),
      totalRevenueMinor: Math.round(safeNum(revenueAgg[0]?.total)),
    },
    monthlyCollectionRequests: months.map((month) => ({ month, count: reqMonthMap.get(month) ?? 0 })),
    monthlyRevenue: months.map((month) => ({ month, amountMinor: Math.round(safeNum(revMonthMap.get(month))) })),
    wasteCategoryDistribution: categoryAgg.map((r) => ({
      categoryId: String(r._id.categoryId),
      categoryName: r._id.categoryName || "Unknown",
      weightKg: roundKg(safeNum(r.weightKg)),
      itemCount: r.itemCount,
    })),
    recycledVsNonRecycled: {
      recyclableWeightKg: roundKg(safeNum(recycledVsNon[0]?.recyclableWeightKg)),
      nonRecyclableWeightKg: roundKg(safeNum(recycledVsNon[0]?.nonRecyclableWeightKg)),
    },
    statusDistribution: REQUEST_STATUSES.map((status) => ({ status, count: countMap.get(status) ?? 0 })),
    monthlyWasteCollectionStats: months.map((month) => {
      const r = wasteMonthMap.get(month);
      return {
        month,
        requestCount: r?.requestCount ?? 0,
        actualWeightKg: roundKg(safeNum(r?.actualWeightKg)),
        recyclableWeightKg: roundKg(safeNum(r?.recyclableWeightKg)),
        nonRecyclableWeightKg: roundKg(safeNum(r?.nonRecyclableWeightKg)),
      };
    }),
    areaWiseStats: areaAgg.map((r) => ({
      areaId: String(r._id.areaId),
      areaName: r._id.areaName || "Unknown",
      city: r._id.city || "",
      requestCount: r.requestCount,
      actualWeightKg: roundKg(safeNum(r.actualWeightKg)),
      paidRevenueMinor: Math.round(safeNum(r.paidRevenueMinor)),
    })),
    recyclingCenterPerformance: centerAgg.map((r) => ({
      recyclingCenterId: r._id.recyclingCenterId ? String(r._id.recyclingCenterId) : null,
      recyclingCenterName: r._id.recyclingCenterName || "Unassigned",
      processedItemCount: r.processedItemCount,
      recyclableWeightKg: roundKg(safeNum(r.recyclableWeightKg)),
      nonRecyclableWeightKg: roundKg(safeNum(r.nonRecyclableWeightKg)),
      totalProcessedWeightKg: roundKg(safeNum(r.recyclableWeightKg) + safeNum(r.nonRecyclableWeightKg)),
    })),
  };
}
