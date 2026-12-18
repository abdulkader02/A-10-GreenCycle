import { Router } from "express";
import type { AppAuth } from "../../app.js";
import { sendSuccess } from "../../lib/errors.js";
import { getAdminDashboard, getCustomerDashboard, getOperatorDashboard } from "./dashboard.service.js";

export function createDashboardRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/customer/dashboard", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const data = await getCustomerDashboard(req.auth!.userId);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  router.get("/api/operator/dashboard", auth.requireAuth, auth.requireRole("operator"), async (req, res, next) => {
    try {
      const data = await getOperatorDashboard(req.auth!.userId);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  router.get("/api/admin/dashboard", auth.requireAuth, auth.requireRole("admin"), async (_req, res, next) => {
    try {
      const data = await getAdminDashboard();
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
