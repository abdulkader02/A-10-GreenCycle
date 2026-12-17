import Stripe from "stripe";

export const STRIPE_API_VERSION = "2026-11-18.endive" as const;

export function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION });
}

export type StripeClient = Stripe;
