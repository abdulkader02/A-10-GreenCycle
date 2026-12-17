import { Router } from "express";
import { REQUEST_STATUSES } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendSuccess } from "../../lib/errors.js";
import { parsePagination, parseSearch, parseSort } from "../../lib/request.js";
import { cancelCustomerRequest, createRequestForCustomer, getCustomerRequestById, listCustomerRequests } from "./requests.service.js";

const SORT_FIELDS = ["createdAt", "status", "pickup.preferredDate"] as const;

export function createRequestsRouter(auth: AppAuth): Router {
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
      const sort = parseSort(req.query as Record<string, unknown>, SORT_FIELDS, "createdAt", "desc");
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
      const doc = await getCustomerRequestById({ customerId: req.auth!.userId, requestId: String(req.params.id) });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/customer/requests/:id/cancel", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const doc = await cancelCustomerRequest({ customerId: req.auth!.userId, requestId: String(req.params.id), body: req.body });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  return router;
}
