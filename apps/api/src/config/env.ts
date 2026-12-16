import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

const apiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().trim().min(1).default("greencycle"),
  WEB_ORIGIN: z.string().trim().url("WEB_ORIGIN must be a valid URL").default("http://localhost:3000"),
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
