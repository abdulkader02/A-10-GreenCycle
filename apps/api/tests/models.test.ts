import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  CollectionRequest,
  Notification,
  Payment,
  RecyclingCenter,
  ServiceArea,
  StripeWebhookEvent,
  User,
  WasteCategory,
} from "../src/models/index.js";

const OID = () => new Types.ObjectId();

describe("Mongoose models & index definitions", () => {
  it("uses explicit collection names matching docs/DATABASE.md", () => {
    expect(User.collection.collectionName).toBe("user");
    expect(WasteCategory.collection.collectionName).toBe("wastecategories");
    expect(ServiceArea.collection.collectionName).toBe("serviceareas");
    expect(RecyclingCenter.collection.collectionName).toBe("recyclingcenters");
    expect(Notification.collection.collectionName).toBe("notifications");
    expect(CollectionRequest.collection.collectionName).toBe("collectionrequests");
    expect(Payment.collection.collectionName).toBe("payments");
    expect(StripeWebhookEvent.collection.collectionName).toBe("stripewebhookevents");
  });

  it("enforces WasteCategory acceptedExamples and integer pricePerKgMinor", () => {
    const valid = new WasteCategory({
      name: "Plastic",
      description: "Clean household plastic bottles and containers.",
      acceptedExamples: ["PET bottles"],
      imageUrl: "https://i.ibb.co/abc/plastic.jpg",
      pricePerKgMinor: 200,
    });
    expect(valid.validateSync()).toBeUndefined();
    expect(valid.isActive).toBe(true);

    const invalid = new WasteCategory({
      name: "Plastic",
      description: "Clean household plastic bottles and containers.",
      acceptedExamples: [],
      imageUrl: "https://i.ibb.co/abc/plastic.jpg",
      pricePerKgMinor: 12.5,
    });
    const err = invalid.validateSync();
    expect(err?.errors.acceptedExamples).toBeDefined();
    expect(err?.errors.pricePerKgMinor).toBeDefined();
  });

  it("sets separate request/payment/recycling defaults and has no default currency on CollectionRequest", () => {
    const req = new CollectionRequest({
      requestNumber: "GC-20261217-123456",
      customerId: OID(),
      customer: { name: "Customer", email: "c@example.com", phone: "+8801712345678" },
      items: [
        {
          categoryId: OID(),
          categoryName: "Plastic",
          unitPricePerKgMinor: 100,
          estimatedWeightKg: 5,
          estimatedFeeMinor: 500,
        },
      ],
      pickup: {
        areaId: OID(),
        areaName: "Dhanmondi",
        city: "Dhaka",
        address: "House 12, Road 4, Dhanmondi",
        preferredDate: new Date("2026-12-20T00:00:00.000Z"),
        preferredTimeSlot: "MORNING_09_12",
      },
      estimatedWeightKg: 5,
      estimatedFeeMinor: 500,
    });

    expect(req.status).toBe("REQUESTED");
    expect(req.paymentStatus).toBe("UNPAID");
    expect(req.items[0]?.recycling.status).toBe("PENDING");
    expect(req.currency).toBeUndefined();

    // Missing currency must fail validation (OD-03 open: no default currency)
    const missingCurrencyErr = req.validateSync();
    expect(missingCurrencyErr?.errors.currency).toBeDefined();
  });

  it("defines partial unique indexes on Payment to prevent duplicate-null and double-PAID/PENDING", () => {
    const indexes = Payment.schema.indexes();

    const sessionIdx = indexes.find(([fields]) => fields.stripeCheckoutSessionId === 1);
    expect(sessionIdx?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { stripeCheckoutSessionId: { $type: "string" } },
    });

    const piIdx = indexes.find(([fields]) => fields.stripePaymentIntentId === 1);
    expect(piIdx?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { stripePaymentIntentId: { $type: "string" } },
    });

    const paidIdx = indexes.find(
      ([fields, opts]) =>
        fields.requestId === 1 &&
        (opts as { partialFilterExpression?: { status?: string } })?.partialFilterExpression?.status ===
          "PAID",
    );
    expect(paidIdx?.[1]).toMatchObject({
      unique: true,
      name: "unique_paid_payment_per_request",
    });

    const pendingIdx = indexes.find(
      ([fields, opts]) =>
        fields.requestId === 1 &&
        (opts as { partialFilterExpression?: { status?: string } })?.partialFilterExpression?.status ===
          "PENDING",
    );
    expect(pendingIdx?.[1]).toMatchObject({
      unique: true,
      name: "unique_pending_payment_per_request",
    });
    expect(paidIdx?.[1]).not.toHaveProperty("name", pendingIdx?.[1]?.name);

    // User read-only model must not declare new indexes (Better Auth owns them)
    expect(User.schema.indexes()).toHaveLength(0);
  });
});
