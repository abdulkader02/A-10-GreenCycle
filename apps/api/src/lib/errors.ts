import type { Response } from "express";

export interface ErrorDetail {
  path: string;
  message: string;
}

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function sendSuccess<T>(res: Response, data: T, status = 200, meta?: PaginationMeta): void {
  const payload: { success: true; data: T; meta?: PaginationMeta } = {
    success: true,
    data,
  };
  if (meta !== undefined) {
    payload.meta = meta;
  }
  res.status(status).json(payload);
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: ErrorDetail[],
): void {
  const errorPayload: { code: string; message: string; details?: ErrorDetail[] } = {
    code,
    message,
  };
  if (details !== undefined && details.length > 0) {
    errorPayload.details = details;
  }
  res.status(status).json({
    success: false,
    error: errorPayload,
  });
}
