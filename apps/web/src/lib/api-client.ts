"use client";

import { getWebEnv } from "./env";
import { authClient } from "./auth-client";

export type ApiErrorPayload = {
  code?: string;
  message?: string;
  details?: unknown;
};

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ApiFetchOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
};

async function getAccessToken(): Promise<string | null> {
  const result = await authClient.token();
  if (result.error) return null;
  const token = (result.data as { token?: string } | null)?.token;
  return typeof token === "string" && token.length > 0 ? token : null;
}

function getApiBaseUrl() {
  return getWebEnv().NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, headers = {} } = options;
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  const requestHeaders = new Headers(headers);
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = await getAccessToken();
    if (token) {
      requestHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });

  const text = await response.text();
  if (response.ok && response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  if (!response.ok || !record?.success) {
    const error = (record?.error ?? {}) as ApiErrorPayload;
    throw new ApiClientError(
      response.status,
      typeof error.code === "string" ? error.code : "INTERNAL_ERROR",
      typeof error.message === "string" ? error.message : "Request failed",
      error.details,
    );
  }

  return payload as T;
}
