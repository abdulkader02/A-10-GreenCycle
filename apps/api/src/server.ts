import { createApp } from "./app.js";
import { connectDb, disconnectDb } from "./config/db.js";
import { loadApiEnv, resolveJwksUrl } from "./config/env.js";
import { createStripeClient } from "./modules/payments/stripe.js";

async function bootstrap(): Promise<void> {
  const env = loadApiEnv();

  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  console.log(`[api] Connected to MongoDB database "${env.MONGODB_DB}"`);

  const app = createApp({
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
  const server = app.listen(env.PORT, () => {
    console.log(`[api] Server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[api] Received ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  const message = err instanceof Error ? err.message : "Failed to start API server";
  console.error(`[api] Startup error: ${message}`);
  process.exit(1);
});
