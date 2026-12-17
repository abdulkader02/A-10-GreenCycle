import { Router } from "express";
import { PAYMENT_STATUSES, REQUEST_STATUSES } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendSuccess } from "../../lib/errors.js";
import { parsePagination, parseSearch, parseSort } from "../../lib/request.js";
import {
  approveAdminRequest,
  cancelAdminRequest,
  cancelCustomerRequest,
  completeOperatorRequest,
  confirmOperatorFee,
  createRequestForCustomer,
  getAdminRequestById,
  getCustomerRequestById,
  getOperatorRequestById,
  listAdminRequests,
  listCustomerRequests,
  listOperatorRequests,
  parseBoundedSearch,
  reassignAdminRequest,
  recordOperatorCollection,
  recordOperatorRecycling,
  rejectAdminRequest,
  scheduleOperatorRequest,
} from "./requests.service.js";

const CUSTOMER_SORT_FIELDS = ["createdAt", "status", "pickup.preferredDate"] as const;
const ADMIN_SORT_FIELDS = ["createdAt", "pickup.preferredDate", "updatedAt", "requestNumber"] as const;

export interface RequestsRouterOptions {
  bdtToUsdRate?: number;
}

export function createRequestsRouter(auth: AppAuth, options?: RequestsRouterOptions): Router {
  const router = Router();

  router.post("/api/customer/requests", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const doc = await createRequestForCustomer({ customerId: req.auth!.userId, body: req.body });
      sendSuccess(res, doc, 201);
    } catch (err) { next(err); }
  });

  router.get("/api/customer/requests", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const { page, limit } = parsePagination(req.query as Record<string, unknown>);
      const search = parseSearch((req.query as Record<string, unknown>).search);
      const sort = parseSort(req.query as Record<string, unknown>, CUSTOMER_SORT_FIELDS, "createdAt", "desc");
      const statusRaw = (req.query as Record<string, unknown>).status;
      let status: string | undefined;
      if (statusRaw != null && statusRaw !== "") {
        status = String(statusRaw);
        if (!REQUEST_STATUSES.includes(status as (typeof REQUEST_STATUSES)[number])) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid status filter");
        }
      }
      const sortBy = Object.keys(sort)[0] ?? "createdAt";
      const sortOrder = sort[sortBy] === 1 ? "asc" : "desc";
      const result = await listCustomerRequests({ customerId: req.auth!.userId, page, limit, search, status, sortBy, sortOrder });
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) { next(err); }
  });

  router.get("/api/customer/requests/:id", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const doc = await getCustomerRequestById({ customerId: req.auth!.userId, requestId: String(req.params.id), bdtToUsdRate: options?.bdtToUsdRate });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/customer/requests/:id/cancel", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const doc = await cancelCustomerRequest({ customerId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  // Admin requests
  router.get("/api/admin/requests", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const q = req.query as Record<string, unknown>;
      const { page, limit } = parsePagination(q, 50);
      const search = parseBoundedSearch(q.search);
      const status = q.status == null || q.status === "" ? undefined : String(q.status);
      if (status && !REQUEST_STATUSES.includes(status as (typeof REQUEST_STATUSES)[number])) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid status filter");
      }
      const paymentStatus = q.paymentStatus == null || q.paymentStatus === "" ? undefined : String(q.paymentStatus);
      if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus as (typeof PAYMENT_STATUSES)[number])) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid paymentStatus filter");
      }
      const sort = parseSort(q, ADMIN_SORT_FIELDS, "createdAt", "desc");
      const sortBy = Object.keys(sort)[0] ?? "createdAt";
      const sortOrder = sort[sortBy] === 1 ? "asc" : "desc";
      const result = await listAdminRequests({ page, limit, search, status, paymentStatus, sortBy, sortOrder });
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) { next(err); }
  });

  router.get("/api/admin/requests/:id", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const doc = await getAdminRequestById(String(req.params.id));
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/admin/requests/:id/approve", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const doc = await approveAdminRequest({ adminId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/admin/requests/:id/reject", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const doc = await rejectAdminRequest({ adminId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/admin/requests/:id/reassign", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const doc = await reassignAdminRequest({ adminId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/admin/requests/:id/cancel", auth.requireAuth, auth.requireRole("admin"), async (req, res, next) => {
    try {
      const doc = await cancelAdminRequest({ adminId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  // Operator requests (assigned only)
  router.get("/api/operator/requests", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const q = req.query as Record<string, unknown>;
      const { page, limit } = parsePagination(q, 50);
      const search = parseBoundedSearch(q.search);
      const status = q.status == null || q.status === "" ? undefined : String(q.status);
      if (status && !REQUEST_STATUSES.includes(status as (typeof REQUEST_STATUSES)[number])) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid status filter");
      }
      const sort = parseSort(q, ADMIN_SORT_FIELDS, "createdAt", "desc");
      const sortBy = Object.keys(sort)[0] ?? "createdAt";
      const sortOrder = sort[sortBy] === 1 ? "asc" : "desc";
      const result = await listOperatorRequests({ operatorId: req.auth!.userId, page, limit, search, status, sortBy, sortOrder });
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) { next(err); }
  });

  router.get("/api/operator/requests/:id", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const doc = await getOperatorRequestById({ operatorId: req.auth!.userId, requestId: String(req.params.id) });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/operator/requests/:id/schedule", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const doc = await scheduleOperatorRequest({ operatorId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/operator/requests/:id/collection", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const doc = await recordOperatorCollection({ operatorId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/operator/requests/:id/confirm-fee", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const doc = await confirmOperatorFee({ operatorId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/operator/requests/:id/recycling", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const result = await recordOperatorRecycling({ operatorId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, result);
    } catch (err) { next(err); }
  });

  router.post("/api/operator/requests/:id/complete", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const doc = await completeOperatorRequest({ operatorId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  return router;
}
