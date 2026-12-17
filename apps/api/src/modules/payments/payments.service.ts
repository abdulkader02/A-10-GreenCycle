import mongoose from "mongoose";
import type Stripe from "stripe";
import { OBJECT_ID_REGEX } from "@greencycle/shared";
import { AppError } from "../../lib/errors.js";
import { CollectionRequest } from "../../models/CollectionRequest.js";
import { Payment } from "../../models/Payment.js";
import { StripeWebhookEvent } from "../../models/StripeWebhookEvent.js";
import { Notification } from "../../models/Notification.js";

export interface PaymentsConfig {
  stripe: Stripe;
  webhookSecret: string;
  currency: "usd";
  bdtToUsdRate: number;
  webOrigin: string;
}

export const USD_MIN_CENTS = 50;
export const USD_MAX_CENTS = 99_999_999;

export function convertBdtMinorToUsdCents(bdtAmountMinor: number, bdtToUsdRate: number): number {
  return Math.round(bdtAmountMinor * bdtToUsdRate);
}

export function buildPaymentQuote(bdtAmountMinor: number, bdtToUsdRate: number) {
  return {
    bdtAmountMinor,
    rate: bdtToUsdRate,
    usdAmountMinor: convertBdtMinorToUsdCents(bdtAmountMinor, bdtToUsdRate),
    currency: "usd" as const,
  };
}

function oid(value: string, field: string) {
  if (!OBJECT_ID_REGEX.test(value)) throw new AppError(400, "VALIDATION_ERROR", `Invalid ${field}`);
  return new mongoose.Types.ObjectId(value);
}
function assertObjectBody(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "VALIDATION_ERROR", "Request body must be an object");
  return body as Record<string, unknown>;
}

async function notifyBestEffort(doc: { recipientId: mongoose.Types.ObjectId; type: "PAYMENT_COMPLETED"; title: string; message: string; requestId?: mongoose.Types.ObjectId | null }) {
  try { await Notification.insertMany([{ ...doc, isRead: false, readAt: null }]); } catch (err) { console.error("notification insert failed", err); }
}

export async function listCustomerPayments(input: { customerId: string; page: number; limit: number }) {
  const customerId = oid(input.customerId, "customerId");
  const filter = { customerId };
  const skip = (input.page - 1) * input.limit;
  const [items, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean(),
    Payment.countDocuments(filter),
  ]);
  return { items, meta: { page: input.page, limit: input.limit, total, totalPages: total === 0 ? 0 : Math.max(1, Math.ceil(total / input.limit)) } };
}

export async function getCustomerPaymentById(input: { customerId: string; paymentId: string }) {
  const customerId = oid(input.customerId, "customerId");
  const paymentId = oid(input.paymentId, "id");
  const doc = await Payment.findOne({ _id: paymentId, customerId }).lean();
  if (!doc) throw new AppError(404, "NOT_FOUND", "Payment not found");
  return doc;
}

function getSessionRequestId(session: Stripe.Checkout.Session): string | null {
  const md = session.metadata ?? {};
  return (typeof md.requestId === "string" && md.requestId) ? md.requestId : (typeof session.client_reference_id === "string" ? session.client_reference_id : null);
}

async function retrieveSession(cfg: PaymentsConfig, sessionId: string) {
  try {
    return await cfg.stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    throw new AppError(502, "UPSTREAM_ERROR", "Failed to retrieve Stripe checkout session");
  }
}

async function retrievePaymentIntent(cfg: PaymentsConfig, paymentIntentId: string) {
  try {
    return await cfg.stripe.paymentIntents.retrieve(paymentIntentId);
  } catch {
    throw new AppError(502, "UPSTREAM_ERROR", "Failed to retrieve Stripe payment intent");
  }
}

export async function createCheckoutSession(input: { customerId: string; body: unknown; cfg: PaymentsConfig }) {
  const body = assertObjectBody(input.body);
  const keys = Object.keys(body);
  for (const k of keys) if (k !== "requestId") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const reqOid = oid(requestId, "requestId");
  const customerOid = oid(input.customerId, "customerId");

  const req = await CollectionRequest.findById(reqOid).lean();
  if (!req) throw new AppError(404, "NOT_FOUND", "Request not found");
  if (String(req.customerId) !== input.customerId) throw new AppError(403, "FORBIDDEN", "You do not have access to this request");
  if (req.status !== "AWAITING_PAYMENT") throw new AppError(409, "INVALID_STATE", "Request is not awaiting payment");
  if (typeof req.finalFeeMinor !== "number" || req.finalFeeMinor <= 0) throw new AppError(409, "INVALID_STATE", "Final fee is not set");

  const existingPaid = await Payment.findOne({ requestId: reqOid, status: "PAID" }).lean();
  if (existingPaid) throw new AppError(409, "ALREADY_PAID", "Payment already completed");

  // Compute from request BDT final fee + fixed config rate (never from client).
  const quote = buildPaymentQuote(req.finalFeeMinor, input.cfg.bdtToUsdRate);
  if (quote.usdAmountMinor < USD_MIN_CENTS) {
    throw new AppError(422, "AMOUNT_BELOW_MINIMUM", "Converted USD amount is below Stripe minimum");
  }
  if (quote.usdAmountMinor > USD_MAX_CENTS) {
    throw new AppError(422, "AMOUNT_ABOVE_MAXIMUM", "Converted USD amount exceeds maximum allowed");
  }

  const existingPending = await Payment.findOne({ requestId: reqOid, status: "PENDING" }).lean();
  if (existingPending) {
    const session = await retrieveSession(input.cfg, existingPending.stripeCheckoutSessionId);
    const sessionRequestId = getSessionRequestId(session);
    const amountMatches = session.amount_total === existingPending.usdAmountMinor;
    const currencyMatches = String(session.currency ?? "").toLowerCase() === existingPending.currency;
    const requestMatches = sessionRequestId === String(req._id);
    const savedMatches = existingPending.usdAmountMinor === quote.usdAmountMinor && existingPending.currency === input.cfg.currency && existingPending.bdtAmountMinor === req.finalFeeMinor;
    const isOpen = session.status === "open";

    // Reuse session only when requestId, usdAmountMinor, and currency match the saved values and session is open.
    if (isOpen && amountMatches && currencyMatches && requestMatches && savedMatches) {
      await CollectionRequest.updateOne({ _id: reqOid, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } }, { $set: { paymentStatus: "PENDING" } });
      return { checkoutUrl: session.url, sessionId: session.id, reused: true };
    }

    // If session is open but cannot be reused (mismatch/superseded), expire it before marking payment FAILED.
    if (isOpen) {
      try {
        await input.cfg.stripe.checkout.sessions.expire(existingPending.stripeCheckoutSessionId);
      } catch {
        // If expiry fails, keep the payment PENDING and return an error.
        throw new AppError(502, "UPSTREAM_ERROR", "Failed to expire existing Stripe checkout session");
      }
      await Payment.updateOne({ _id: existingPending._id, status: "PENDING" }, { $set: { status: "FAILED", failureReason: "expired_superseded" } });
      await CollectionRequest.updateOne({ _id: reqOid, status: "AWAITING_PAYMENT", paymentStatus: "PENDING" }, { $set: { paymentStatus: "FAILED" } });
      // fall through to create a new session
    } else {
      // Session is not open (expired/complete/etc). A declined card must not close an open session; this is already not open.
      const reason = session.status === "expired" ? "expired" : "session_not_open";
      await Payment.updateOne({ _id: existingPending._id, status: "PENDING" }, { $set: { status: "FAILED", failureReason: reason } });
      await CollectionRequest.updateOne({ _id: reqOid, status: "AWAITING_PAYMENT", paymentStatus: "PENDING" }, { $set: { paymentStatus: "FAILED" } });
    }
  }

  // Create new checkout session. Amount comes only from saved USD cents derived from finalFeeMinor+fixed rate.
  const requestNumber = req.requestNumber;
  let session: Stripe.Checkout.Session;
  try {
    session = await input.cfg.stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(req._id),
      line_items: [{
        price_data: {
          currency: input.cfg.currency,
          product_data: { name: `GreenCycle collection ${requestNumber}` },
          unit_amount: quote.usdAmountMinor,
        },
        quantity: 1,
      }],
      metadata: { requestId: String(req._id), requestNumber },
      payment_intent_data: { metadata: { requestId: String(req._id), requestNumber } },
      success_url: `${input.cfg.webOrigin}/dashboard/requests/${String(req._id)}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${input.cfg.webOrigin}/dashboard/requests/${String(req._id)}?payment=cancelled&session_id={CHECKOUT_SESSION_ID}`,
    });
  } catch {
    throw new AppError(502, "UPSTREAM_ERROR", "Failed to create Stripe checkout session");
  }

  try {
    await Payment.create({
      requestId: reqOid,
      requestNumber,
      customerId: customerOid,
      bdtAmountMinor: req.finalFeeMinor,
      usdAmountMinor: quote.usdAmountMinor,
      exchangeRateBdtToUsd: input.cfg.bdtToUsdRate,
      currency: input.cfg.currency,
      gateway: "stripe",
      status: "PENDING",
      stripeCheckoutSessionId: session.id,
      paymentMethod: "stripe_checkout",
    });
  } catch (err) {
    // If a unique race happened, surface a safe error.
    const e = err as { code?: number };
    if (e?.code === 11000) throw new AppError(409, "INVALID_STATE", "A payment attempt already exists for this request");
    throw err;
  }

  await CollectionRequest.updateOne(
    { _id: reqOid, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } },
    { $set: { paymentStatus: "PENDING" } },
  );

  return { checkoutUrl: session.url, sessionId: session.id, reused: false };
}

async function markRequestPaidIfNeeded(requestId: mongoose.Types.ObjectId, paidAt: Date) {
  const updated = await CollectionRequest.findOneAndUpdate(
    { _id: requestId, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } },
    { $set: { status: "PAID", paymentStatus: "PAID", paidAt }, $push: { statusHistory: { status: "PAID", at: paidAt, byRole: "system", note: "Payment verified" } } },
    { new: true },
  ).lean();
  return updated;
}

async function reconcileSuccess(cfg: PaymentsConfig, session: Stripe.Checkout.Session) {
  const sessionRequestId = getSessionRequestId(session);
  if (!sessionRequestId || !OBJECT_ID_REGEX.test(sessionRequestId)) throw new AppError(409, "PAYMENT_MISMATCH", "Payment metadata mismatch");
  const requestId = new mongoose.Types.ObjectId(sessionRequestId);
  const request = await CollectionRequest.findById(requestId).lean();
  if (!request) throw new AppError(404, "NOT_FOUND", "Request not found");

  const payment = await Payment.findOne({ stripeCheckoutSessionId: session.id }).lean();
  if (!payment) throw new AppError(404, "NOT_FOUND", "Payment record not found");
  if (String(payment.requestId) !== String(request._id)) throw new AppError(409, "PAYMENT_MISMATCH", "Payment request mismatch");

  // Compare Stripe amounts/currency to saved usdAmountMinor only (never recompute from current config).
  if (String(session.currency ?? "").toLowerCase() !== payment.currency) throw new AppError(409, "PAYMENT_MISMATCH", "Payment currency mismatch");
  if (session.amount_total !== payment.usdAmountMinor) throw new AppError(409, "PAYMENT_MISMATCH", "Payment amount mismatch");

  // If already paid, idempotent success.
  if (payment.status === "PAID") {
    if (request.status !== "PAID") await markRequestPaidIfNeeded(requestId, payment.paidAt ?? new Date());
    return { requestId: String(request._id), requestStatus: "PAID", paymentStatus: "PAID" as const, paymentId: String(payment._id) };
  }

  // Never ignore a verified success.
  let paymentIntentId: string | undefined;
  if (typeof session.payment_intent === "string") paymentIntentId = session.payment_intent;
  else if (session.payment_intent && typeof session.payment_intent === "object" && "id" in session.payment_intent) paymentIntentId = String((session.payment_intent as { id: string }).id);

  let paymentMethod = payment.paymentMethod ?? "stripe_checkout";
  if (paymentIntentId) {
    const pi = await retrievePaymentIntent(cfg, paymentIntentId);
    if (pi.status !== "succeeded") throw new AppError(409, "PAYMENT_MISMATCH", "Payment intent not succeeded");
    if (pi.amount_received !== payment.usdAmountMinor) throw new AppError(409, "PAYMENT_MISMATCH", "Payment intent amount mismatch");
    if (String(pi.currency ?? "").toLowerCase() !== payment.currency) throw new AppError(409, "PAYMENT_MISMATCH", "Payment intent currency mismatch");
    if (pi.metadata?.requestId && pi.metadata.requestId !== String(request._id)) throw new AppError(409, "PAYMENT_MISMATCH", "Payment intent metadata mismatch");
    paymentMethod = typeof pi.payment_method === "string" ? pi.payment_method : paymentMethod;
  }

  // Ensure no other PAID record exists for request (unique index also protects).
  const otherPaid = await Payment.findOne({ requestId, status: "PAID", _id: { $ne: payment._id } }).lean();
  if (otherPaid) throw new AppError(409, "ALREADY_PAID", "A paid payment already exists for this request");

  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $ne: "PAID" } },
    { $set: { status: "PAID", paidAt: new Date(), ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}), paymentMethod, failureReason: undefined } },
    { new: true },
  ).lean();
  if (!updatedPayment) {
    // maybe became paid concurrently
    const again = await Payment.findById(payment._id).lean();
    if (again?.status === "PAID") return { requestId: String(request._id), requestStatus: "PAID", paymentStatus: "PAID" as const, paymentId: String(payment._id) };
  }

  await markRequestPaidIfNeeded(requestId, (updatedPayment?.paidAt as Date | undefined) ?? new Date());
  await notifyBestEffort({ recipientId: request.customerId as mongoose.Types.ObjectId, type: "PAYMENT_COMPLETED", title: "Payment completed", message: `Payment for request ${request.requestNumber} was completed.`, requestId });
  return { requestId: String(request._id), requestStatus: "PAID", paymentStatus: "PAID" as const, paymentId: String(payment._id) };
}

async function reconcileFailure(cfg: PaymentsConfig, session: Stripe.Checkout.Session, reason: string) {
  const sessionRequestId = getSessionRequestId(session);
  if (!sessionRequestId || !OBJECT_ID_REGEX.test(sessionRequestId)) return;
  const requestId = new mongoose.Types.ObjectId(sessionRequestId);
  const payment = await Payment.findOne({ stripeCheckoutSessionId: session.id }).lean();
  if (!payment) return;
  if (payment.status === "PAID") return; // never ignore/override verified success
  if (payment.status === "PENDING") {
    await Payment.updateOne({ _id: payment._id, status: "PENDING" }, { $set: { status: "FAILED", failureReason: reason } });
  }
  const request = await CollectionRequest.findById(requestId).lean();
  if (!request) return;
  if (request.status === "AWAITING_PAYMENT" && request.paymentStatus !== "PAID") {
    const otherPaid = await Payment.findOne({ requestId, status: "PAID" }).lean();
    const otherPending = await Payment.findOne({ requestId, status: "PENDING" }).lean();
    if (!otherPaid && !otherPending) {
      await CollectionRequest.updateOne({ _id: requestId, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } }, { $set: { paymentStatus: "FAILED" } });
    }
  }
}

export async function verifyCheckoutSession(input: { customerId: string; body: unknown; cfg: PaymentsConfig }) {
  const body = assertObjectBody(input.body);
  for (const k of Object.keys(body)) if (k !== "sessionId") throw new AppError(400, "VALIDATION_ERROR", `Unknown field: ${k}`);
  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId) throw new AppError(400, "INVALID_SESSION_ID", "Invalid session id");

  const payment = await Payment.findOne({ stripeCheckoutSessionId: sessionId }).lean();
  if (!payment) throw new AppError(404, "NOT_FOUND", "Payment session not found");
  if (String(payment.customerId) !== input.customerId) throw new AppError(403, "FORBIDDEN", "You do not have access to this payment");

  const session = await retrieveSession(input.cfg, sessionId);
  const sessionRequestId = getSessionRequestId(session);
  if (sessionRequestId !== String(payment.requestId)) throw new AppError(409, "PAYMENT_MISMATCH", "Payment metadata mismatch");

  // Never trust success URL alone; we retrieved from Stripe.
  if (session.payment_status === "paid") {
    const result = await reconcileSuccess(input.cfg, session);
    const updatedPayment = await Payment.findById(payment._id).lean();
    return { ...result, payment: updatedPayment };
  }

  if (session.status === "expired") {
    await reconcileFailure(input.cfg, session, "expired");
  } else if (session.status === "open") {
    await CollectionRequest.updateOne({ _id: payment.requestId, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } }, { $set: { paymentStatus: "PENDING" } });
  }

  const req = await CollectionRequest.findById(payment.requestId).lean();
  const updatedPayment = await Payment.findById(payment._id).lean();
  return {
    requestId: String(payment.requestId),
    requestStatus: req?.status ?? "AWAITING_PAYMENT",
    paymentStatus: req?.paymentStatus ?? "UNPAID",
    payment: updatedPayment,
  };
}

export async function handleStripeWebhook(input: { rawBody: Buffer; signature: string | undefined; cfg: PaymentsConfig }) {
  if (!input.signature) throw new AppError(400, "WEBHOOK_SIGNATURE_INVALID", "Missing Stripe signature");
  let event: Stripe.Event;
  try {
    event = input.cfg.stripe.webhooks.constructEvent(input.rawBody, input.signature, input.cfg.webhookSecret);
  } catch {
    throw new AppError(400, "WEBHOOK_SIGNATURE_INVALID", "Invalid Stripe webhook signature");
  }

  // Store event id before processing. Crash after insert but before PROCESSED leaves status RECEIVED (or non-PROCESSED) with attempt info;
  // Stripe will retry and we will re-run idempotent reconciliation.
  const existing = await StripeWebhookEvent.findOne({ eventId: event.id }).lean();
  if (existing?.status === "PROCESSED") {
    return { received: true, duplicate: true };
  }
  if (existing) {
    await StripeWebhookEvent.updateOne({ eventId: event.id }, { $inc: { attempts: 1 }, $set: { lastError: undefined } });
  } else {
    try {
      await StripeWebhookEvent.create({ eventId: event.id, type: event.type, status: "RECEIVED", attempts: 1, firstReceivedAt: new Date() });
    } catch (err) {
      const e = err as { code?: number };
      if (e?.code === 11000) {
        const dup = await StripeWebhookEvent.findOne({ eventId: event.id }).lean();
        if (dup?.status === "PROCESSED") return { received: true, duplicate: true };
      } else {
        throw err;
      }
    }
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === "paid") await reconcileSuccess(input.cfg, session);
        break;
      }
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        await reconcileSuccess(input.cfg, session);
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await reconcileFailure(input.cfg, session, "async_payment_failed");
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        await reconcileFailure(input.cfg, session, "expired");
        break;
      }
      default:
        // ignore other events
        break;
    }
    await StripeWebhookEvent.updateOne({ eventId: event.id }, { $set: { status: "PROCESSED", processedAt: new Date(), lastError: undefined } });
    return { received: true, duplicate: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook processing failed";
    await StripeWebhookEvent.updateOne({ eventId: event.id }, { $set: { status: "FAILED", lastError: message.slice(0, 500) } });
    throw err; // 500 so Stripe retries
  }
}
