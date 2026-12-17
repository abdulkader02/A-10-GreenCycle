import express, { Router } from "express";
import type { AppAuth } from "../../app.js";
import { sendSuccess } from "../../lib/errors.js";
import { parsePagination } from "../../lib/request.js";
import {
  createCheckoutSession,
  getCustomerPaymentById,
  handleStripeWebhook,
  listCustomerPayments,
  verifyCheckoutSession,
  type PaymentsConfig,
} from "./payments.service.js";

export function createPaymentsWebhookRouter(cfg: PaymentsConfig): Router {
  const router = Router();

  // Raw body required for Stripe signature verification. Mounted before express.json().
  router.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    async (req, res, next) => {
      try {
        const signature = req.header("stripe-signature");
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {}));
        const result = await handleStripeWebhook({ rawBody, signature, cfg });
        // Stripe expects 2xx quickly.
        res.status(200).json({ received: result.received, duplicate: result.duplicate });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createPaymentsRouter(auth: AppAuth, cfg: PaymentsConfig): Router {
  const router = Router();

  router.post("/api/payments/checkout", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const result = await createCheckoutSession({ customerId: req.auth!.userId, body: req.body, cfg });
      sendSuccess(res, result, result.reused ? 200 : 201);
    } catch (err) { next(err); }
  });

  router.post("/api/payments/verify", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const result = await verifyCheckoutSession({ customerId: req.auth!.userId, body: req.body, cfg });
      sendSuccess(res, result);
    } catch (err) { next(err); }
  });

  router.get("/api/customer/payments", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const { page, limit } = parsePagination(req.query as Record<string, unknown>);
      const result = await listCustomerPayments({ customerId: req.auth!.userId, page, limit });
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) { next(err); }
  });

  router.get("/api/customer/payments/:id", auth.requireAuth, auth.requireRole("customer"), async (req, res, next) => {
    try {
      const doc = await getCustomerPaymentById({ customerId: req.auth!.userId, paymentId: String(req.params.id) });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  return router;
}
