import "server-only";
import { z } from "zod";

const webServerEnvSchema = z.object({
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().trim().min(1).default("greencycle"),
  BETTER_AUTH_SECRET: z.string().trim().min(32, "BETTER_AUTH_SECRET must be at least 32 chars"),
  BETTER_AUTH_URL: z.string().trim().url("BETTER_AUTH_URL must be a valid URL"),
  INTERNAL_API_SECRET: z.string().trim().min(32, "INTERNAL_API_SECRET must be at least 32 chars"),
});

export type WebServerEnv = z.infer<typeof webServerEnvSchema>;

export function parseWebServerEnv(input: Record<string, string | undefined>): WebServerEnv {
  const result = webServerEnvSchema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "env"))];
    throw new Error(`Invalid web server environment configuration: ${fields.join(", ")}`);
  }
  return result.data;
}
