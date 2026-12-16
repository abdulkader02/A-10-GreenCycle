import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, sendError } from "../lib/errors.js";

function isMalformedJsonError(err: unknown): err is SyntaxError & { status?: number } {
  return err instanceof SyntaxError && "status" in err && err.status === 400;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    sendError(res, err.status, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    sendError(res, 400, "VALIDATION_ERROR", "Request validation failed", details);
    return;
  }

  if (isMalformedJsonError(err)) {
    sendError(res, 400, "VALIDATION_ERROR", "Malformed JSON request body");
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.error("[api] Unhandled error:", err);
  } else {
    console.error("[api] Unhandled error");
  }

  sendError(res, 500, "INTERNAL_ERROR", "An unexpected server error occurred");
}
