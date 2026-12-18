import type { RequestStatus } from "@greencycle/shared";

export type MonthBucket = { month: string; count: number };

export type CustomerDashboardData = {
  cards: {
    totalRequests: number;
    pendingRequests: number;
    scheduledPickups: number;
    completedCollections: number;
    totalWasteCollectedKg: number;
    totalAmountPaidMinor: number;
  };
  recentRequests: Array<{
    _id: string;
    requestNumber: string;
    status: RequestStatus;
    paymentStatus: string;
    estimatedFeeMinor: number;
    finalFeeMinor?: number;
    createdAt: string;
    pickup?: { preferredDate?: string; areaName?: string };
  }>;
  statusOverview: Array<{ status: RequestStatus; count: number }>;
};

export type OperatorDashboardData = {
  cards: {
    totalAssignedRequests: number;
    newAssignedRequests: number;
    scheduledPickups: number;
    collectedRequests: number;
    completedRequests: number;
    totalCollectedWasteKg: number;
  };
  monthlyCollectionStats: Array<{
    month: string;
    assignedCount: number;
    collectedCount: number;
    collectedWeightKg: number;
  }>;
  wasteCategoryDistribution: Array<{
    categoryId: string;
    categoryName: string;
    weightKg: number;
    itemCount: number;
  }>;
};

export type AdminDashboardData = {
  cards: {
    totalCustomers: number;
    totalOperators: number;
    totalCollectionRequests: number;
    pendingRequests: number;
    scheduledPickups: number;
    completedRequests: number;
    totalWasteCollectedKg: number;
    totalRecycledWasteKg: number;
    totalRevenueMinor: number;
  };
  monthlyCollectionRequests: Array<{ month: string; count: number }>;
  monthlyRevenue: Array<{ month: string; amountMinor: number }>;
  wasteCategoryDistribution: Array<{
    categoryId: string;
    categoryName: string;
    weightKg: number;
    itemCount: number;
  }>;
  recycledVsNonRecycled: { recyclableWeightKg: number; nonRecyclableWeightKg: number };
  statusDistribution: Array<{ status: RequestStatus; count: number }>;
  monthlyWasteCollectionStats: Array<{
    month: string;
    requestCount: number;
    actualWeightKg: number;
    recyclableWeightKg: number;
    nonRecyclableWeightKg: number;
  }>;
  areaWiseStats: Array<{
    areaId: string;
    areaName: string;
    city: string;
    requestCount: number;
    actualWeightKg: number;
    paidRevenueMinor: number;
  }>;
  recyclingCenterPerformance: Array<{
    recyclingCenterId: string | null;
    recyclingCenterName: string;
    processedItemCount: number;
    recyclableWeightKg: number;
    nonRecyclableWeightKg: number;
    totalProcessedWeightKg: number;
  }>;
};
