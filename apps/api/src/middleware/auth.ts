import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import { OBJECT_ID_REGEX, ROLES, type Role } from "@greencycle/shared";
import { User } from "../models/User.js";
import { AppError } from "../lib/errors.js";

export interface AuthUserRecord {
  name: string;
  email: string;
  role: string;
  phone?: string | null;
  image?: string | null;
  banned?: boolean | null;
  banExpires?: Date | null;
}

export type AuthUserLoader = (userId: string) => Promise<AuthUserRecord | null>;

export interface AuthUser {
  userId: string;
  role: Role;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
}

export interface RequireAuthOptions {
  issuer: string;
  audience?: string;
  jwksUrl?: string | URL;
  /** Test/injection seam; production always uses a configured remote JWKS URL. */
  jwks?: JWTVerifyGetKey;
  loadUser?: AuthUserLoader;
  clockToleranceSeconds?: number;
}

const BEARER_TOKEN_PATTERN = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

/**
 * Read-only projection of Better Auth's `user` collection. No credentials or
 * account fields are ever selected.
 */
export const loadAuthUserFromDb: AuthUserLoader = async (userId) => {
  const doc = (await User.findById(userId)
    .select("_id name email role phone image banned banExpires")
    .lean()
    .exec()) as AuthUserRecord | null;

  if (!doc) return null;
  return {
    name: doc.name,
    email: doc.email,
    role: doc.role,
    phone: doc.phone ?? null,
    image: doc.image ?? null,
    banned: Boolean(doc.banned),
    banExpires: doc.banExpires ?? null,
  };
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

function authorizationHeaderValues(req: Request): string[] {
  const values: string[] = [];
  const raw = req.rawHeaders;
  for (let index = 0; index < raw.length; index += 2) {
    if (raw[index]?.toLowerCase() === "authorization") {
      values.push(raw[index + 1] ?? "");
    }
  }
  return values;
}

function extractSingleBearerToken(req: Request): string | null {
  const values = authorizationHeaderValues(req);
  if (values.length !== 1) return null;
  const match = BEARER_TOKEN_PATTERN.exec(values[0] ?? "");
  return match?.[1] ?? null;
}

function isAccountDisabled(record: AuthUserRecord, now = Date.now()): boolean {
  if (record.banned !== true) return false;
  if (record.banExpires == null) return true;
  const expiresAt =
    record.banExpires instanceof Date
      ? record.banExpires.getTime()
      : new Date(record.banExpires).getTime();
  return Number.isNaN(expiresAt) || expiresAt > now;
}

function mapVerificationFailure(error: unknown): AppError {
  if (
    error instanceof errors.JWKSTimeout ||
    error instanceof errors.JWKSInvalid ||
    error instanceof errors.JWKInvalid
  ) {
    return new AppError(503, "INTERNAL_ERROR", "Authentication service is temporarily unavailable");
  }
  if (error instanceof errors.JOSEError) {
    return new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  // Network/upstream JWKS failures are fail-closed, never an authentication bypass.
  return new AppError(503, "INTERNAL_ERROR", "Authentication service is temporarily unavailable");
}

/**
 * Verifies a Better Auth EdDSA JWT via JWKS, then authorizes against the
 * authoritative DB user record (role, ban/deactivation state).
 */
export function createRequireAuth(options: RequireAuthOptions): RequestHandler {
  if (!options.jwks && !options.jwksUrl) {
    throw new Error("requireAuth requires a JWKS URL or key resolver");
  }

  const keyResolver: JWTVerifyGetKey =
    options.jwks ?? createRemoteJWKSet(new URL(options.jwksUrl as string | URL));
  const loadUser = options.loadUser ?? loadAuthUserFromDb;
  const audience = options.audience ?? options.issuer;
  const clockTolerance = options.clockToleranceSeconds ?? 5;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractSingleBearerToken(req);
    if (!token) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication is required"));
      return;
    }

    let subject: string;
    try {
      const { payload } = await jwtVerify(token, keyResolver, {
        issuer: options.issuer,
        audience,
        algorithms: ["EdDSA"],
        clockTolerance,
        requiredClaims: ["sub", "exp"],
      });
      if (typeof payload.sub !== "string" || !OBJECT_ID_REGEX.test(payload.sub)) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication is required"));
        return;
      }
      subject = payload.sub;
    } catch (error) {
      next(mapVerificationFailure(error));
      return;
    }

    let record: AuthUserRecord | null;
    try {
      record = await loadUser(subject);
    } catch (error) {
      next(error);
      return;
    }

    if (!record) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication is required"));
      return;
    }
    if (!isRole(record.role)) {
      next(new AppError(403, "FORBIDDEN", "You do not have permission to access this resource"));
      return;
    }
    if (isAccountDisabled(record)) {
      next(new AppError(403, "ACCOUNT_DISABLED", "This account has been disabled"));
      return;
    }

    req.auth = {
      userId: subject,
      role: record.role,
      name: record.name,
      email: record.email,
      phone: record.phone ?? null,
      image: record.image ?? null,
    };
    next();
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  const allowed = new Set<Role>(roles);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication is required"));
      return;
    }
    if (!allowed.has(req.auth.role)) {
      next(new AppError(403, "FORBIDDEN", "You do not have permission to access this resource"));
      return;
    }
    next();
  };
}

export function getRequestAuth(req: Request): AuthUser {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  return req.auth;
}
