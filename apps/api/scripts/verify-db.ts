import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose, { Types } from "mongoose";
import dotenv from "dotenv";
import { parseApiEnv } from "../src/config/env.js";
import {
  CollectionRequest,
  Payment,
  RecyclingCenter,
  ServiceArea,
  StripeWebhookEvent,
  User,
  WasteCategory,
} from "../src/models/index.js";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptsDir, "..");
const repoRoot = path.resolve(apiRoot, "..", "..");

// Same precedence as the API server: process env > apps/api/.env > repo .env.
dotenv.config({ path: path.join(apiRoot, ".env") });
dotenv.config({ path: path.join(repoRoot, ".env") });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
  return (
    candidate.code === 11000 ||
    candidate.cause?.code === 11000 ||
    (typeof candidate.message === "string" && candidate.message.includes("E11000"))
  );
}

async function expectDuplicateKey(operation: () => Promise<unknown>, label: string): Promise<void> {
  try {
    await operation();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      console.log(`[verify-db] PASS duplicate rejected: ${label}`);
      return;
    }
    throw new Error(`${label}: unexpected error: ${errorText(error)}`);
  }
  throw new Error(`${label}: expected duplicate key error but insert succeeded`);
}

async function expectAccepted(operation: () => Promise<unknown>, label: string): Promise<void> {
  try {
    await operation();
    console.log(`[verify-db] PASS accepted: ${label}`);
  } catch (error) {
    throw new Error(`${label}: expected success but got: ${errorText(error)}`);
  }
}

async function main(): Promise<void> {
  const env = parseApiEnv(process.env);
  const stamp = Date.now().toString(36);
  const tempDbPrefix = `${env.MONGODB_DB}_stage1_verify_`;
  const tempDbName = `${tempDbPrefix}${stamp}`;
  assert(tempDbName !== env.MONGODB_DB, "Refusing to run against the configured database");

  console.log(`[verify-db] Using temporary database ${tempDbName}`);
  let connected = false;
  try {
    const { connectDb, disconnectDb } = await import("../src/config/db.js");
    await connectDb(env.MONGODB_URI, tempDbName);
    connected = true;

    await Promise.all([
      WasteCategory.createIndexes(),
      ServiceArea.createIndexes(),
      RecyclingCenter.createIndexes(),
      CollectionRequest.createIndexes(),
      Payment.createIndexes(),
      StripeWebhookEvent.createIndexes(),
    ]);

    // --- Index inventory -------------------------------------------------
    const categoryIndexes = await WasteCategory.collection.indexes();
    const categoryNameIndex = categoryIndexes.find((index) => {
      const keys = Object.keys(index.key);
      return index.unique && keys.length === 1 && keys[0] === "name";
    });
    assert(categoryNameIndex, "WasteCategory name unique index missing");
    assert(
      (categoryNameIndex.collation as { locale?: string; strength?: number } | undefined)?.strength === 2,
      "WasteCategory name unique index must use case-insensitive collation strength 2",
    );
    console.log("[verify-db] PASS WasteCategory index inventory");

    const areaIndexes = await ServiceArea.collection.indexes();
    const areaUnique = areaIndexes.find((index) => index.unique);
    assert(
      areaUnique && areaUnique.key.name === 1 && areaUnique.key.city === 1,
      "ServiceArea unique (name, city) index missing",
    );
    console.log("[verify-db] PASS ServiceArea index inventory");

    const centerIndexes = await RecyclingCenter.collection.indexes();
    assert(
      centerIndexes.some((index) => index.unique && index.key.name === 1),
      "RecyclingCenter unique name index missing",
    );
    console.log("[verify-db] PASS RecyclingCenter index inventory");

    const requestIndexes = await CollectionRequest.collection.indexes();
    assert(
      requestIndexes.some((index) => index.unique && index.key.requestNumber === 1),
      "CollectionRequest unique requestNumber index missing",
    );
    console.log("[verify-db] PASS CollectionRequest index inventory");

    const paymentIndexes = await Payment.collection.indexes();
    const hasPartialUnique = (field: string, partial: Record<string, unknown>, name: string): boolean =>
      paymentIndexes.some(
        (index) =>
          index.unique === true &&
          index.name === name &&
          index.key[field] === 1 &&
          JSON.stringify(index.partialFilterExpression) === JSON.stringify(partial),
      );
    assert(
      hasPartialUnique(
        "stripeCheckoutSessionId",
        { stripeCheckoutSessionId: { $type: "string" } },
        "unique_stripe_checkout_session_id",
      ),
      "Payment session partial unique index missing",
    );
    assert(
      hasPartialUnique(
        "stripePaymentIntentId",
        { stripePaymentIntentId: { $type: "string" } },
        "unique_stripe_payment_intent_id",
      ),
      "Payment intent partial unique index missing",
    );
    assert(
      hasPartialUnique(
        "requestId",
        { status: "PENDING" },
        "unique_pending_payment_per_request",
      ),
      "Payment PENDING partial unique index missing",
    );
    assert(
      hasPartialUnique("requestId", { status: "PAID" }, "unique_paid_payment_per_request"),
      "Payment PAID partial unique index missing",
    );
    console.log("[verify-db] PASS Payment partial unique index inventory");

    const eventIndexes = await StripeWebhookEvent.collection.indexes();
    assert(
      eventIndexes.some((index) => index.unique && index.key.eventId === 1),
      "StripeWebhookEvent unique eventId index missing",
    );
    console.log("[verify-db] PASS StripeWebhookEvent index inventory");

    // User is owned by Better Auth; the read-only Mongoose model must not add indexes.
    assert(User.schema.indexes().length === 0, "User read-only model must not declare indexes");
    const userIndexes = await User.collection.indexes().catch(() => []);
    assert(
      userIndexes.filter((index) => !(Object.keys(index.key).length === 1 && index.key._id === 1)).length === 0,
      "User collection should not have Stage 1 Mongoose-created indexes",
    );
    console.log("[verify-db] PASS User read-only model declares no indexes");

    // --- WasteCategory duplicate-key behaviour ---------------------------
    const categoryPayload = {
      name: "Plastic",
      description: "Clean household plastic bottles and containers.",
      acceptedExamples: ["PET bottles"],
      imageUrl: "https://i.ibb.co/abc/plastic.jpg",
      pricePerKgMinor: 200,
    };
    await expectAccepted(() => WasteCategory.create(categoryPayload), "WasteCategory first insert");
    await expectDuplicateKey(
      () => WasteCategory.create({ ...categoryPayload, name: "plastic" }),
      "WasteCategory case-insensitive duplicate name",
    );

    // --- ServiceArea duplicate-key behaviour -----------------------------
    await expectAccepted(
      () => ServiceArea.create({ name: "Dhanmondi", city: "Dhaka" }),
      "ServiceArea first insert",
    );
    await expectDuplicateKey(
      () => ServiceArea.create({ name: "dhanmondi", city: "DHAKA" }),
      "ServiceArea case-insensitive duplicate (name, city)",
    );
    await expectAccepted(
      () => ServiceArea.create({ name: "Dhanmondi", city: "Chattogram" }),
      "ServiceArea same name in another city",
    );

    // --- RecyclingCenter duplicate-key behaviour -------------------------
    await expectAccepted(
      () => RecyclingCenter.create({ name: "Green Hub" }),
      "RecyclingCenter first insert",
    );
    await expectDuplicateKey(
      () => RecyclingCenter.create({ name: "green hub" }),
      "RecyclingCenter case-insensitive duplicate name",
    );

    // --- CollectionRequest duplicate-key behaviour -----------------------
    const customerId = new Types.ObjectId();
    const areaId = new Types.ObjectId();
    const categoryId = new Types.ObjectId();
    const requestPayload = {
      requestNumber: "GC-VERIFY-0001",
      customerId,
      customer: { name: "Test Customer", email: "customer@example.test", phone: "+8801700000000" },
      items: [
        {
          categoryId,
          categoryName: "Plastic",
          unitPricePerKgMinor: 200,
          estimatedWeightKg: 2.5,
          estimatedFeeMinor: 500,
        },
      ],
      pickup: {
        areaId,
        areaName: "Dhanmondi",
        city: "Dhaka",
        address: "House 1, Road 1, Dhanmondi",
        preferredDate: new Date("2026-12-20T00:00:00.000Z"),
        preferredTimeSlot: "MORNING_09_12" as const,
      },
      // Fixture-only placeholder: platform currency is gated by OD-03 and never defaulted.
      currency: "test",
      estimatedWeightKg: 2.5,
      estimatedFeeMinor: 500,
    };
    const createdRequest = await CollectionRequest.create(requestPayload);
    assert(createdRequest.status === "REQUESTED", "CollectionRequest default status mismatch");
    assert(createdRequest.paymentStatus === "UNPAID", "CollectionRequest default paymentStatus mismatch");
    assert(createdRequest.items[0]?.recycling.status === "PENDING", "Item recycling status default mismatch");
    console.log("[verify-db] PASS CollectionRequest first insert defaults");
    await expectDuplicateKey(
      () => CollectionRequest.create({ ...requestPayload, customerId: new Types.ObjectId() }),
      "CollectionRequest duplicate requestNumber",
    );

    let missingCurrencyRejected = false;
    try {
      await CollectionRequest.create({ ...requestPayload, requestNumber: "GC-VERIFY-NOCURRENCY", currency: undefined });
    } catch (error) {
      missingCurrencyRejected = error instanceof mongoose.Error.ValidationError;
    }
    assert(missingCurrencyRejected, "CollectionRequest must reject a missing platform currency");
    console.log("[verify-db] PASS CollectionRequest missing currency rejected");

    // --- Payment partial unique indexes ----------------------------------
    const requestA = new Types.ObjectId();
    const requestB = new Types.ObjectId();
    const paymentBase = {
      requestNumber: "GC-VERIFY-0001",
      customerId,
      amountMinor: 500,
      currency: "test",
      gateway: "stripe" as const,
    };
    await expectAccepted(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "PENDING",
          stripeCheckoutSessionId: "cs_verify_1",
        }),
      "Payment first PENDING",
    );
    await expectDuplicateKey(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "PENDING",
          stripeCheckoutSessionId: "cs_verify_2",
        }),
      "Payment second PENDING for same request",
    );
    await expectDuplicateKey(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestB,
          status: "FAILED",
          stripeCheckoutSessionId: "cs_verify_1",
        }),
      "Payment duplicate stripeCheckoutSessionId",
    );

    // Failed/cancelled/expired attempts move to FAILED, unblocking retries.
    await Payment.updateOne(
      { stripeCheckoutSessionId: "cs_verify_1" },
      { $set: { status: "FAILED", failureReason: "expired" } },
    );
    await expectAccepted(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "FAILED",
          stripeCheckoutSessionId: "cs_verify_2a",
        }),
      "Payment second FAILED for same request",
    );
    await expectAccepted(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "PENDING",
          stripeCheckoutSessionId: "cs_verify_3",
          stripePaymentIntentId: "pi_verify_1",
        }),
      "Payment retry PENDING after failure",
    );
    await expectDuplicateKey(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestB,
          status: "PENDING",
          stripeCheckoutSessionId: "cs_verify_4",
          stripePaymentIntentId: "pi_verify_1",
        }),
      "Payment duplicate stripePaymentIntentId",
    );

    // Multiple documents without a stripePaymentIntentId must be allowed by the partial index.
    await expectAccepted(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestB,
          status: "FAILED",
          stripeCheckoutSessionId: "cs_verify_5",
        }),
      "Payment missing stripePaymentIntentId allowed",
    );

    await expectAccepted(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "PAID",
          stripeCheckoutSessionId: "cs_verify_paid",
          stripePaymentIntentId: "pi_verify_paid",
          paidAt: new Date(),
        }),
      "Payment first PAID",
    );
    await expectDuplicateKey(
      () =>
        Payment.create({
          ...paymentBase,
          requestId: requestA,
          status: "PAID",
          stripeCheckoutSessionId: "cs_verify_paid_2",
          stripePaymentIntentId: "pi_verify_paid_2",
          paidAt: new Date(),
        }),
      "Payment second PAID for same request",
    );

    // --- StripeWebhookEvent duplicate-key behaviour ----------------------
    const eventPayload = {
      eventId: "evt_verify_1",
      type: "checkout.session.completed",
      firstReceivedAt: new Date(),
    };
    await expectAccepted(() => StripeWebhookEvent.create(eventPayload), "StripeWebhookEvent first insert");
    await expectDuplicateKey(
      () => StripeWebhookEvent.create(eventPayload),
      "StripeWebhookEvent duplicate eventId",
    );

    console.log("[verify-db] ALL CHECKS PASSED");
  } finally {
    if (connected) {
      const { disconnectDb } = await import("../src/config/db.js");
      try {
        const activeDbName = mongoose.connection.name;
        if (activeDbName?.startsWith(tempDbPrefix)) {
          await mongoose.connection.dropDatabase();
          console.log(`[verify-db] Dropped temporary database ${activeDbName}`);
        }
      } finally {
        await disconnectDb();
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(`[verify-db] FAILED: ${errorText(error)}`);
  process.exitCode = 1;
});
