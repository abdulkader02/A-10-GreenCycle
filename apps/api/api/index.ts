import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../src/app.js";
import { connectDb, getDbStatus } from "../src/config/db.js";
import { loadApiEnv, resolveJwksUrl } from "../src/config/env.js";
import { createStripeClient } from "../src/modules/payments/stripe.js";

type Req = IncomingMessage & { [key: string]: unknown };
type Res = ServerResponse & { [key: string]: unknown };

let appPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const env = loadApiEnv();
      if (getDbStatus() !== "connected") {
        await connectDb(env.MONGODB_URI, env.MONGODB_DB);
      }
      return createApp({
        webOrigin: env.WEB_ORIGIN,
        auth: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          jwksUrl: resolveJwksUrl(env),
        },
        payments: {
          stripe: createStripeClient(env.STRIPE_SECRET_KEY),
          webhookSecret: env.STRIPE_WEBHOOK_SECRET,
          currency: env.STRIPE_CURRENCY,
          bdtToUsdRate: env.BDT_TO_USD_RATE,
          webOrigin: env.WEB_ORIGIN,
        },
        ai: {
          geminiApiKey: env.GEMINI_API_KEY,
          geminiModel: env.GEMINI_MODEL,
        },
      });
    })().catch((error) => {
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

// Disable Vercel body parsing so Express receives the raw body for Stripe webhook signature verification.
export const config = { api: { bodyParser: false } };

export default async function handler(req: Req, res: Res) {
  const app = await getApp();
  return (app as unknown as (request: Req, response: Res) => unknown)(req, res);
}
