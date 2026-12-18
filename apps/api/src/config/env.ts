import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

const trimmedUrl = (message: string) =>
  z
    .string()
    .trim()
    .url(message)
    .transform((url) => url.replace(/\/+$/, ""));

const optionalTrimmedUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  trimmedUrl("BETTER_AUTH_JWKS_URL must be a valid URL").optional(),
);

const apiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().trim().min(1).default("greencycle"),
  WEB_ORIGIN: z
    .string()
    .trim()
    .url("WEB_ORIGIN must be a valid URL")
    .default("http://localhost:3000")
    .transform((url) => url.replace(/\/+$/, "")),
  BETTER_AUTH_URL: trimmedUrl("BETTER_AUTH_URL must be a valid URL"),
  BETTER_AUTH_JWKS_URL: optionalTrimmedUrl,
  STRIPE_SECRET_KEY: z.string().trim().min(1, "STRIPE_SECRET_KEY is required"),
  STRIPE_WEBHOOK_SECRET: z.string().trim().min(1, "STRIPE_WEBHOOK_SECRET is required"),
  STRIPE_CURRENCY: z.literal("usd", {
    errorMap: () => ({ message: "STRIPE_CURRENCY must be usd" }),
  }),
  BDT_TO_USD_RATE: z.coerce
    .number({ invalid_type_error: "BDT_TO_USD_RATE must be a number" })
    .finite("BDT_TO_USD_RATE must be a finite number")
    .gt(0, "BDT_TO_USD_RATE must be greater than 0"),
  GEMINI_API_KEY: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().min(1).optional(),
  ),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/**
 * Validates API environment variables and fails fast with variable names only (never values).
 */
export function parseApiEnv(input: Record<string, string | undefined>): ApiEnv {
  const result = apiEnvSchema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "env"))];
    throw new Error(`Invalid API environment configuration: ${fields.join(", ")}`);
  }
  return result.data;
}

export function resolveJwksUrl(env: Pick<ApiEnv, "BETTER_AUTH_URL" | "BETTER_AUTH_JWKS_URL">): string {
  return env.BETTER_AUTH_JWKS_URL ?? `${env.BETTER_AUTH_URL}/api/auth/jwks`;
}

export function loadApiEnv(): ApiEnv {
  const localEnv = path.resolve(process.cwd(), ".env");
  const rootEnv = path.resolve(process.cwd(), "../../.env");

  if (fs.existsSync(localEnv)) {
    dotenv.config({ path: localEnv });
  } else if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv });
  }

  return parseApiEnv(process.env);
}
