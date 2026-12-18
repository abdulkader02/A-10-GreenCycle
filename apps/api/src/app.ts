import cors from "cors";
import express, { type Express, type RequestHandler } from "express";
import helmet from "helmet";
import type { Role } from "@greencycle/shared";
import { getDbStatus } from "./config/db.js";
import { sendSuccess } from "./lib/errors.js";
import {
  createRequireAuth,
  requireRole,
  type RequireAuthOptions,
} from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { createUploadsRouter } from "./modules/uploads/uploads.routes.js";
import { createCategoriesRouter } from "./modules/categories/categories.routes.js";
import { createAreasRouter } from "./modules/areas/areas.routes.js";
import { createRecyclingCentersRouter } from "./modules/recycling-centers/recycling-centers.routes.js";
import { createOperatorsRouter } from "./modules/operators/operators.routes.js";
import { createRequestsRouter } from "./modules/requests/requests.routes.js";
import { createNotificationsRouter } from "./modules/notifications/notifications.routes.js";
import { createPaymentsRouter, createPaymentsWebhookRouter } from "./modules/payments/payments.routes.js";
import { createDashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { createAiRouter } from "./modules/ai/ai.routes.js";
import type { AiConfig } from "./modules/ai/ai.service.js";
import type { PaymentsConfig } from "./modules/payments/payments.service.js";

export interface AppAuth {
  requireAuth: RequestHandler;
  requireRole: (...roles: Role[]) => RequestHandler;
}

export interface CreateAppOptions {
  webOrigin: string;
  auth: RequireAuthOptions;
  payments?: PaymentsConfig;
  ai?: AiConfig;
  /**
   * Module route registration seam. Production modules are wired here as their
   * phases land; tests may mount isolated probe routes without shipping them.
   */
  configureRoutes?: (app: Express, auth: AppAuth) => void;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: options.webOrigin,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Authorization", "Content-Type", "Stripe-Signature"],
      credentials: false,
    }),
  );

  // Stripe webhook must use raw body and be mounted before express.json().
  if (options.payments) {
    app.use(createPaymentsWebhookRouter(options.payments));
  }

  app.use(express.json({ limit: "1mb" }));

  const auth: AppAuth = {
    requireAuth: createRequireAuth(options.auth),
    requireRole,
  };

  app.get("/api/health", (_req, res) => {
    sendSuccess(res, {
      status: "ok",
      db: getDbStatus(),
    });
  });

  app.use(createUploadsRouter(auth));
  app.use(createCategoriesRouter(auth));
  app.use(createAreasRouter(auth));
  app.use(createRecyclingCentersRouter(auth));
  app.use(createOperatorsRouter(auth));
  app.use(createRequestsRouter(auth, { bdtToUsdRate: options.payments?.bdtToUsdRate }));
  app.use(createNotificationsRouter(auth));
  if (options.payments) {
    app.use(createPaymentsRouter(auth, options.payments));
  }
  app.use(createDashboardRouter(auth));
  if (options.ai) {
    app.use(createAiRouter(options.ai));
  }

  options.configureRoutes?.(app, auth);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
