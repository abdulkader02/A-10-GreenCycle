import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { getDbStatus } from "./config/db.js";
import { sendSuccess } from "./lib/errors.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";

export interface CreateAppOptions {
  webOrigin: string;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: options.webOrigin,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Authorization", "Content-Type"],
      credentials: false,
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    sendSuccess(res, {
      status: "ok",
      db: getDbStatus(),
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
