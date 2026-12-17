import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

/**
 * Loads local environment files for trusted scripts using the same precedence as Next.js
 * (process env > apps/web/.env.local > apps/web/.env > repo root .env).
 */
export function loadWebEnvFiles(): void {
  const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
  const webRoot = path.resolve(scriptsDir, "..");
  const repoRoot = path.resolve(webRoot, "..", "..");

  dotenv.config({ path: path.join(webRoot, ".env.local") });
  dotenv.config({ path: path.join(webRoot, ".env") });
  dotenv.config({ path: path.join(repoRoot, ".env") });
}
