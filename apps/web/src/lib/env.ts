import { z } from "zod";

const webEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_WEB_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_WEB_URL must be a valid URL")
    .default("http://localhost:3000"),
  NEXT_PUBLIC_API_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_API_URL must be a valid URL")
    .default("http://localhost:4000"),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

/**
 * Validates public/foundation web environment variables.
 * Never prints secret values in error messages.
 */
export function parseWebEnv(input: Record<string, string | undefined>): WebEnv {
  const result = webEnvSchema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "env"))];
    throw new Error(`Invalid web environment configuration: ${fields.join(", ")}`);
  }
  return result.data;
}

export function getWebEnv(): WebEnv {
  return parseWebEnv({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_WEB_URL: process.env.NEXT_PUBLIC_WEB_URL,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  });
}
