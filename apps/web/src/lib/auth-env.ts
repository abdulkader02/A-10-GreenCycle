import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().optional(),
);

const authEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
    MONGODB_DB: z.string().trim().min(1, "MONGODB_DB is required").default("greencycle"),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z
      .string()
      .trim()
      .url("BETTER_AUTH_URL must be a valid URL")
      .transform((url) => url.replace(/\/+$/, "")),
    GOOGLE_CLIENT_ID: optionalNonEmptyString,
    GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
  })
  .superRefine((env, ctx) => {
    const hasId = env.GOOGLE_CLIENT_ID !== undefined;
    const hasSecret = env.GOOGLE_CLIENT_SECRET !== undefined;
    if (hasId !== hasSecret) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasId ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together",
      });
    }
  });

export type AuthEnv = z.infer<typeof authEnvSchema>;

export function isGoogleAuthEnabled(env: Pick<AuthEnv, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/**
 * Validates auth server environment variables and fails fast with variable names only
 * (never prints secret values).
 */
export function parseAuthEnv(input: Record<string, string | undefined>): AuthEnv {
  const result = authEnvSchema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "env"))];
    throw new Error(`Invalid auth environment configuration: ${fields.join(", ")}`);
  }
  return result.data;
}

export function getAuthEnv(): AuthEnv {
  return parseAuthEnv(process.env);
}
